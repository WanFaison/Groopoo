<?php

namespace App\Service;

use App\Entity\Jour;
use App\Entity\Liste;
use App\Entity\Rotation;
use App\Entity\User;
use App\Repository\GroupeRepository;
use App\Repository\RotationRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Rotation sans répétition (spécifications §7.1). Les listes de séance sont calculées par le navigateur ;
 * le serveur vérifie qu'elles ne contiennent que des membres des groupes du coach et les enregistre.
 * Aucune affectation de groupe, de coach, de salle ou de note n'est modifiée.
 */
class RotationService
{
    public const SEANCES_MIN = 2;
    public const SEANCES_MAX = 6;
    public const TAILLES = [3, 4];

    public function __construct(
        private GroupeRepository $groupes,
        private RotationRepository $rotations,
        private EntityManagerInterface $em,
    ) {}

    /** @return array<int, true> identifiants des membres des groupes du coach dans la liste */
    public function membresDuCoach(Liste $liste, User $coach): array
    {
        $ids = [];
        foreach ($this->groupes->findAllByListe($liste) as $g) {
            if ($g->getCoach()?->getId() !== $coach->getId()) continue;
            foreach ($g->getEtudiant() as $e) {
                if (!$e->isArchived()) $ids[$e->getId()] = true;
            }
        }
        return $ids;
    }

    public function enregistrer(Liste $liste, User $coach, Jour $jour, array $parametres, array $seances): Rotation
    {
        if ($jour->getListe()?->getId() !== $liste->getId()) {
            throw new \InvalidArgumentException('Cette journée n’appartient pas au projet.');
        }
        $membres = $this->membresDuCoach($liste, $coach);
        if (!$membres) {
            throw new \InvalidArgumentException('Ce coach n’a aucun groupe dans ce projet.');
        }
        $taille = (int) ($parametres['taille'] ?? 0);
        if (!in_array($taille, self::TAILLES, true)) {
            throw new \InvalidArgumentException('Taille des groupes de séance invalide (3 ou 4 membres).');
        }
        if (count($seances) < self::SEANCES_MIN || count($seances) > self::SEANCES_MAX) {
            throw new \InvalidArgumentException('Le nombre de séances doit être compris entre 2 et 6.');
        }
        $propres = [];
        foreach ($seances as $s => $sousGroupes) {
            if (!is_array($sousGroupes)) throw new \InvalidArgumentException('Séance invalide.');
            $vus = [];
            $seance = [];
            foreach ($sousGroupes as $sousGroupe) {
                if (!is_array($sousGroupe) || !$sousGroupe) throw new \InvalidArgumentException('Sous-groupe invalide.');
                $ligne = [];
                foreach ($sousGroupe as $id) {
                    $id = filter_var($id, FILTER_VALIDATE_INT);
                    if ($id === false || !isset($membres[$id])) {
                        throw new \InvalidArgumentException('Un membre de la rotation ne fait pas partie des groupes de ce coach.');
                    }
                    if (isset($vus[$id])) throw new \InvalidArgumentException(sprintf('Séance %d : un membre apparaît deux fois.', $s + 1));
                    $vus[$id] = true;
                    $ligne[] = $id;
                }
                $seance[] = $ligne;
            }
            if (count($vus) !== count($membres)) {
                throw new \InvalidArgumentException(sprintf('Séance %d : chaque membre du coach doit figurer une fois.', $s + 1));
            }
            $propres[] = $seance;
        }
        $separes = [];
        foreach (($parametres['separes'] ?? []) as $paire) {
            if (is_array($paire) && count($paire) === 2 && isset($membres[(int) $paire[0]], $membres[(int) $paire[1]])) {
                $separes[] = [(int) $paire[0], (int) $paire[1]];
            }
        }
        $regle = ($parametres['regle'] ?? '') === 'strict' ? 'strict' : 'moins';

        $rotation = $this->rotations->findOneFor($coach, $jour) ?? new Rotation($liste, $coach, $jour);
        $rotation->remplir(['taille' => $taille, 'regle' => $regle, 'separes' => $separes], $propres);
        $this->em->persist($rotation);
        $this->em->flush();
        return $rotation;
    }

    public function dto(Rotation $r): array
    {
        $coach = $r->getCoach();
        $salle = null;
        foreach ($this->groupes->findAllByListe($r->getListe()) as $g) {
            if ($g->getCoach()?->getId() === $coach->getId() && $g->getSalle()) { $salle = $g->getSalle()->getLibelle(); break; }
        }
        return [
            'id' => $r->getId(),
            'coachId' => $coach->getId(),
            'coach' => trim($coach->getNom().' '.$coach->getPrenom()),
            'salle' => $salle,
            'jourId' => $r->getJour()->getId(),
            'jour' => $r->getJour()->getLibelle(),
            'date' => $r->getJour()->getDate()?->format('Y-m-d'),
            'parametres' => $r->getParametres(),
            'seances' => $r->getSeances(),
            'enregistreLe' => $r->getEnregistreLe()->format(DATE_ATOM),
        ];
    }
}
