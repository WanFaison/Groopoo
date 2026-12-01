<?php

namespace App\Service;

use App\Entity\Coach;
use App\Entity\Liste;
use App\Entity\Groupe;
use App\Entity\Jury;
use App\Entity\User;
use App\Entity\Salle;
use App\Enums\Role;
use App\Repository\CoachRepository;
use App\Repository\GroupeRepository;
use App\Repository\ListeRepository;
use App\Repository\UserRepository;
use Doctrine\ORM\EntityManagerInterface;

class CoachService{
    private $entityManager;
    private $listeRepository;
    private $groupeRepository;
    private $userRepository;
    public function __construct(EntityManagerInterface $entityManager, UserRepository $userRepository, GroupeRepository $groupeRepository, ListeRepository $listeRepository)
    {
        $this->entityManager = $entityManager;
        $this->listeRepository = $listeRepository;
        $this->groupeRepository = $groupeRepository;
        $this->userRepository = $userRepository;
    }

    public function checkCoachInListe(User $coach, Liste $liste)
    {
        $filteredGrps = array_filter($coach->getGroupes()->toArray(), function (Groupe $groupe) use ($liste) {
            return $groupe->getListe() === $liste;
            });

        foreach($filteredGrps as $grp){
            $coach->removeGroupe($grp);
            $this->entityManager->persist($grp);
        }
        $this->entityManager->persist($coach);
        $this->entityManager->flush();
    }

    public function convertJsonDataToCoachArray(array $coachs):array {
        $coachArray = [];
        foreach($coachs as $c){
            $cc = $this->userRepository->find($c['id']);
            $cc ? $coachArray[]=$cc : null;
        }
        return $coachArray;
    }

    public function changeGroupCoach(Groupe $group, User $coach, ?int $roomId = null): Salle
    {
        $liste = $group->getListe();
        if (!$liste || $liste->isArchived() || $liste->isComplete() || $group->isArchived()) {
            throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Ce groupe appartient à une liste verrouillée ou archivée.');
        }
        if ($coach->isArchived()) {
            throw new \InvalidArgumentException('Ce coach est archivé.');
        }
        // A coach's room is defined by their active groups in this list only.
        $rooms = [];
        $assignedGroups = $this->groupeRepository->findAllByCoachListe($coach, $liste);
        foreach ($assignedGroups as $other) {
            $room = $other->getSalle();
            if ($room && !$room->isArchived()) $rooms[$room->getId()] = $room;
        }
        if (!$rooms) {
            // Coach sans groupe dans ce projet : il prend la salle du groupe qu'on lui confie.
            $salleGroupe = $group->getSalle();
            if (!$salleGroupe || $salleGroupe->isArchived()) {
                throw new \InvalidArgumentException('Ni ce coach ni ce groupe n’ont de salle. Choisissez une salle pour ce coach à l’étape 2. Coachs & salles.');
            }
            $rooms[$salleGroupe->getId()] = $salleGroupe;
        }
        if ($roomId !== null && !isset($rooms[$roomId])) {
            throw new \InvalidArgumentException('Cette salle n’est pas affectée à ce coach dans cette liste.');
        }
        if ($roomId === null && count($rooms) !== 1) {
            throw new \InvalidArgumentException('Choisissez la salle unique de ce coach pour tous ses groupes dans cette liste.');
        }
        $room = $roomId !== null ? $rooms[$roomId] : reset($rooms);
        // Repair legacy inconsistent assignments: one room per coach in this list.
        foreach ($assignedGroups as $other) {
            if ($other->getSalle() !== $room) {
                $other->getSalle()?->removeGroupe($other);
                $other->setSalle($room);
                $room->addGroupe($other);
                $this->entityManager->persist($other);
            }
        }
        // Keep both sides consistent, including when Doctrine collections are loaded.
        $group->getCoach()?->removeGroupe($group);
        $group->getSalle()?->removeGroupe($group);
        $group->setCoach($coach)->setSalle($room);
        $coach->addGroupe($group);
        $room->addGroupe($group);
        return $room;
    }

