<?php

namespace App\Tests\Service;

use App\Entity\Abonnement;
use App\Entity\Commande;
use App\Entity\Ecole;
use App\Entity\User;
use App\EventSubscriber\OffreSubscriber;
use App\Repository\AbonnementRepository;
use App\Repository\CommandeRepository;
use App\Service\AbonnementService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/** Offres phase 1 : limites du Pass Projet, organisations historiques, commandes déclarées puis validées. */
final class AbonnementServiceTest extends TestCase
{
    private function service(array $abonnements, array $commandes = []): AbonnementService
    {
        $abos = $this->createMock(AbonnementRepository::class);
        $abos->method('count')->willReturn(count($abonnements));
        $abos->method('findBy')->willReturn($abonnements);
        $cmd = $this->createMock(CommandeRepository::class);
        $cmd->method('findBy')->willReturn($commandes);
        return new AbonnementService($this->createMock(EntityManagerInterface::class), $cmd, $abos);
    }

    private static function pass(Ecole $e, string $debut = '-1 day', string $fin = '+59 days', ?int $projets = 1): Abonnement
    {
        return new Abonnement($e, Abonnement::PASS, new \DateTimeImmutable($debut), new \DateTimeImmutable($fin), 400, $projets);
    }

    public function testOrganisationHistoriqueJamaisLimitee(): void
    {
        $e = new Ecole();
        self::assertNull($this->service([])->refusCreation($e, 5000));
        self::assertFalse($this->service([])->lectureSeule($e));
    }

    public function testDecouverteNePermetPasDeCreerDeProjet(): void
    {
        $e = new Ecole();
        $decouverte = new Abonnement($e, Abonnement::DECOUVERTE, new \DateTimeImmutable('-1 day'), null, null, 0);
        self::assertStringContainsString('Aucune offre active', $this->service([$decouverte])->refusCreation($e, 10));
    }

    public function testPassUnProjetEtQuatreCentsMembres(): void
    {
        $e = new Ecole();
        $s = $this->service([self::pass($e)]);
        self::assertNull($s->refusCreation($e, 400));
        self::assertStringContainsString('400 membres au maximum', $s->refusCreation($e, 401));
        $deja = $this->service([self::pass($e, projets: 0)]);
        self::assertStringContainsString('déjà servi', $deja->refusCreation($e, 10));
    }

    public function testPassEchuPasseLesProjetsEnLectureSeule(): void
    {
        $e = new Ecole();
        self::assertTrue($this->service([self::pass($e, '-70 days', '-10 days')])->lectureSeule($e));
        self::assertFalse($this->service([self::pass($e)])->lectureSeule($e));
    }

    public function testDeclarationVerifieNumeroEtTransaction(): void
    {
        $c = new Commande('GRP-0001', new User(), new Ecole(), Abonnement::PASS, 15000, 'wave');
        $s = $this->service([]);
        $s->declarer($c, '+221 77 123 45 67', 'TX8F2K');
        self::assertSame([Commande::DECLAREE, '771234567'], [$c->getStatut(), $c->getTelephone()]);
        $this->expectExceptionMessage('9 chiffres');
        $s->declarer($c, '77 12', 'TX');
    }

    public function testValidationActiveUnPassDeSoixanteJours(): void
    {
        $c = new Commande('GRP-0002', new User(), new Ecole(), Abonnement::PASS, 15000, 'orange');
        $a = $this->service([])->valider($c, new \DateTimeImmutable('2026-12-01 10:00'));
        self::assertSame(Commande::PAYEE, $c->getStatut());
        self::assertSame(['pass', '2027-01-30', 400, 1], [$a->getOffre(), $a->getFin()->format('Y-m-d'), $a->getQuotaMembres(), $a->getProjetsRestants()]);
        $this->expectExceptionMessage('déjà validée');
        $this->service([])->valider($c);
    }

    public function testUneCommandeEnCoursEstReprise(): void
    {
        $e = new Ecole();
        $enCours = new Commande('GRP-0003', new User(), $e, Abonnement::PASS, 15000, 'wave');
        self::assertSame($enCours, $this->service([], [$enCours])->commander(new User(), $e, 'wave'));
        $this->expectExceptionMessage('Wave ou Orange Money');
        $this->service([])->commander(new User(), $e, 'carte');
    }

    public function testComptageDesMembresEnvoyes(): void
    {
        self::assertSame(3, OffreSubscriber::compterMembres(['etudiants' => [1, 2, 3]]));
        self::assertSame(5, OffreSubscriber::compterMembres(['etudiantGroups' => [['etudiants' => [1, 2]], ['etudiants' => [3, 4, 5]]]]));
    }
}
