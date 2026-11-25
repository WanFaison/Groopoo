<?php

namespace App\Service;

use App\Entity\Etudiant;

/** Reassigns students without changing group sizes or the requested academic composition. */
final class SexeGroupBalancer
{
    public static function normalize(string $value): string
    {
        return match (strtolower(strtr(trim($value), ['é' => 'e', 'É' => 'e']))) {
            'f', 'feminin', 'feminine', 'female', 'femme' => 'F',
            'm', 'masculin', 'masculine', 'male', 'homme' => 'M',
            default => throw new \InvalidArgumentException('Sexe non reconnu : utilisez Féminin ou Masculin.'),
        };
    }

    public static function quotas($rows, int $size): ?array
    {
        if (!is_array($rows)) throw new \InvalidArgumentException('Critères de sexe invalides.');
        if (!$rows) return null;
        $quotas = [];
        foreach ($rows as $row) {
            if (!is_array($row) || !is_string($row['choix'] ?? null)) throw new \InvalidArgumentException('Critère de sexe invalide.');
            $sex = self::normalize($row['choix']);
            $count = $row['taille'] ?? null;
            if (isset($quotas[$sex]) || (!is_int($count) && !is_string($count)) || filter_var($count, FILTER_VALIDATE_INT) === false || (int) $count < 0 || (int) $count > $size) {
                throw new \InvalidArgumentException('Effectif par sexe invalide ou sexe sélectionné plusieurs fois.');
            }
            $quotas[$sex] = (int) $count;
        }
        if (count($quotas) === 2 && array_sum($quotas) !== $size) {
            throw new \InvalidArgumentException('Les effectifs féminins et masculins doivent totaliser la taille du groupe.');
        }
        $quotas['F'] ??= $size - $quotas['M'];
        $quotas['M'] ??= $size - $quotas['F'];
        return $quotas;
    }

    public function balance(array $groups, array $criteria, int $size): void
    {
        if (!empty($criteria['sexeEquilibre'])) {
            $this->balanceEven($groups, $criteria);
            return;
        }
        $quotas = self::quotas($criteria['sexe'] ?? [], $size);
        if ($quotas === null) return;
        // Un groupe complet a des quotas exacts ; un groupe incomplet peut compter moins de membres de chaque sexe.
        $bounds = static function (int $members) use ($quotas): array {
            $lower = max(0, $members - $quotas['M']);
            $upper = min($members, $quotas['F']);
            if ($upper < $lower) throw new \InvalidArgumentException('Effectifs par sexe incompatibles avec la taille du groupe.');
            return [$lower, $upper];
        };
        $groupBounds = [];
        foreach ($groups as $index => $group) $groupBounds[$index] = $bounds(count($group->getEtudiant()));
        if (!$this->solve($groups, self::dimensions($criteria), $groupBounds)) {
            throw new \InvalidArgumentException('Impossible de respecter les effectifs par sexe avec cette composition des groupes. Ajustez les effectifs ou les critères.');
        }
    }

    /**
     * « Équilibrer » : chaque groupe reçoit une part de filles aussi proche que possible de la proportion
     * générale (⌊part⌋ ou ⌈part⌉). Les tailles et la composition par classe / filière / niveau ne changent pas.
     * Si ces contraintes empêchent l'équilibre parfait, l'écart autorisé s'élargit d'un membre à la fois :
     * ne refuse jamais (l'écart maximal correspond à la répartition de départ, toujours possible).
     */
    public function balanceEven(array $groups, array $criteria): void
    {
        $total = 0;
        $females = 0;
        foreach ($groups as $group) {
            foreach ($group->getEtudiant() as $student) {
                $total++;
                if (self::normalize($student->getSexe() ?? '') === 'F') $females++;
            }
        }
        if ($total === 0) return;
        $dimensions = self::dimensions($criteria);
        $largest = max(array_map(static fn ($g) => count($g->getEtudiant()), $groups));
        for ($slack = 0; $slack <= $largest; $slack++) {
            $groupBounds = [];
            foreach ($groups as $index => $group) {
                $members = count($group->getEtudiant());
                $share = $members * $females / $total;
                $groupBounds[$index] = [max(0, (int) floor($share) - $slack), min($members, (int) ceil($share) + $slack)];
            }
            if ($this->solve($groups, $dimensions, $groupBounds)) return;
        }
    }

    /** @return list<string> dimensions dont la composition par groupe doit être conservée */
    private static function dimensions(array $criteria): array
    {
        $dimensions = [];
        foreach (['classe', 'filiere', 'niveau'] as $dimension) {
            if (!empty($criteria[$dimension])) $dimensions[] = $dimension;
        }
        foreach ($criteria['filiere'] ?? [] as $criterion) {
            if (!empty($criterion['niveau']) && !in_array('niveau', $dimensions, true)) $dimensions[] = 'niveau';
        }
        return $dimensions;
    }

