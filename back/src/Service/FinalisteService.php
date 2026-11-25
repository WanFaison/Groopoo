<?php

namespace App\Service;

use App\Entity\Groupe;
use App\Entity\Liste;
use App\Repository\GroupeRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Classement des groupes d'une liste et choix des finalistes.
 *
 * Rubriques :
 * - global : les N meilleurs groupes de la liste ;
 * - coach / theme / jury : les N meilleurs groupes de chaque coach, thématique ou jury du 1er tour ;
 * - final : les groupes retenus comme finalistes (choix manuel).
 * Ordre : note décroissante, puis ordre de création à note égale.
 */
class FinalisteService
{
    public const RUBRIQUES = ['global', 'coach', 'theme', 'jury', 'final'];
    public const MAX_N = 200;

    public function __construct(private GroupeRepository $groupes, private ?EntityManagerInterface $em = null) {}

    /**
     * @return list<array{groupe: Groupe, rubrique: ?string}>
     */
    public function classement(Liste $liste, string $rubrique, int $n): array
    {
        if (!in_array($rubrique, self::RUBRIQUES, true)) {
            throw new \InvalidArgumentException('Rubrique de classement inconnue.');
        }
        if ($rubrique !== 'final' && ($n < 1 || $n > self::MAX_N)) {
            throw new \InvalidArgumentException('Le nombre de groupes doit être compris entre 1 et '.self::MAX_N.'.');
        }
        $all = $this->groupes->findAllByListe($liste);
        usort($all, static fn (Groupe $a, Groupe $b) => [($b->getNote() ?? 0.0), $a->getId()] <=> [($a->getNote() ?? 0.0), $b->getId()]);

        if ($rubrique === 'final') {
            return array_map(static fn (Groupe $g) => ['groupe' => $g, 'rubrique' => null],
                array_values(array_filter($all, static fn (Groupe $g) => (bool) $g->isFinal())));
        }
        if ($rubrique === 'global') {
            return array_map(static fn (Groupe $g) => ['groupe' => $g, 'rubrique' => null], array_slice($all, 0, $n));
        }

        $buckets = [];
        foreach ($all as $groupe) {
            $label = self::rubriqueOf($groupe, $rubrique);
            $buckets[$label ?? ''][] = $groupe;
        }
        // Rubriques par ordre alphabétique ; « Non affecté » en dernier.
        uksort($buckets, static fn ($a, $b) => ($a === '') <=> ($b === '') ?: strnatcasecmp((string) $a, (string) $b));
        $result = [];
        foreach ($buckets as $label => $groupes) {
            foreach (array_slice($groupes, 0, $n) as $groupe) {
                $result[] = ['groupe' => $groupe, 'rubrique' => $label === '' ? self::unassigned($rubrique) : (string) $label];
            }
        }
        return $result;
    }

    /**
     * Les groupes indiqués deviennent finalistes ; les autres groupes de la liste ne le sont plus.
     *
     * @param list<int> $ids
     * @return int nombre de finalistes
     */
    public function definirFinalistes(Liste $liste, array $ids): int
    {
        if (!$this->em) {
            throw new \LogicException('Enregistrement des finalistes indisponible.');
        }
        if ($liste->isArchived() || $liste->isComplete()) {
            throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Cette liste est verrouillée ou archivée.');
        }
        $wanted = [];
        foreach ($ids as $id) {
            $id = filter_var($id, FILTER_VALIDATE_INT);
            if (!$id) throw new \InvalidArgumentException('Groupe invalide.');
            $wanted[$id] = true;
        }
        $groupes = $this->groupes->findAllByListe($liste);
        $known = [];
        foreach ($groupes as $groupe) {
            $known[$groupe->getId()] = true;
        }
        if (array_diff_key($wanted, $known)) {
            throw new \InvalidArgumentException('Un groupe sélectionné n’appartient pas à cette liste.');
        }
        foreach ($groupes as $groupe) {
            $groupe->setFinal(isset($wanted[$groupe->getId()]));
            $this->em->persist($groupe);
        }
        $this->em->flush();
        return count($wanted);
    }

    private static function rubriqueOf(Groupe $groupe, string $rubrique): ?string
    {
        return match ($rubrique) {
            'coach' => $groupe->getCoach() ? trim($groupe->getCoach()->getNom().' '.$groupe->getCoach()->getPrenom()) : null,
            'theme' => $groupe->getTheme()?->getLibelle(),
            // Jury du 1er tour : le jury final n'évalue pas les groupes par répartition.
            'jury' => $groupe->getJury() && !$groupe->getJury()->isFinal() ? $groupe->getJury()->getLibelle() : null,
            default => null,
        };
    }

    private static function unassigned(string $rubrique): string
    {
        return ['coach' => 'Sans coach', 'theme' => 'Sans thématique', 'jury' => 'Sans jury'][$rubrique] ?? 'Non affecté';
    }

    /** Ligne de réponse API commune au classement et à l'export. */
    public static function row(array $item): array
    {
        /** @var Groupe $g */
        $g = $item['groupe'];
        return [
            'id' => $g->getId(),
            'libelle' => $g->getLibelle(),
            'note' => $g->getNote(),
            'coach' => $g->getCoach() ? trim($g->getCoach()->getNom().' '.$g->getCoach()->getPrenom()) : null,
            'theme' => $g->getTheme()?->getLibelle(),
            'jury' => $g->getJury() && !$g->getJury()->isFinal() ? $g->getJury()->getLibelle() : null,
            'rubrique' => $item['rubrique'],
            'final' => (bool) $g->isFinal(),
        ];
    }
}
