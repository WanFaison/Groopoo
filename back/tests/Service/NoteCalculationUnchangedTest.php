<?php

namespace App\Tests\Service;

use App\Entity\{Absence, Etudiant, Groupe, Jour, Liste};
use App\Repository\{GroupeRepository, ListeRepository};
use App\Service\NoteService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/**
 * Garantit que le calcul des notes après émargement et notation est strictement identique
 * au calcul d'origine (copié ci-dessous tel qu'il était avant les imports d'absences).
 */
final class NoteCalculationUnchangedTest extends TestCase
{
    /** Copie du calcul d'origine : [noteEtd, noteFinal]. */
    private static function original(float $note, Etudiant $etd, Liste $liste): array
    {
        $periods = ($liste->getJours()->count()) * 2;
        $pts = $periods > 0 ? 20.0 / $periods : 20.0;
        $check = static fn (float $n): float => max(0.0, min(20.0, $n));
        $noteEtd = $note;
        foreach ($etd->getAbsences() as $absence) {
            if (!$absence->isArchived() && $absence->getJour()?->getListe() === $liste) {
                $noteEtd -= $pts;
            }
        }
        $final = $noteEtd >= 1 ? round(($note + $check($noteEtd)) / 2, 2) : 0.0;
        return [$check($noteEtd), $check($final)];
    }

    public function testRandomListsGiveExactlyTheOriginalNotes(): void
    {
        mt_srand(20261115);
        for ($case = 0; $case < 300; $case++) {
            $liste = new Liste();
            $other = new Liste();
            $days = [];
            for ($d = 0, $n = mt_rand(0, 6); $d < $n; $d++) {
                $days[] = $day = (new Jour())->setListe($liste);
                $liste->addJour($day);
            }
            $otherDay = (new Jour())->setListe($other);
            $groupe = (new Groupe())->setListe($liste);
            $groupe->setId((string) ($case + 1));
            for ($s = 0; $s < 4; $s++) {
                $etd = (new Etudiant())->setMatricule("M$case-$s");
                for ($a = 0, $count = mt_rand(0, 2 * max(1, count($days)) + 1); $a < $count; $a++) {
                    // Absences de cette liste, parfois archivées, parfois d'une autre liste.
                    $jour = $days && mt_rand(0, 5) > 0 ? $days[array_rand($days)] : $otherDay;
                    $etd->addAbsence((new Absence())->setJour($jour)->setArchived(mt_rand(0, 6) === 0));
                }
                $groupe->addEtudiant($etd);
            }
            $note = [0, 0.5, 7.25, 10, 13.75, 14, 17.5, 20][mt_rand(0, 7)];
            $expected = [];
            foreach ($groupe->getEtudiant() as $etd) {
                $expected[] = self::original((float) $note, $etd, $liste);
            }

            $groupes = $this->createMock(GroupeRepository::class);
            $groupes->method('find')->willReturn($groupe);
            (new NoteService($this->createMock(EntityManagerInterface::class), $groupes, $this->createMock(ListeRepository::class)))
                ->manageNotes([['id' => $case + 1, 'note' => $note]]);

            foreach (array_values($groupe->getEtudiant()->toArray()) as $i => $etd) {
                self::assertSame($expected[$i], [$etd->getNoteEtd(), $etd->getNoteFinal()], "cas $case, étudiant $i, note $note, ".count($days).' journée(s)');
            }
        }
    }
}
