<?php

namespace App\Tests\Service;

use App\Entity\{Absence, Etudiant, Jour, Liste};
use App\Enums\AbsenceType;
use App\Repository\EtudiantRepository;
use App\Service\ImportedAbsenceService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class ImportedAbsenceServiceTest extends TestCase
{
    public function testEachNewDayMarksEmargement1Then2UntilTheImportedCountIsUsed(): void
    {
        $three = (new Etudiant())->setMatricule('A')->setAbsencesImportees(3);
        $one = (new Etudiant())->setMatricule('B')->setAbsencesImportees(1);
        $persisted = [];
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('persist')->willReturnCallback(function ($e) use (&$persisted) { $persisted[] = $e; });
        $repo = $this->createMock(EtudiantRepository::class);
        $repo->method('findWithImportedAbsences')->willReturnCallback(static fn () => array_values(array_filter([$three, $one], static fn ($s) => $s->getAbsencesImportees() > 0)));
        $service = new ImportedAbsenceService($em, $repo);
        $liste = new Liste();

        $day1 = (new Jour())->setListe($liste);
        self::assertSame(3, $service->placeOn($day1));
        $types = static fn (array $items, Etudiant $s) => array_values(array_map(static fn (Absence $a) => $a->getType(),
            array_filter($items, static fn ($a) => $a instanceof Absence && $a->getEtudiant() === $s)));
        self::assertSame([AbsenceType::Emargement_1, AbsenceType::Emargement_2], $types($persisted, $three));
        self::assertSame([AbsenceType::Emargement_1], $types($persisted, $one));
        self::assertSame(1, $three->getAbsencesImportees());
        self::assertNull($one->getAbsencesImportees());

        $persisted = [];
        self::assertSame(1, $service->placeOn((new Jour())->setListe($liste)));
        self::assertSame([AbsenceType::Emargement_1], $types($persisted, $three));
        self::assertNull($three->getAbsencesImportees());

        self::assertSame(0, $service->placeOn((new Jour())->setListe($liste)), 'plus rien à cocher');
    }
}
