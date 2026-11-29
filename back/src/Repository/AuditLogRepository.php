<?php

namespace App\Repository;

use App\Entity\AuditLog;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\ORM\Tools\Pagination\Paginator;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<AuditLog> */
class AuditLogRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, AuditLog::class);
    }

    /**
     * @param array{user?: string, errors?: bool, q?: string, from?: ?\DateTimeInterface, to?: ?\DateTimeInterface} $filters
     */
    public function search(int $page, int $limit, array $filters): Paginator
    {
        $qb = $this->createQueryBuilder('l')->orderBy('l.createdAt', 'DESC')->addOrderBy('l.id', 'DESC');
        if (!empty($filters['user'])) {
            $qb->andWhere('LOWER(l.username) LIKE :user')->setParameter('user', '%'.mb_strtolower($filters['user']).'%');
        }
        if (!empty($filters['errors'])) {
            $qb->andWhere('l.status >= 400');
        }
        if (($filters['statut'] ?? '') === 'ok') {
            $qb->andWhere('l.status < 400');
        }
        if (!empty($filters['since'])) {
            $qb->andWhere('l.createdAt >= :since')->setParameter('since', $filters['since']);
        }
        if (!empty($filters['q'])) {
            // Recherche : utilisateur ou nom du projet.
            $q = '%'.mb_strtolower($filters['q']).'%';
            $qb->andWhere('LOWER(l.username) LIKE :q OR l.listeId IN (SELECT lq.id FROM '.\App\Entity\Liste::class.' lq WHERE LOWER(lq.libelle) LIKE :q)')
                ->setParameter('q', $q);
        }
        if (!empty($filters['routes'])) {
            $qb->andWhere('l.route IN (:routes)')->setParameter('routes', $filters['routes']);
        }
        if (!empty($filters['from'])) {
            $qb->andWhere('l.createdAt >= :from')->setParameter('from', $filters['from']);
        }
        if (!empty($filters['to'])) {
            $qb->andWhere('l.createdAt < :to')->setParameter('to', $filters['to']);
        }
        $query = $qb->getQuery()->setFirstResult($page * $limit)->setMaxResults($limit);
        return new Paginator($query, false);
    }

    /** Compteurs depuis une date (statistiques du tableau de bord). */
    public function stats(\DateTimeInterface $since): array
    {
        $row = $this->getEntityManager()->getConnection()->fetchAssociative(
            "SELECT COUNT(*) AS total,
                    SUM(CASE WHEN status >= 400 THEN 1 ELSE 0 END) AS erreurs,
                    SUM(CASE WHEN status >= 500 THEN 1 ELSE 0 END) AS erreurs_serveur,
                    SUM(CASE WHEN route = 'api_login' AND status < 400 THEN 1 ELSE 0 END) AS connexions,
                    SUM(CASE WHEN route = 'api_login' AND status >= 400 THEN 1 ELSE 0 END) AS connexions_echouees,
                    COUNT(DISTINCT user_id) AS utilisateurs,
                    ROUND(AVG(duration_ms)) AS duree_moyenne
             FROM audit_log WHERE created_at >= :since",
            ['since' => $since->format('Y-m-d H:i:s')]
        ) ?: [];
        $top = $this->getEntityManager()->getConnection()->fetchAllAssociative(
            "SELECT route, COUNT(*) AS n FROM audit_log WHERE created_at >= :since AND route IS NOT NULL AND route <> 'api_login'
             GROUP BY route ORDER BY n DESC LIMIT 5",
            ['since' => $since->format('Y-m-d H:i:s')]
        );
        try {
            $row['projets'] = $this->getEntityManager()->getConnection()->fetchOne(
                'SELECT COUNT(DISTINCT liste_id) FROM audit_log WHERE created_at >= :since AND liste_id IS NOT NULL',
                ['since' => $since->format('Y-m-d H:i:s')]
            );
        } catch (\Doctrine\DBAL\Exception\InvalidFieldNameException) {
            $row['projets'] = 0; // colonne liste_id pas encore créée
        }
        return ['compteurs' => array_map(static fn ($v) => (int) $v, $row), 'top' => $top];
    }
}
