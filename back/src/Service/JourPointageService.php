<?php

namespace App\Service;

use App\Entity\Jour;
use App\Entity\JourPointage;
use App\Entity\User;
use App\Repository\JourPointageRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Pointage par compte : chaque coach signale qu'il a fait l'émargement de ses groupes pour la journée.
 * Les responsables voient l'avancement (« 4/27 coachs »).
 */
class JourPointageService
{
    public function __construct(
        private JourPointageRepository $pointages,
        private CoachService $coaches,
        private EntityManagerInterface $em,
    ) {}

    public function set(Jour $jour, User $user, bool $pointee): void
    {
        try {
            $existing = $this->pointages->findOneFor($jour, $user);
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
            throw new \InvalidArgumentException('Pointage indisponible : la mise à jour de la base (table jour_pointage) n’a pas encore été faite.');
        }
        if ($pointee && !$existing) {
            $this->em->persist(new JourPointage($jour, $user));
        } elseif (!$pointee && $existing) {
            $this->em->remove($existing);
        }
        $this->em->flush();
    }

    /**
     * L'appel des groupes d'un coach a été enregistré (par lui ou par un responsable à sa place) :
     * le coach est marqué « pointé » pour la journée. Ne retire jamais un pointage existant.
     *
     * @param iterable<User> $coachs
     * @return int nombre de coachs nouvellement pointés
     */
    public function pointerApresAppel(Jour $jour, iterable $coachs): int
    {
        $nouveaux = 0;
        $vus = [];
        try {
            foreach ($coachs as $coach) {
                if (isset($vus[$coach->getId()])) continue;
                $vus[$coach->getId()] = true;
                if (!$this->pointages->findOneFor($jour, $coach)) {
                    $this->em->persist(new JourPointage($jour, $coach));
                    $nouveaux++;
                }
            }
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
            return 0; // table pas encore créée : les absences restent enregistrées
        }
        if ($nouveaux) $this->em->flush();
        return $nouveaux;
    }

    /**
     * @param list<User>|null $attendus coachs de la liste (calculés une fois pour plusieurs journées)
     * @return array{moi: array{pointee: bool, le: ?string}, attendus: int, faits: int, pointes: list<array{nom: string, le: string, coach: bool}>}
     */
    public function describe(Jour $jour, ?User $moi, ?array $attendus = null): array
    {
        $attendus ??= $jour->getListe() ? $this->coaches->getAllCoachInListe($jour->getListe()) : [];
        $ids = array_flip(array_map(static fn (User $u) => $u->getId(), $attendus));
        $pointes = []; $mien = null; $faits = 0;
        try {
            $existants = $this->pointages->findForJour($jour);
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
            // Table pas encore créée en base : les journées restent visibles, sans pointage.
            $existants = [];
        }
        foreach ($existants as $p) {
            $user = $p->getUser();
            $coach = isset($ids[$user->getId()]);
            if ($coach) $faits++;
            if ($moi && $user->getId() === $moi->getId()) $mien = $p;
            $pointes[] = [
                'id' => $user->getId(),
                'nom' => trim(($user->getPrenom() ?? '').' '.($user->getNom() ?? '')) ?: $user->getUserIdentifier(),
                'le' => $p->getPointeLe()->format(DATE_ATOM),
                'coach' => $coach,
            ];
        }
        return [
            // Heure avec le fuseau du serveur (ISO 8601) : le navigateur l'affiche dans l'heure locale de l'utilisateur.
            'moi' => ['pointee' => $mien !== null, 'le' => $mien?->getPointeLe()->format(DATE_ATOM)],
            'attendus' => count($attendus),
            'faits' => $faits,
            'pointes' => $pointes,
        ];
    }

    /** @return list<User> */
    public function coachsAttendus(Jour $jour): array
    {
        return $jour->getListe() ? $this->coaches->getAllCoachInListe($jour->getListe()) : [];
    }
}
