<?php

namespace App\Tests\Service;

use App\Entity\{AbstractEntity, Etudiant, Groupe, Jour, Liste, Rotation, User};
use App\Repository\GroupeRepository;
use App\Repository\RotationRepository;
use App\Service\RotationService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class RotationServiceTest extends TestCase
{
    private Liste $liste;
    private User $coach;
    private Jour $jour;
    private array $persistes = [];

    private static function avecId(object $o, int $id): object
    {
        (new \ReflectionProperty($o instanceof User ? User::class : AbstractEntity::class, 'id'))->setValue($o, $id);
        return $o;
    }

    private function service(?Rotation $existante = null): RotationService
    {
        $this->liste = self::avecId(new Liste(), 1);
        $this->coach = self::avecId(new User(), 7);
        $autre = self::avecId(new User(), 8);
        $this->jour = self::avecId((new Jour())->setListe($this->liste), 3);
        $g1 = (new Groupe())->setCoach($this->coach);
        $g2 = (new Groupe())->setCoach($autre);
        foreach (range(1, 6) as $i) $g1->addEtudiant(self::avecId(new Etudiant(), $i));
        $g2->addEtudiant(self::avecId(new Etudiant(), 99));
        $groupes = $this->createMock(GroupeRepository::class);
        $groupes->method('findAllByListe')->willReturn([$g1, $g2]);
        $rotations = $this->createMock(RotationRepository::class);
        $rotations->method('findOneFor')->willReturn($existante);
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('persist')->willReturnCallback(function ($e) { $this->persistes[] = $e; });
        return new RotationService($groupes, $rotations, $em);
    }

    private const SEANCES = [[[1, 2, 3], [4, 5, 6]], [[1, 4, 5], [2, 3, 6]]];

    public function testEnregistreLesSeancesDuCoachSansToucherAuxGroupes(): void
    {
        $r = $this->service()->enregistrer($this->liste, $this->coach, $this->jour, ['taille' => 3, 'regle' => 'strict', 'separes' => [[1, 2], [1, 99]]], self::SEANCES);
        self::assertSame(self::SEANCES, $r->getSeances());
        self::assertSame(['taille' => 3, 'regle' => 'strict', 'separes' => [[1, 2]]], $r->getParametres(), 'paire hors du coach ignorée');
        self::assertCount(1, $this->persistes);
    }

    public function testRemplaceLaRotationDuMemeCoachEtDeLaMemeJournee(): void
    {
        $service = $this->service();
        $existante = new Rotation($this->liste, $this->coach, $this->jour);
        $service = $this->service($existante);
        $r = $service->enregistrer($this->liste, $this->coach, $this->jour, ['taille' => 3], self::SEANCES);
        self::assertSame($existante, $r);
    }

    /** @dataProvider invalides */
    public function testRefuseUnPlanningInvalide(array $parametres, array $seances, string $message): void
    {
        $service = $this->service();
        $this->expectExceptionMessage($message);
        $service->enregistrer($this->liste, $this->coach, $this->jour, $parametres, $seances);
    }

    public function invalides(): array
    {
        return [
            'taille' => [['taille' => 5], self::SEANCES, 'Taille des groupes de séance invalide'],
            'une séance' => [['taille' => 3], [self::SEANCES[0]], 'entre 2 et 6'],
            'membre d’un autre coach' => [['taille' => 3], [[[1, 2, 3], [4, 5, 99]], self::SEANCES[1]], 'ne fait pas partie des groupes de ce coach'],
            'doublon' => [['taille' => 3], [[[1, 2, 3], [3, 5, 6]], self::SEANCES[1]], 'Séance 1 : un membre apparaît deux fois'],
            'oubli' => [['taille' => 3], [[[1, 2, 3], [4, 5]], self::SEANCES[1]], 'Séance 1 : chaque membre du coach doit figurer une fois'],
        ];
    }

    public function testRefuseUneJourneeDUnAutreProjet(): void
    {
        $service = $this->service();
        $this->jour->setListe(self::avecId(new Liste(), 2));
        $this->expectExceptionMessage('Cette journée n’appartient pas au projet.');
        $service->enregistrer($this->liste, $this->coach, $this->jour, ['taille' => 3], self::SEANCES);
    }
}
