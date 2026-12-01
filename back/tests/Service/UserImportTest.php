<?php
namespace App\Tests\Service;

use App\Controller\UserImportController;
use App\Entity\{Ecole, User};
use App\Enums\Role;
use App\Repository\{EcoleRepository, UserRepository};
use App\Service\UserImportService;
use Doctrine\ORM\EntityManagerInterface;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PHPUnit\Framework\TestCase;

final class UserImportTest extends TestCase
{
    private function row(array $changes = []): array
    {
        return $changes + ['line'=>2,'nom'=>'Doe','prenom'=>'Jane','email'=>'jane@example.test','profil'=>'COACH','organisations'=>'1','telephone'=>''];
    }
    private function service(array &$saved, bool $valid = true, bool $existingEmail = false, ?array $available = null): UserImportService
    {
        $schools = $this->createMock(EcoleRepository::class);
        $schools->method('findAll')->willReturn($available ?? [(new Ecole())->setId('1')->setLibelle('ISM'),(new Ecole())->setId('2')->setLibelle('Campus')]);
        $users = $this->createMock(UserRepository::class);
        $users->method('findOneBy')->willReturnCallback(static fn ($criteria) => $existingEmail && isset($criteria['email']) ? new User() : null);
        $users->expects($valid ? self::atLeastOnce() : self::never())->method('createUser')->willReturnCallback(static fn ($password,$email,$nom,$prenom) => (new User())->setUsername(mb_substr($prenom,0,1).$nom)->setEmail($email)->setNom($nom)->setPrenom($prenom)->setPassword('hash-'.$password));
        $em = $this->createMock(EntityManagerInterface::class);
        $em->expects($valid ? self::once() : self::never())->method('flush');
        $em->method('persist')->willReturnCallback(static function ($user) use (&$saved) { $saved[] = $user; });
        return new UserImportService($users,$schools,$em);
    }
    public function testImportsTheThreeProfilesWithUniqueCredentialsAndMultipleOrganisations(): void
    {
        $saved=[];
        $credentials=$this->service($saved)->import([
            $this->row(['profil'=>'Responsable d’école','organisations'=>'1;Campus','telephone'=>'+221771234567']),
            $this->row(['line'=>3,'email'=>'coach@example.test']),
            $this->row(['line'=>4,'nom'=>'DOE','prenom'=>'jane','email'=>'visiteur@example.test','profil'=>'Visiteur','organisations'=>'']),
        ]);
        self::assertCount(3,$saved); self::assertSame(['JDoe','JDoe1','jDOE2'],array_column($credentials,'username'));
        self::assertSame([Role::ECOLE_ADMIN->value],$saved[0]->getRoles());
        self::assertSame([Role::COACH->value],$saved[1]->getRoles());
        self::assertSame([Role::VISITEUR->value],$saved[2]->getRoles());
        self::assertCount(2,$saved[0]->getEcoles()); self::assertCount(0,$saved[2]->getEcoles());
        self::assertSame('+221771234567',$saved[0]->getTelephone());
        foreach ($credentials as $index=>$row) {
            self::assertMatchesRegularExpression('/^[a-f0-9]{20}$/',$row['initialPassword']);
            self::assertNotSame($row['initialPassword'],$saved[$index]->getPassword());
            self::assertFalse($saved[$index]->isArchived());
        }
    }
    /** @dataProvider invalidRows */
    public function testRejectsInvalidRowsBeforeCreatingAnyAccount(array $row): void
    {
        $saved=[]; $service=$this->service($saved,false);
        $this->expectException(\InvalidArgumentException::class);
        $service->import([$this->row(),$this->row($row + ['line'=>3,'email'=>'second@example.test'])]);
    }
    public function invalidRows(): array
    {
        return [
            [['profil'=>'ADMIN']], [['profil'=>'ROLE_ADMIN']], [['email'=>'invalid']],
            [['nom'=>'']], [['organisations'=>'999']], [['organisations'=>'']], [['organisations'=>str_repeat('a',101)]],
            [['telephone'=>str_repeat('1',21)]], [['prenom'=>str_repeat('a',51)]],
            [['email'=>'JANE@example.test']],
        ];
    }
    public function testExistingEmailDoesNotUpdateOrResetAnyAccount(): void
    {
        $saved=[]; $service=$this->service($saved,false,true);
        $this->expectException(\InvalidArgumentException::class); $this->expectExceptionMessage('email existe déjà');
        $service->import([$this->row()]);
    }
    public function testTemplateIncludesProfilesAndRealOrganisationReference(): void
    {
        $schools=$this->createMock(EcoleRepository::class);
        $schools->method('findAllUnarchived')->willReturn([(new Ecole())->setId('7')->setLibelle('ISM')]);
        $response=(new UserImportController())->template($schools); $file=$response->getFile()->getPathname();
        try {
            $book=IOFactory::load($file);
            self::assertSame(['Utilisateurs','Organisations','Instructions'],$book->getSheetNames());
            self::assertSame('Responsable d’école',$book->getSheet(0)->getCell('D2')->getValue());
            self::assertSame('Téléphone (facultatif)',$book->getSheet(0)->getCell('F1')->getValue());
            self::assertSame(7,$book->getSheet(1)->getCell('A2')->getValue());
            self::assertSame('ISM',$book->getSheet(1)->getCell('B2')->getValue());
        } finally { unlink($file); }
    }
    public function testNewOrganisationsAreCreatedOnceAndExistingOnesAreKept(): void
    {
        $saved=[]; $existing=(new Ecole())->setId('1')->setLibelle('ISM');
        $service=$this->service($saved,true,false,[$existing]);
        $service->import([
            $this->row(['organisations'=>' Nouvelle école ; ism ; Campus A ']),
            $this->row(['line'=>3,'email'=>'second@example.test','organisations'=>'nouvelle   école; CAMPUS A;1']),
        ]);
        $schools=array_values(array_filter($saved,static fn ($entity) => $entity instanceof Ecole));
        $users=array_values(array_filter($saved,static fn ($entity) => $entity instanceof User));
        self::assertCount(2,$schools); self::assertCount(2,$users);
        self::assertSame(['Nouvelle école','Campus A'],array_map(static fn ($school) => $school->getLibelle(),$schools));
        foreach ($users as $user) {
            self::assertCount(3,$user->getEcoles()); self::assertTrue($user->getEcoles()->contains($existing));
            foreach ($schools as $school) self::assertTrue($user->getEcoles()->contains($school));
        }
        self::assertSame('ISM',$existing->getLibelle()); self::assertFalse($existing->isArchived());
        self::assertFalse($schools[0]->isArchived());
    }