    /**
     * Répartit les groupes de la liste entre les paires coach–salle, à parts égales.
     * $aleatoire : groupes mélangés avant la répartition (sinon dans l'ordre de création).
     *
     * @param array<array{coach: User, room: Salle}> $assignments
     */
    public function assignCoachRooms(Liste $liste, array $assignments, bool $aleatoire = false): void
    {
        $groups = $this->groupeRepository->findAllByListe($liste);
        if ($aleatoire) {
            shuffle($groups);
        }
        if (!$assignments) {
            throw new \InvalidArgumentException('Sélectionnez au moins un coach.');
        }
        if (count($assignments) > count($groups)) {
            $c = count($assignments); $g = count($groups);
            throw new \InvalidArgumentException(sprintf('%d coachs cochés pour %d groupe%s : chaque coach doit recevoir au moins un groupe. Décochez %d coach%s.',
                $c, $g, $g > 1 ? 's' : '', $c - $g, $c - $g > 1 ? 's' : ''));
        }
        // Detach all old associations before redistributing, including loaded collections.
        foreach ($groups as $group) {
            $group->getCoach()?->removeGroupe($group);
            $group->getSalle()?->removeGroupe($group);
        }
        $base = intdiv(count($groups), count($assignments));
        $remainder = count($groups) % count($assignments);
        $offset = 0;
        foreach ($assignments as $index => $assignment) {
            $coach = $assignment['coach']; $room = $assignment['room'];
            $coach->addListe($liste);
            $size = $base + ($index < $remainder ? 1 : 0);
            for ($i = 0; $i < $size; $i++) {
                $group = $groups[$offset++];
                $group->setCoach($coach)->setSalle($room);
                $coach->addGroupe($group); $room->addGroupe($group);
                $this->entityManager->persist($group);
            }
            $this->entityManager->persist($coach);
        }
        $this->makeJury($liste, array_column($assignments, 'coach'));
    }

    /**
     * Change seulement la salle des coachs déjà répartis : chacun garde ses groupes et ses jurys,
     * ses groupes passent dans la nouvelle salle. Les coachs cochés doivent être exactement
     * ceux qui encadrent déjà des groupes de la liste.
     *
     * @param array<array{coach: User, room: Salle}> $assignments
     * @return int nombre de coachs qui ont changé de salle
     */
    public function changerSalles(Liste $liste, array $assignments): int
    {
        $parCoach = [];
        foreach ($this->groupeRepository->findAllByListe($liste) as $groupe) {
            if ($groupe->getCoach()) $parCoach[$groupe->getCoach()->getId()][] = $groupe;
        }
        $coches = array_map(static fn ($a) => $a['coach']->getId(), $assignments);
        sort($coches); $actuels = array_keys($parCoach); sort($actuels);
        if ($coches !== $actuels) {
            throw new \InvalidArgumentException('Les coachs cochés ne sont pas ceux de la répartition enregistrée : validez une nouvelle répartition complète.');
        }
        $changes = 0;
        foreach ($assignments as $a) {
            $coach = $a['coach']; $room = $a['room']; $bouge = false;
            foreach ($parCoach[$coach->getId()] as $groupe) {
                if ($groupe->getSalle() === $room) continue;
                $groupe->getSalle()?->removeGroupe($groupe);
                $groupe->setSalle($room); $room->addGroupe($groupe);
                $this->entityManager->persist($groupe); $bouge = true;
            }
            if ($bouge) $changes++;
        }
        $this->entityManager->flush();
        return $changes;
    }

    /**
     * Remplace le coach d'une salle : tous les groupes de $ancien dans la liste passent à $nouveau,
     * qui reprend la même salle, et $nouveau remplace $ancien dans les jurys de la liste.
     * $nouveau doit être un coach de l'école sans groupe dans cette liste (sinon il aurait deux salles).
     *
     * @return int nombre de groupes repris
     */
    public function replaceCoach(Liste $liste, User $ancien, User $nouveau): int
    {
        if ($liste->isArchived() || $liste->isComplete()) {
            throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Cette liste est verrouillée ou archivée.');
        }
        if ($ancien === $nouveau || $ancien->getId() === $nouveau->getId()) {
            throw new \InvalidArgumentException('Choisissez un autre coach.');
        }
        if ($nouveau->isArchived() || !in_array(Role::COACH->value, $nouveau->getRoles(), true)
            || ($liste->getEcole() && !$nouveau->getEcoles()->contains($liste->getEcole()))) {
            throw new \InvalidArgumentException('Le nouveau coach doit être un coach actif de cette organisation.');
        }
        if ($this->groupeRepository->findAllByCoachListe($nouveau, $liste)) {
            throw new \InvalidArgumentException('Ce coach a déjà des groupes dans cette liste : utilisez « Déplacer le groupe » sur chaque groupe.');
        }
        $groupes = $this->groupeRepository->findAllByCoachListe($ancien, $liste);
        if (!$groupes) {
            throw new \InvalidArgumentException('Le coach à remplacer n’a aucun groupe dans cette liste.');
        }
        foreach ($groupes as $groupe) {
            $ancien->removeGroupe($groupe);
            $groupe->setCoach($nouveau);
            $nouveau->addGroupe($groupe);
            $this->entityManager->persist($groupe);
        }
        foreach ($liste->getJuries() as $jury) {
            if ($jury->getCoaches()->contains($ancien)) {
                $jury->removeCoach($ancien);
                if (!$jury->getCoaches()->contains($nouveau)) $jury->addCoach($nouveau);
                $this->entityManager->persist($jury);
            }
        }
        $ancien->removeListe($liste);
        $nouveau->addListe($liste);
        $this->entityManager->persist($ancien);
        $this->entityManager->persist($nouveau);
        $this->entityManager->flush();
        return count($groupes);
    }

