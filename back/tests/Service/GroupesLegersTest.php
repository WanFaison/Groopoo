<?php

namespace App\Tests\Service;

use App\Entity\Liste;
use App\Repository\GroupeRepository;
use App\Service\GroupeService;
use PHPUnit\Framework\TestCase;

/** Étape Groupes rangée par coach : groupes sans membres, avec effectif, niveaux et salle partagée. */
final class GroupesLegersTest extends TestCase
{
    private function service(GroupeRepository $repo): GroupeService
    {
        $service = (new \ReflectionClass(GroupeService::class))->newInstanceWithoutConstructor();
        (new \ReflectionProperty(GroupeService::class, 'groupeRepository'))->setValue($service, $repo);
        return $service;
    }

    private function ligne(int $id, ?int $coach, ?string $nom, ?int $salle): array
    {
        return ['id' => $id, 'libelle' => 'G'.$id, 'note' => 12.5, 'coachId' => $coach, 'coachNom' => $nom, 'coachPrenom' => $nom ? 'Awa' : null,
            'salleId' => $salle, 'salle' => $salle ? (string) (200 + $salle) : null, 'themeId' => null, 'theme' => null];
    }

    public function testGroupesSansMembresAvecEffectifNiveauxEtSallePartagee(): void
    {
        $repo = $this->createMock(GroupeRepository::class);
        $repo->method('findLegersParListe')->willReturn([
            $this->ligne(1, 7, 'DIOP', 1), $this->ligne(2, 8, 'FALL', 1), $this->ligne(3, null, null, null),
        ]);
        $repo->expects(self::once())->method('compterMembresParNiveau')->with([1, 2, 3])->willReturn([
            ['groupe' => 1, 'niveau' => 'L2', 'n' => 3], ['groupe' => 1, 'niveau' => 'L3', 'n' => 2], ['groupe' => 2, 'niveau' => null, 'n' => 4],
        ]);
        $r = $this->service($repo)->groupesLegers(new Liste());
        self::assertEquals(['coach' => 'DIOP Awa', 'coachId' => 7, 'nbMembres' => 5, 'niveaux' => ['L2', 'L3'], 'coachsSalle' => ['FALL Awa']],
            array_intersect_key($r[0], array_flip(['coach', 'coachId', 'nbMembres', 'niveaux', 'coachsSalle'])));
        self::assertSame(4, $r[1]['nbMembres']);
        self::assertSame([], $r[1]['niveaux']);
        self::assertNull($r[2]['coach']);
        self::assertSame(0, $r[2]['nbMembres']);
        self::assertArrayNotHasKey('etudiants', $r[0], 'aucun membre dans la réponse légère');
    }

    public function testLaRechercheGardeLesSallesPartageesDeToutLeProjet(): void
    {
        $repo = $this->createMock(GroupeRepository::class);
        $repo->method('findLegersParListe')->willReturnCallback(fn (Liste $l, string $k = '') => $k === ''
            ? [$this->ligne(1, 7, 'DIOP', 1), $this->ligne(2, 8, 'FALL', 1)]
            : [$this->ligne(1, 7, 'DIOP', 1)]);
        $repo->method('compterMembresParNiveau')->willReturn([]);
        $r = $this->service($repo)->groupesLegers(new Liste(), 'diop');
        self::assertCount(1, $r);
        self::assertSame(['FALL Awa'], $r[0]['coachsSalle']);
    }
}
