<?php

namespace App\Tests\Service;

use App\Entity\Ecole;
use App\Entity\Salle;
use App\Entity\User;
use App\Repository\SalleRepository;
use App\Repository\UserRepository;
use App\Service\GroupImportCoachResolver;
use PHPUnit\Framework\TestCase;

final class GroupImportCoachResolverTest extends TestCase
{
    private function coach(int $id, string $nom, string $prenom): User
    {
        $coach = (new User())->setNom($nom)->setPrenom($prenom)->setRoles(['ROLE_COACH']);
        (new \ReflectionProperty(User::class, 'id'))->setValue($coach, $id);
        return $coach;
    }

    private function room(int $id, string $libelle): Salle
    {
        return (new Salle())->setLibelle($libelle)->setId((string) $id);
    }

    private function resolver(array $coaches, array $rooms): GroupImportCoachResolver
    {
        $users = $this->createMock(UserRepository::class);
        $users->method('findAllByEcoleOrRole')->willReturn($coaches);
        $salles = $this->createMock(SalleRepository::class);
        $salles->method('findAllForEcole')->willReturn($rooms);
        return new GroupImportCoachResolver($users, $salles);
    }

    public function testNamesMatchWhateverTheOrderCaseAccentsOrHyphens(): void
    {
        self::assertSame(GroupImportCoachResolver::nameKey('NDINGA Christ-Ferly'), GroupImportCoachResolver::nameKey('christ ferly  Ndinga'));
        self::assertSame(GroupImportCoachResolver::nameKey('HOUNSOU Agossi Damienne'), GroupImportCoachResolver::nameKey('Hounsou Agossi Damiénne'));
        self::assertSame('ebene', GroupImportCoachResolver::nameKey('ÉBÈNE'));
    }

    public function testFileRoomIsKeptAndOthersGetTheNextFreeRoom(): void
    {
        $ndinga = $this->coach(1, 'NDINGA', 'Christ-Ferly');
        $hounsou = $this->coach(2, 'HOUNSOU', 'Agossi Damienne');
        [$r1, $r2, $r3] = [$this->room(10, 'Salle 1'), $this->room(11, 'Salle 2'), $this->room(12, 'Salle 3')];
        $result = $this->resolver([$ndinga, $hounsou], [$r1, $r2, $r3])->resolve(new Ecole(), [
            ['groupName' => 'L2 - Groupe 31', 'coach' => 'NDINGA Christ-Ferly', 'salle' => ''],
            ['groupName' => 'L2 - Groupe 82', 'coach' => 'NDINGA Christ-Ferly', 'salle' => 'salle 2'],
            ['groupName' => 'L2 - Groupe 27', 'coach' => 'HOUNSOU Agossi Damienne'],
            ['groupName' => 'L2 - Groupe 99'],
        ]);
        self::assertSame($ndinga, $result[0]['coach']);
        self::assertSame($r2, $result[0]['room'], 'une seule salle par coach, celle du fichier');
        self::assertSame($r2, $result[1]['room']);
        self::assertSame($hounsou, $result[2]['coach']);
        self::assertSame($r1, $result[2]['room'], 'première salle libre');
        self::assertArrayNotHasKey(3, $result, 'groupe sans coach');
    }

    public function testUnknownAndAmbiguousCoachesBlockTheImportWithEveryProblem(): void
    {
        $twins = [$this->coach(1, 'DIOP', 'Awa'), $this->coach(2, 'Diop', 'Awa')];
        try {
            $this->resolver($twins, [$this->room(10, 'Salle 1')])->resolve(new Ecole(), [
                ['groupName' => 'Groupe 1', 'coach' => 'FALL Moussa'],
                ['groupName' => 'Groupe 2', 'coach' => 'DIOP Awa'],
            ]);
            self::fail('Import accepté');
        } catch (\InvalidArgumentException $error) {
            self::assertStringContainsString('aucun groupe n’a été créé', $error->getMessage());
            self::assertStringContainsString('Groupe 1 : coach « FALL Moussa » introuvable', $error->getMessage());
            self::assertStringContainsString('Groupe 2 : coach « DIOP Awa » ambigu', $error->getMessage());
        }
    }

    public function testACoachCannotHaveTwoRoomsAndARoomCannotHaveTwoCoaches(): void
    {
        $a = $this->coach(1, 'A', 'Coach');
        $b = $this->coach(2, 'B', 'Coach');
        $rooms = [$this->room(10, 'Salle 1'), $this->room(11, 'Salle 2')];
        $this->expectExceptionMessageMatches('/n’a qu’une salle.*\n- Salle « Salle 1 » indiquée pour deux coachs/s');
        $this->resolver([$a, $b], $rooms)->resolve(new Ecole(), [
            ['groupName' => 'G1', 'coach' => 'A Coach', 'salle' => 'Salle 1'],
            ['groupName' => 'G2', 'coach' => 'A Coach', 'salle' => 'Salle 2'],
            ['groupName' => 'G3', 'coach' => 'B Coach', 'salle' => 'Salle 1'],
        ]);
    }

    public function testNotEnoughFreeRoomsIsReported(): void
    {
        $this->expectExceptionMessage('Salles insuffisantes : 2 coach(s) sans salle indiquée pour 1 salle(s) libre(s)');
        $this->resolver([$this->coach(1, 'A', 'X'), $this->coach(2, 'B', 'Y')], [$this->room(10, 'Salle 1')])
            ->resolve(new Ecole(), [['groupName' => 'G1', 'coach' => 'A X'], ['groupName' => 'G2', 'coach' => 'B Y']]);
    }

    public function testUnknownRoomIsReported(): void
    {
        $this->expectExceptionMessage('G1 : salle « Amphi » introuvable dans cette école.');
        $this->resolver([$this->coach(1, 'A', 'X')], [$this->room(10, 'Salle 1')])
            ->resolve(new Ecole(), [['groupName' => 'G1', 'coach' => 'A X', 'salle' => 'Amphi']]);
    }
}