    public function testNoOrganisationOrUserIsPersistedWhenALaterRowIsInvalid(): void
    {
        $saved=[]; $service=$this->service($saved,false);
        try {
            $service->import([$this->row(['organisations'=>'Nouvelle école']),$this->row(['line'=>3,'email'=>'invalid'])]);
            self::fail('Invalid file accepted');
        } catch (\InvalidArgumentException $error) { self::assertSame([],$saved); }
    }

    public function testArchivedOrganisationsAreNotDuplicatedOrSilentlyReactivated(): void
    {
        $saved=[]; $school=(new Ecole())->setId('4')->setLibelle('Ancienne école')->setArchived(true);
        $service=$this->service($saved,false,false,[$school]);
        try { $service->import([$this->row(['organisations'=>'ancienne école'])]); self::fail('Archived organisation accepted'); }
        catch (\InvalidArgumentException $error) {
            self::assertStringContainsString('archivée',$error->getMessage());
            self::assertSame([],$saved); self::assertTrue($school->isArchived());
        }
    }

    private function responsable(): User
    {
        return (new User())->setRoles([Role::ECOLE_ADMIN->value])->addEcole((new Ecole())->setId('1')->setLibelle('ISM'));
    }
    public function testResponsableImportsCoachsAttachedToHisOrganisationByDefault(): void
    {
        $saved=[];
        $this->service($saved)->import([$this->row(['organisations'=>'']), $this->row(['line'=>3,'email'=>'v@example.test','profil'=>'Visiteur','organisations'=>'ISM'])], $this->responsable());
        self::assertCount(2,$saved);
        self::assertSame('ISM',$saved[0]->getEcoles()->first()->getLibelle());
    }
    public function testResponsableCannotImportResponsables(): void
    {
        $saved=[]; $this->expectExceptionMessage('coachs ou des visiteurs');
        $this->service($saved,false)->import([$this->row(['profil'=>'Responsable d’école'])], $this->responsable());
    }
    public function testResponsableCannotUseAnotherOrganisation(): void
    {
        $saved=[]; $this->expectExceptionMessage('n’est pas la vôtre');
        $this->service($saved,false)->import([$this->row(['organisations'=>'Campus'])], $this->responsable());
    }
    public function testResponsableCannotCreateAnOrganisation(): void
    {
        $saved=[]; $this->expectExceptionMessage('organisation inconnue');
        $this->service($saved,false)->import([$this->row(['organisations'=>'Nouvelle école'])], $this->responsable());
    }
}
