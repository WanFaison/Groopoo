<?php

namespace App\Service;

use App\Entity\{AbstractEntity, Annee, Classe, Ecole, Etage, Filiere, Groupe, Liste, Salle, Theme, User};
use Doctrine\ORM\EntityManagerInterface;

/**
 * Paramètres (§4.15) : ce qui dépend d'un élément, suppression définitive d'un élément inutilisé,
 * archivage réversible (qui ne touche pas aux projets).
 */
final class ParametreService
{
    public const TYPES = [
        'ecole' => Ecole::class, 'etage' => Etage::class, 'salle' => Salle::class,
        'annee' => Annee::class, 'theme' => Theme::class,
    ];

    /** @param ?\Closure(string, array): int $compter remplace la requête de comptage (tests) */
    public function __construct(private EntityManagerInterface $em, private ?\Closure $compter = null) {}

    public function trouver(string $type, int $id): AbstractEntity
    {
        $classe = self::TYPES[$type] ?? throw new \InvalidArgumentException('Type de paramètre inconnu.');
        return $this->em->getRepository($classe)->find($id) ?? throw new \InvalidArgumentException('Élément introuvable.');
    }

    /**
     * Ce qui empêche la suppression, sous forme de libellés (« 3 projets », « 2 étages ou salles rattachés »…).
     *
     * @return list<string>
     */
    public function dependances(AbstractEntity $e): array
    {
        $n = $this->compter ?? fn (string $dql, array $p = []) => (int) $this->em->createQuery($dql)->setParameters($p)->getSingleScalarResult();
        $p = ['e' => $e];
        $c = match (true) {
            $e instanceof Ecole => [
                'projet' => $n('SELECT COUNT(l.id) FROM '.Liste::class.' l WHERE l.ecole = :e', $p),
                'lieu' => $n('SELECT COUNT(x.id) FROM '.Etage::class.' x WHERE x.ecole = :e', $p)
                    + $n('SELECT COUNT(s.id) FROM '.Salle::class.' s LEFT JOIN s.etage et WHERE s.ecole = :e OR et.ecole = :e', $p),
                'compte' => $n('SELECT COUNT(DISTINCT u.id) FROM '.User::class.' u JOIN u.ecoles ec WHERE ec = :e', $p),
                'donnee' => $n('SELECT COUNT(k.id) FROM '.Classe::class.' k WHERE k.ecole = :e', $p)
                    + $n('SELECT COUNT(f.id) FROM '.Filiere::class.' f WHERE f.ecole = :e', $p),
            ],
            $e instanceof Etage => [
                'salle' => $n('SELECT COUNT(s.id) FROM '.Salle::class.' s WHERE s.etage = :e', $p),
                'projet' => $n('SELECT COUNT(DISTINCT g.liste) FROM '.Groupe::class.' g JOIN g.salle s WHERE s.etage = :e', $p),
            ],
            $e instanceof Salle => [
                'projet' => $n('SELECT COUNT(DISTINCT g.liste) FROM '.Groupe::class.' g WHERE g.salle = :e', $p),
                'groupe' => $n('SELECT COUNT(g.id) FROM '.Groupe::class.' g WHERE g.salle = :e', $p),
            ],
            $e instanceof Annee => [
                'projet' => $n('SELECT COUNT(l.id) FROM '.Liste::class.' l WHERE l.annee = :e', $p),
            ],
            $e instanceof Theme => [
                'projet' => $n('SELECT COUNT(DISTINCT g.liste) FROM '.Groupe::class.' g WHERE g.theme = :e', $p),
                'groupe' => $n('SELECT COUNT(g.id) FROM '.Groupe::class.' g WHERE g.theme = :e', $p),
            ],
            default => [],
        };
        $libelles = [
            'projet' => ['projet', 'projets'],
            'lieu' => ['étage ou salle rattaché', 'étages ou salles rattachés'],
            'salle' => ['salle rattachée', 'salles rattachées'],
            'groupe' => ['groupe', 'groupes'],
            'compte' => ['compte (coach ou responsable)', 'comptes (coachs ou responsables)'],
            'donnee' => ['classe ou filière importée', 'classes ou filières importées'],
        ];
        $out = [];
        foreach ($c as $cle => $nb) {
            if ($nb > 0) {
                $out[] = $nb.' '.$libelles[$cle][$nb > 1 ? 1 : 0];
            }
        }
        return $out;
    }

    /** Suppression définitive, refusée si quelque chose dépend de l'élément. */
    public function supprimer(AbstractEntity $e): void
    {
        $deps = $this->dependances($e);
        if ($deps) {
            throw new \InvalidArgumentException('Suppression impossible : cet élément est utilisé ('.implode(' · ', $deps).'). Archivez-le plutôt.');
        }
        $this->em->remove($e);
        $this->em->flush();
    }

    /** Archive ou désarchive l'élément seul : ses projets, étages et salles ne changent pas. */
    public function archiver(AbstractEntity $e, bool $archive): void
    {
        $e->setArchived($archive);
        $this->em->flush();
    }
}
