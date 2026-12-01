<?php

namespace App\Tests\Service;

use App\Entity\{Abonnement, DemandeDevis, Ecole, User};
use App\Enums\Role;
use App\Repository\{AbonnementRepository, CommandeRepository, EcoleRepository, UserRepository};
use App\Service\{AbonnementService, ActivationDevisService};
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class ActivationDevisTest extends TestCase
{
    private array $persistes = [];

    private function service(array $ecoles = [], ?User $existant = null): ActivationDevisService
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('persist')->willReturnCallback(function ($o) { $this->persistes[] = $o; });
        $repoEcoles = $this->createMock(EcoleRepository::class);
        $repoEcoles->method('findAll')->willReturn($ecoles);
        $users = $this->createMock(UserRepository::class);
        $users->method('findOneBy')->willReturn($existant);
        $users->method('createUser')->willReturnCallback(static fn ($mdp, $email, $nom, $prenom) => (new User())->setUsername($nom)->setEmail($email)->setNom($nom)->setPrenom($prenom)->setPassword('h'));
        $abonnements = new AbonnementService($em, $this->createMock(CommandeRepository::class), $this->createMock(AbonnementRepository::class));
        return new ActivationDevisService($em, $repoEcoles, $users, $abonnements);
    }

    private function de(array $o = []): array { return $o + ['debut' => '2026-12-01', 'fin' => '2027-11-30', 'compte' => true]; }

    public function testCreatesOrganisationOfferAndResponsable(): void
    {
        $demande = new DemandeDevis('ISM Dakar', 1200, 'Direction@ISM.sn');
        $r = $this->service()->activer($demande, $this->de());
        self::assertTrue($r['organisation']['creee']);
        self::assertSame('ISM Dakar', $r['organisation']['libelle']);
        self::assertTrue($demande->isTraitee());
        $abo = array_values(array_filter($this->persistes, static fn ($o) => $o instanceof Abonnement))[0];
        self::assertSame(Abonnement::ETABLISSEMENT, $abo->getOffre());
        self::assertSame(1200, $abo->getQuotaMembres());
        $user = array_values(array_filter($this->persistes, static fn ($o) => $o instanceof User))[0];
        self::assertContains(Role::ECOLE_ADMIN->value, $user->getRoles());
        self::assertSame('direction@ism.sn', $r['compte']['email']);
        self::assertSame('direction', $r['compte']['username']);
        self::assertMatchesRegularExpression('/^[a-f0-9]{20}$/', $r['compte']['motDePasse']);
    }

    public function testReusesTheOrganisationWithTheSameNameAndAnExistingAccount(): void
    {
        $ism = (new Ecole())->setLibelle('  ism dakar ')->setArchived(true)->setId('4');
        $existant = (new User())->setUsername('dir')->setRoles([Role::ECOLE_ADMIN->value]);
        $r = $this->service([$ism], $existant)->activer(new DemandeDevis('ISM Dakar', 50, 'dir@ism.sn'), $this->de());
        self::assertFalse($r['organisation']['creee']);
        self::assertFalse($ism->isArchived());
        self::assertTrue($r['compte']['existant']); self::assertNull($r['compte']['motDePasse']);
        self::assertTrue($existant->getEcoles()->contains($ism));
    }

    public function testPhoneContactCannotReceiveAnAccountAndNothingIsWritten(): void
    {
        $demande = new DemandeDevis('ISM', 50, '77 123 45 67');
        try { $this->service()->activer($demande, $this->de()); self::fail('accepté'); }
        catch (\InvalidArgumentException $e) { self::assertStringContainsString('e-mail', $e->getMessage()); }
        self::assertSame([], $this->persistes); self::assertFalse($demande->isTraitee());
    }

    public function testWithoutAccountAndInvalidDates(): void
    {
        $r = $this->service()->activer(new DemandeDevis('Lycée X', 300, '77 123 45 67'), $this->de(['compte' => false]));
        self::assertNull($r['compte']);
        $this->expectExceptionMessage('date de fin');
        $this->service()->activer(new DemandeDevis('Lycée Y', 300, 'a@b.sn'), $this->de(['fin' => '2026-11-01']));
    }
}