    /**
     * Ajoute un 2e coach dans une salle déjà occupée : les groupes indiqués (de cette salle) lui sont confiés,
     * dans la même salle. Le coach ajouté doit être un coach libre de l'école (aucun groupe dans la liste).
     *
     * @param list<Groupe> $groupes
     */
    public function addCoachToRoom(Liste $liste, Salle $salle, User $coach, array $groupes): int
    {
        if ($liste->isArchived() || $liste->isComplete()) {
            throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Cette liste est verrouillée ou archivée.');
        }
        if ($coach->isArchived() || !in_array(Role::COACH->value, $coach->getRoles(), true)
            || ($liste->getEcole() && !$coach->getEcoles()->contains($liste->getEcole()))) {
            throw new \InvalidArgumentException('Le coach ajouté doit être un coach actif de cette organisation.');
        }
        if ($this->groupeRepository->findAllByCoachListe($coach, $liste)) {
            throw new \InvalidArgumentException('Ce coach a déjà des groupes dans cette liste : utilisez « Déplacer le groupe ».');
        }
        if (!$groupes) {
            throw new \InvalidArgumentException('Cochez au moins un groupe à confier au coach ajouté.');
        }
        foreach ($groupes as $groupe) {
            if ($groupe->getListe() !== $liste || $groupe->getSalle() !== $salle) {
                throw new \InvalidArgumentException('Les groupes choisis doivent être dans la salle '.$salle->getLibelle().' de cette liste.');
            }
        }
        foreach ($groupes as $groupe) {
            $groupe->getCoach()?->removeGroupe($groupe);
            $groupe->setCoach($coach);
            $coach->addGroupe($groupe);
            $this->entityManager->persist($groupe);
        }
        $coach->addListe($liste);
        $this->entityManager->persist($coach);
        $this->entityManager->flush();
        return count($groupes);
    }

    public function makeJury(Liste $liste, array $coaches)
    {
        foreach ($liste->getJuries()->toArray() as $jury) {
            if ($jury->isFinal()) continue;
            foreach ($jury->getGroupes()->toArray() as $group) $jury->removeGroupe($group);
            foreach ($jury->getCoaches()->toArray() as $member) $jury->removeCoach($member);
            $liste->removeJury($jury);
            $this->entityManager->remove($jury);
        }
        $available = $this->userRepository->findAllByEcoleOrRole($liste->getEcole(), Role::COACH->value);
        $extras = array_values(array_filter($available, static fn ($coach) => !in_array($coach, $coaches, true)));
        shuffle($extras);
        foreach ($coaches as $index => $coach) {
            $groups = array_values(array_filter($coach->getGroupes()->toArray(), static fn (Groupe $group) =>
                $group->getListe() === $liste && $group->getCoach() === $coach && !$group->isArchived()));
            if (!$groups) continue;
            $jury = (new Jury())->setArchived(false)->setListe($liste)
                ->setLibelle('Jury '.($index + 1).' - '.$groups[0]->getSalle()->getLibelle());
            $liste->addJury($jury);
            $jury->addCoach($coaches[($index + 1) % count($coaches)]);
            if (isset($extras[$index])) $jury->addCoach($extras[$index]);
            $jury->setEffectif($jury->getCoaches()->count());
            foreach ($groups as $group) {
                $group->getJury()?->removeGroupe($group);
                $jury->addGroupe($group);
                $this->entityManager->persist($group);
            }
            $this->entityManager->persist($jury);
        }
        $this->entityManager->flush();
    }

    public function getAllCoachInListe(Liste $liste): array
    {
        $coaches = [];
        $groupes = $this->groupeRepository->findAllByListe($liste);
        foreach($groupes as $grp){
            $coach = $grp->getCoach();
            if ($coach && !in_array($coach, $coaches, true)) {
                $coaches[] = $coach;
            }
        }
        
        return $coaches;
    }
}
