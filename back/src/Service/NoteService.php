<?php

namespace App\Service;

use App\Entity\Etudiant;
use App\Entity\Groupe;
use App\Entity\Liste;
use App\Repository\GroupeRepository;
use App\Repository\ListeRepository;
use Doctrine\ORM\EntityManagerInterface;

class NoteService{
    private $entityManager;
    private $groupeRepository;
    private $listeRepository;
    public function __construct(EntityManagerInterface $entityManager, GroupeRepository $groupeRepository, ListeRepository $listeRepository)
    {
        $this->entityManager = $entityManager;
        $this->groupeRepository = $groupeRepository;
        $this->listeRepository = $listeRepository;
    }

    public function manageNotes(array $notes): Liste
    {
        if (!$notes) {
            throw new \InvalidArgumentException('Aucune note fournie');
        }
        $liste = null;
        $validated = [];
        foreach ($notes as $note) {
            if (!is_array($note) || !isset($note['id'], $note['note']) || !is_numeric($note['note']) || !is_finite((float) $note['note']) || $note['note'] < 0 || $note['note'] > 20) {
                throw new \InvalidArgumentException('Chaque note doit être comprise entre 0 et 20');
            }
            $groupe = $this->groupeRepository->find($note['id']);
            if (!$groupe) {
                throw new \InvalidArgumentException('Groupe introuvable');
            }
            $liste ??= $groupe->getListe();
            if ($liste !== $groupe->getListe() || isset($validated[$note['id']])) {
                throw new \InvalidArgumentException('Les notes doivent concerner des groupes distincts de la même liste');
            }
            $validated[$note['id']] = [$groupe, (float) $note['note']];
        }
        $pts = $this->marksPerPeriod($liste);
        foreach ($validated as [$groupe, $note]) {
            $groupe->setNote($note);
            $this->applyStudentNotes($groupe, $note, $liste, $pts);
            $this->entityManager->persist($groupe);
        }
        $this->entityManager->flush();
        return $liste;
    }

    /** Note individuelle = note du groupe − pts par émargement manqué (absences cochées dans l'émargement). */
    private function applyStudentNotes(Groupe $groupe, float $note, Liste $liste, float $pts): void
    {
        foreach ($groupe->getEtudiant() as $etd) {
            $this->applyStudentNote($etd, $note, $liste, $pts);
        }
    }

    /**
     * Après un transfert : la note de l'étudiant suit la note de son nouveau groupe,
     * ses absences (liées à lui, pas au groupe) restant déduites. Sans flush.
     */
    public function recomputeStudent(Etudiant $etd, Groupe $groupe): void
    {
        $liste = $groupe->getListe();
        if ($liste) {
            $this->applyStudentNote($etd, (float) $groupe->getNote(), $liste, $this->marksPerPeriod($liste));
        }
    }

    private function applyStudentNote(Etudiant $etd, float $note, Liste $liste, float $pts): void
    {
        // Retrait absence par absence, exactement comme le calcul d'origine (mêmes arrondis flottants).
        $noteEtd = $note;
        foreach ($etd->getAbsences() as $absence) {
            if (!$absence->isArchived() && $absence->getJour()?->getListe() === $liste) {
                $noteEtd -= $pts;
            }
        }
        $etd->setNoteEtd($this->checkNote($noteEtd));
        $final = $noteEtd >= 1 ? round(($note + $this->checkNote($noteEtd)) / 2, 2) : 0.0;
        $etd->setNoteFinal($this->checkNote($final));
        $this->entityManager->persist($etd);
    }

    private function marksPerPeriod(Liste $liste): float
    {
        $periods = ($liste->getJours()->count())*2;
        if($periods>0){
            return  20.0/$periods;
        }
        return 20.0;
    }
    private function checkNote(float $note):float
    {
        return max(0.0, min(20.0, $note));
    }

    public function setToFinal(array $groupes, bool $final): array
    {
        foreach($groupes as $grp){
            $grp->setFinal($final);
            $this->entityManager->persist($grp);
        }
        $this->entityManager->flush();
        return $groupes;
    }

    public function hasGroupWithNoteAboveZero(array $groupes): bool
    {
        foreach ($groupes as $groupe) {
            if ($groupe->getNote() > 0) {return true;}
        }
        return false;
    }

    public function saveNotesInDB(Liste $liste)
    {
        $notesDB = [];
        $groups = $liste->getGroupes()->toArray();

        foreach($groups as $grp){
            array_push($notesDB, ['id'=>$grp->getId(), 'note'=>$grp->getNote()]);
        }
        $liste->setNotes($notesDB);
        $this->listeRepository->addOrUpdate($liste);
    }
}
