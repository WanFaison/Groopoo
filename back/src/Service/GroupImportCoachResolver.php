<?php

namespace App\Service;

use App\Entity\Ecole;
use App\Entity\Salle;
use App\Entity\User;
use App\Enums\Role;
use App\Repository\SalleRepository;
use App\Repository\UserRepository;

/**
 * Associe le coach (et la salle facultative) indiqués sur chaque ligne de groupe d'un import
 * aux comptes et salles de l'école. Tout est vérifié avant la moindre création :
 * un nom inconnu ou ambigu bloque l'import et la liste des problèmes est renvoyée.
 * Règle de l'application : un coach a une seule salle par liste, et une salle un seul coach.
 */
class GroupImportCoachResolver
{
    private const MAX_ERRORS = 15;
    private const ACCENTS = [
        'à' => 'a', 'á' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a', 'å' => 'a', 'æ' => 'ae', 'ç' => 'c',
        'è' => 'e', 'é' => 'e', 'ê' => 'e', 'ë' => 'e', 'ì' => 'i', 'í' => 'i', 'î' => 'i', 'ï' => 'i',
        'ñ' => 'n', 'ò' => 'o', 'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ö' => 'o', 'ø' => 'o', 'œ' => 'oe',
        'ù' => 'u', 'ú' => 'u', 'û' => 'u', 'ü' => 'u', 'ý' => 'y', 'ÿ' => 'y', 'ß' => 'ss',
    ];

    public function __construct(private UserRepository $userRepository, private SalleRepository $salleRepository) {}

    /**
     * @param list<array{groupName: string, coach?: mixed, salle?: mixed}> $groups
     * @return array<int, array{coach: User, room: Salle}> affectation par index de groupe (groupes sans coach absents)
     */
    public function resolve(Ecole $ecole, array $groups): array
    {
        $coachesByName = [];
        foreach ($this->userRepository->findAllByEcoleOrRole($ecole, Role::COACH->value) as $coach) {
            $coachesByName[self::nameKey($coach->getNom().' '.$coach->getPrenom())][] = $coach;
        }
        $rooms = $this->salleRepository->findAllForEcole($ecole);
        $roomsByName = [];
        foreach ($rooms as $room) {
            $roomsByName[self::nameKey((string) $room->getLibelle())][] = $room;
        }

        $errors = [];
        $coachOf = [];        // index du groupe => coach
        $order = [];          // coachs dans l'ordre d'apparition (id => coach)
        $chosenRoom = [];     // id coach => [salle, groupe où elle est indiquée]
        foreach ($groups as $index => $group) {
            $name = $this->cell($group['coach'] ?? null, $group['groupName'], 'coach', $errors);
            if ($name === '') {
                continue;
            }
            $matches = $coachesByName[self::nameKey($name)] ?? [];
            if (count($matches) !== 1) {
                $errors[] = sprintf('%s : coach « %s » %s.', $group['groupName'], $name,
                    $matches ? 'ambigu (plusieurs comptes portent ce nom)' : 'introuvable parmi les coachs de cette école');
                continue;
            }
            $coach = $matches[0];
            $coachOf[$index] = $coach;
            $order[$coach->getId()] ??= $coach;

            $roomName = $this->cell($group['salle'] ?? null, $group['groupName'], 'salle', $errors);
            if ($roomName === '') {
                continue;
            }
            $roomMatches = $roomsByName[self::nameKey($roomName)] ?? [];
            if (count($roomMatches) !== 1) {
                $errors[] = sprintf('%s : salle « %s » %s.', $group['groupName'], $roomName,
                    $roomMatches ? 'ambiguë (plusieurs salles portent ce nom)' : 'introuvable dans cette école');
                continue;
            }
            [$previous, $where] = $chosenRoom[$coach->getId()] ?? [null, null];
            if ($previous && $previous !== $roomMatches[0]) {
                $errors[] = sprintf('%s : %s a déjà la salle « %s » (%s). Un coach n’a qu’une salle par liste.',
                    $group['groupName'], $name, $previous->getLibelle(), $where);
                continue;
            }
            $chosenRoom[$coach->getId()] = [$roomMatches[0], $group['groupName']];
        }

        $roomOwner = [];
        foreach ($chosenRoom as $coachId => [$room]) {
            if (isset($roomOwner[$room->getId()])) {
                $errors[] = sprintf('Salle « %s » indiquée pour deux coachs : %s et %s.', $room->getLibelle(),
                    self::fullName($order[$roomOwner[$room->getId()]]), self::fullName($order[$coachId]));
                continue;
            }
            $roomOwner[$room->getId()] = $coachId;
        }

        // Salle libre automatique pour les coachs sans salle indiquée, dans l'ordre des salles de l'école.
        $free = array_values(array_filter($rooms, static fn (Salle $room) => !isset($roomOwner[$room->getId()])));
        $roomOf = array_map(static fn (array $choice) => $choice[0], $chosenRoom);
        $missing = array_values(array_filter($order, static fn (User $coach) => !isset($roomOf[$coach->getId()])));
        if (count($missing) > count($free)) {
            $errors[] = sprintf('Salles insuffisantes : %d coach(s) sans salle indiquée pour %d salle(s) libre(s) dans cette école. Ajoutez des salles ou indiquez-les dans le fichier.',
                count($missing), count($free));
        } else {
            foreach ($missing as $position => $coach) {
                $roomOf[$coach->getId()] = $free[$position];
            }
        }

        if ($errors) {
            $shown = array_slice($errors, 0, self::MAX_ERRORS);
            $more = count($errors) - count($shown);
            throw new \InvalidArgumentException("Import impossible, aucun groupe n’a été créé :\n- ".implode("\n- ", $shown)
                .($more > 0 ? "\n… et $more autre(s) problème(s)." : ''));
        }

        $assignments = [];
        foreach ($coachOf as $index => $coach) {
            $assignments[$index] = ['coach' => $coach, 'room' => $roomOf[$coach->getId()]];
        }
        return $assignments;
    }

    private function cell(mixed $value, string $groupName, string $label, array &$errors): string
    {
        if ($value === null) {
            return '';
        }
        if (!is_string($value) || mb_strlen($value) > 150) {
            $errors[] = sprintf('%s : %s illisible.', $groupName, $label);
            return '';
        }
        return trim($value);
    }

    /** « NDINGA Christ-Ferly » = « christ ferly ndinga » : sans accents, casse, ponctuation ni ordre des mots. */
    public static function nameKey(string $name): string
    {
        // Table explicite : iconv//TRANSLIT dépend de la locale et du système (résultats différents selon le serveur).
        $ascii = strtr(mb_strtolower($name, 'UTF-8'), self::ACCENTS);
        $clean = preg_replace('/[^a-z0-9]+/', ' ', $ascii);
        $words = preg_split('/\s+/', trim($clean), -1, PREG_SPLIT_NO_EMPTY);
        sort($words);
        return implode(' ', $words);
    }

    private static function fullName(User $coach): string
    {
        return trim($coach->getNom().' '.$coach->getPrenom());
    }
}