    /**
     * Réaffecte les membres pour que chaque groupe compte entre [min, max] filles ($groupBounds[index]),
     * sans changer la taille des groupes ni leur composition selon $dimensions.
     * Renvoie false (et ne déplace personne) si c'est impossible.
     */
    private function solve(array $groups, array $dimensions, array $groupBounds): bool
    {
        $buckets = [];
        $slots = [];
        $seen = [];
        foreach ($groups as $index => $group) {
            $slots[$index] = [];
            foreach ($group->getEtudiant() as $student) {
                if (isset($seen[spl_object_id($student)])) throw new \InvalidArgumentException('Étudiant affecté plusieurs fois.');
                $seen[spl_object_id($student)] = true;
                $key = $this->key($student, $dimensions);
                $sex = self::normalize($student->getSexe() ?? '');
                $buckets[$key] ??= ['F' => [], 'M' => []];
                $buckets[$key][$sex][] = $student;
                $slots[$index][$key] = ($slots[$index][$key] ?? 0) + 1;
            }
        }
        // Circulation réalisable avec bornes inférieures / supérieures.
        $edges = [];
        $adjacent = [];
        $demands = [];
        $add = static function (string $from, string $to, int $capacity) use (&$edges, &$adjacent): int {
            $id = count($edges);
            $edges[] = ['to' => $to, 'capacity' => $capacity];
            $edges[] = ['to' => $from, 'capacity' => 0];
            $adjacent[$from][] = $id;
            $adjacent[$to][] = $id + 1;
            return $id;
        };
        $bound = static function (string $from, string $to, int $lower, int $upper) use (&$demands, $add): int {
            $demands[$from] = ($demands[$from] ?? 0) - $lower;
            $demands[$to] = ($demands[$to] ?? 0) + $lower;
            return $add($from, $to, $upper - $lower);
        };
        foreach ($buckets as $key => $pool) {
            $female = count($pool['F']);
            $bound('source', 'bucket:'.$key, $female, $female);
        }
        $assignments = [];
        foreach ($groups as $index => $group) {
            [$lower, $upper] = $groupBounds[$index];
            if ($upper < $lower) return false;
            $bound('group:'.$index, 'sink', $lower, $upper);
            foreach ($slots[$index] as $key => $capacity) {
                $assignments[$index][$key] = [$bound('bucket:'.$key, 'group:'.$index, 0, $capacity), $capacity];
            }
        }
        $add('sink', 'source', count($seen));
        $required = 0;
        foreach ($demands as $node => $demand) {
            if ($demand > 0) { $add('super-source', $node, $demand); $required += $demand; }
            elseif ($demand < 0) $add($node, 'super-sink', -$demand);
        }
        $flow = 0;
        while ($flow < $required) {
            $parents = ['super-source' => -1];
            $queue = ['super-source'];
            for ($head = 0; $head < count($queue) && !isset($parents['super-sink']); $head++) {
                foreach ($adjacent[$queue[$head]] ?? [] as $edge) {
                    $to = $edges[$edge]['to'];
                    if ($edges[$edge]['capacity'] > 0 && !isset($parents[$to])) {
                        $parents[$to] = $edge;
                        $queue[] = $to;
                    }
                }
            }
            if (!isset($parents['super-sink'])) return false;
            $amount = $required - $flow;
            for ($node = 'super-sink'; $node !== 'super-source'; $node = $edges[$parents[$node] ^ 1]['to']) {
                $amount = min($amount, $edges[$parents[$node]]['capacity']);
            }
            for ($node = 'super-sink'; $node !== 'super-source'; $node = $edges[$parents[$node] ^ 1]['to']) {
                $edge = $parents[$node];
                $edges[$edge]['capacity'] -= $amount;
                $edges[$edge ^ 1]['capacity'] += $amount;
            }
            $flow += $amount;
        }
        // Personne n'est déplacé tant que toute la répartition n'est pas prouvée possible.
        foreach ($groups as $group) foreach ($group->getEtudiant()->toArray() as $student) $group->removeEtudiant($student);
        foreach ($groups as $index => $group) {
            foreach ($assignments[$index] ?? [] as $key => [$edge, $capacity]) {
                $female = $capacity - $edges[$edge]['capacity'];
                for ($i = 0; $i < $female; $i++) $group->addEtudiant(array_pop($buckets[$key]['F']));
                for ($i = $female; $i < $capacity; $i++) $group->addEtudiant(array_pop($buckets[$key]['M']));
            }
        }
        return true;
    }

    private function key(Etudiant $student, array $dimensions): string
    {
        $key = [];
        foreach ($dimensions as $dimension) {
            $value = match ($dimension) {
                'classe' => $student->getClasse(),
                'filiere' => $student->getClasse()?->getFiliere(),
                'niveau' => $student->getClasse()?->getNiveau(),
            };
            $key[] = $value ? spl_object_id($value) : 0;
        }
        return implode('-', $key) ?: 'all';
    }
}
