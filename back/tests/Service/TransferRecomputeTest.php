<?php

namespace App\Tests\Service;

use App\Entity\{Absence, Etudiant, Groupe, Jour, Liste};
use App\Repository\{GroupeRepository, ListeRepository};
use App\Service\NoteService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class TransferRecomputeTest extends TestCase
{
    public function testTransferredStudentTakesTheNewGroupNoteMinusHisOwnAbsences(): void
    {
        $liste = new Liste();
        $days = [];
        for ($i = 0; $i < 5; $i++) { $days[] = $d = (new Jour())->setListe($liste); $liste->addJour($d); }  // 10 émargements : 2 pts
        $ancien = (new Groupe())->setListe($liste)->setNote(16);
        $nouveau = (new Groupe())->setListe($liste)->setNote(12);
        $etd = (new Etudiant())->setMatricule('A');
        $etd->addAbsence((new Absence())->setJour($days[0])->setArchived(false));
        $ancien->addEtudiant($etd);

        $notes = new NoteService($this->createMock(EntityManagerInterface::class), $this->createMock(GroupeRepository::class), $this->createMock(ListeRepository::class));
        $ancien->removeEtudiant($etd);
        $nouveau->addEtudiant($etd);
        $notes->recomputeStudent($etd, $nouveau);

        self::assertSame(10.0, $etd->getNoteEtd(), '12 − 1 absence × 2');
        self::assertSame(11.0, $etd->getNoteFinal(), '(12 + 10) ÷ 2');
        self::assertCount(1, $etd->getAbsences(), 'les absences suivent l’étudiant');
    }

    public function testNotYetGradedGroupGivesZeroLikeBeforeNotation(): void
    {
        $liste = new Liste();
        $nouveau = (new Groupe())->setListe($liste)->setNote(0);
        $etd = (new Etudiant())->setMatricule('A')->setNoteEtd(14)->setNoteFinal(15);
        $nouveau->addEtudiant($etd);
        (new NoteService($this->createMock(EntityManagerInterface::class), $this->createMock(GroupeRepository::class), $this->createMock(ListeRepository::class)))
            ->recomputeStudent($etd, $nouveau);
        self::assertSame(0.0, $etd->getNoteEtd());
        self::assertSame(0.0, $etd->getNoteFinal());
    }
}
