<?php

namespace App\Service;

use App\Entity\Absence;
use App\Entity\Jour;
use App\Enums\AbsenceType;
use App\Repository\EtudiantRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Absences venues de l'import d'une liste existante (colonne « Absences » = émargements manqués).
 * À la création d'une journée, chaque étudiant de la liste qui a encore des absences importées
 * est coché « absent » à l'émargement 1, puis à l'émargement 2 s'il lui en reste.
 * Le compteur diminue d'autant. Ce sont ensuite des absences ordinaires, modifiables dans l'émargement.
 * Aucune note n'est calculée ici.
 */
class ImportedAbsenceService
{
    public function __construct(private EntityManagerInterface $em, private EtudiantRepository $etudiants) {}

    /** @return int nombre d'absences cochées sur cette journée */
    public function placeOn(Jour $jour): int
    {
        $liste = $jour->getListe();
        if (!$liste) {
            return 0;
        }
        $students = $this->etudiants->findWithImportedAbsences($liste);

        $placed = 0;
        foreach ($students as $student) {
            $remaining = (int) $student->getAbsencesImportees();
            foreach ([AbsenceType::Emargement_1, AbsenceType::Emargement_2] as $type) {
                if ($remaining <= 0) break;
                $absence = (new Absence())->setJour($jour)->setEtudiant($student)->setArchived(false)->setType($type);
                $this->em->persist($absence);
                $remaining--;
                $placed++;
            }
            $student->setAbsencesImportees($remaining > 0 ? $remaining : null);
            $this->em->persist($student);
        }
        if ($placed) {
            $this->em->flush();
        }
        return $placed;
    }
}
