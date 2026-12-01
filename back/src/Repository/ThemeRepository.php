<?php

namespace App\Repository;

use App\Entity\Theme;
use App\Service\PaginatorService;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\ORM\Tools\Pagination\Paginator;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Theme>
 */
class ThemeRepository extends ServiceEntityRepository
{
    private $entityManager;
    public function __construct(ManagerRegistry $registry, EntityManagerInterface $entityManager)
    {
        parent::__construct($registry, Theme::class);
        $this->entityManager = $entityManager;
    }

    public function addOrUpdate(Theme $entity): void
    {
        $this->entityManager->persist($entity);
        $this->entityManager->flush();
    }

    public function checkExistByLibelle(string $libelle): bool
    {
        $theme = $this->findByLibelle($libelle);
        if($theme){ return true; }
        return false;
    }

    public function findByLibelle(string $libelle): ?Theme
    {
        return $this->createQueryBuilder('t')
        ->where('t.libelle = :libelle') 
        ->andWhere('t.isArchived = :isArchived') 
        ->setParameter('libelle', $libelle)
        ->setParameter('isArchived', false)
        ->getQuery()
        ->getOneOrNullResult();
    }

    public function findAll(): array
    {
        $queryBuilder = $this->createQueryBuilder('t');
        return $queryBuilder->andWhere('t.isArchived = :isArchived')
                            ->setParameter('isArchived', false)
                            ->orderBy('t.id', 'ASC')
                            ->getQuery()
                            ->getResult();
    }

    /**
     * Restreint aux thématiques visibles : celles des organisations $ecoleIds, plus les communes si $communs.
     * $ecoleIds null : administrateur, aucune restriction.
     */
    public static function visibles(\Doctrine\ORM\QueryBuilder $qb, string $alias, ?array $ecoleIds, bool $communs): \Doctrine\ORM\QueryBuilder
    {
        if ($ecoleIds === null) return $qb;
        $cond = $alias.'.ecole IN (:perimetreEcoles)'.($communs ? ' OR '.$alias.'.ecole IS NULL' : '');
        return $qb->andWhere($cond)->setParameter('perimetreEcoles', $ecoleIds ?: [0]);
    }

    /** @return list<Theme> */
    public function findVisibles(?array $ecoleIds, bool $communs): array
    {
        $qb = $this->createQueryBuilder('t')->andWhere('t.isArchived = :a')->setParameter('a', false)->orderBy('t.id', 'ASC');
        return self::visibles($qb, 't', $ecoleIds, $communs)->getQuery()->getResult();
    }

    /** Nom déjà pris parmi les thématiques visibles (même organisation ou communes). */
    public function existeVisible(string $libelle, ?array $ecoleIds, bool $communs, ?int $sauf = null): bool
    {
        $qb = $this->createQueryBuilder('t')->select('COUNT(t.id)')->andWhere('t.libelle = :l')->andWhere('t.isArchived = :a')
            ->setParameter('l', $libelle)->setParameter('a', false);
        if ($sauf) $qb->andWhere('t.id != :sauf')->setParameter('sauf', $sauf);
        return (int) self::visibles($qb, 't', $ecoleIds, $communs)->getQuery()->getSingleScalarResult() > 0;
    }

    public function findAllPaginatedUnarchived(int $page, int $limit, string $keyword, ?array $ecoleIds = null, bool $communs = true): Paginator
    {
        $queryBuilder = self::visibles($this->createQueryBuilder('n'), 'n', $ecoleIds, $communs);
        if (!empty($keyword)) {
            $queryBuilder->andWhere('n.libelle LIKE :keyword')
                ->setParameter('keyword', '%' . $keyword . '%');
        }

        $query = $queryBuilder->andWhere('n.isArchived = :isArchived')
                            ->setParameter('isArchived', false)
                            ->orderBy('n.id', 'ASC')
                            ->getQuery();
        return PaginatorService::pageInator($query, $page, $limit);
    }

    

//    /**
//     * @return Theme[] Returns an array of Theme objects
//     */
//    public function findByExampleField($value): array
//    {
//        return $this->createQueryBuilder('t')
//            ->andWhere('t.exampleField = :val')
//            ->setParameter('val', $value)
//            ->orderBy('t.id', 'ASC')
//            ->setMaxResults(10)
//            ->getQuery()
//            ->getResult()
//        ;
//    }

//    public function findOneBySomeField($value): ?Theme
//    {
//        return $this->createQueryBuilder('t')
//            ->andWhere('t.exampleField = :val')
//            ->setParameter('val', $value)
//            ->getQuery()
//            ->getOneOrNullResult()
//        ;
//    }
}
