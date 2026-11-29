<?php

namespace App\Tests\Service;

use App\Entity\{Groupe, Jury, Liste};
use App\Repository\{EtudiantRepository, GroupeRepository, JuryRepository, ListeRepository, SalleRepository};
use App\Service\{ExportService, GroupeService};
use PhpOffice\PhpSpreadsheet\IOFactory;
use PHPUnit\Framework\TestCase;

/** « Exporter le jury » (étape 6) : la feuille liste les finalistes retenus. */
final class JuryFinalExportTest extends TestCase
{
    private function export(array $groupes): ExportService
    {
        $jurys = $this->createMock(JuryRepository::class);
        $jurys->method('findFinalistJuryByList')->willReturn((new Jury())->setLibelle('Jury Finaliste')->setFinal(true));
        $repo = $this->createMock(GroupeRepository::class);
        $repo->method('findAllByListe')->willReturn($groupes);
        return new ExportService($jurys, $this->createMock(GroupeService::class), $this->createMock(EtudiantRepository::class),
            $this->createMock(SalleRepository::class), $this->createMock(ListeRepository::class), $repo);
    }

    private function groupe(int $id, string $nom, float $note, bool $final): Groupe
    {
        $g = (new Groupe())->setLibelle($nom)->setNote($note)->setFinal($final);
        (new \ReflectionProperty(\App\Entity\AbstractEntity::class, 'id'))->setValue($g, $id);
        return $g;
    }

    public function testModeFinalListeLesFinalistesRetenus(): void
    {
        $fichier = $this->export([$this->groupe(1, 'G1', 18, false), $this->groupe(2, 'G2', 15, true), $this->groupe(3, 'G3', 17, true)])
            ->makeFinalJurySheet((new Liste())->setLibelle('Projet'), 'final');
        self::assertSame('G3 - G2', IOFactory::load($fichier)->getActiveSheet()->getCell('B1')->getValue());
    }

    public function testModeFinalSansFinalisteLeDit(): void
    {
        $fichier = $this->export([$this->groupe(1, 'G1', 18, false)])->makeFinalJurySheet((new Liste())->setLibelle('Projet'), 'final');
        self::assertSame('Aucun finaliste retenu', IOFactory::load($fichier)->getActiveSheet()->getCell('B1')->getValue());
    }
}
