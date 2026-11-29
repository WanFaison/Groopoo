<?php

namespace App\Repository;

use App\Entity\DemandeDevis;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<DemandeDevis> */
class DemandeDevisRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, DemandeDevis::class);
    }

    /** Demandes envoyées depuis cette adresse IP depuis $depuis (limite anti-abus). */
    public function nombreDepuis(?string $ip, \DateTimeImmutable $depuis): int
    {
        if ($ip === null) {
            return 0;
        }
        return (int) $this->createQueryBuilder('d')->select('COUNT(d.id)')
            ->where('d.ip = :ip')->andWhere('d.creeLe >= :depuis')
            ->setParameter('ip', $ip)->setParameter('depuis', $depuis)
            ->getQuery()->getSingleScalarResult();
    }

    /** @return list<DemandeDevis> les plus récentes d'abord */
    public function recentes(int $limite = 100): array
    {
        try {
            return $this->findBy([], ['creeLe' => 'DESC'], $limite);
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
            // SQL de mise à jour pas encore passé : aucune demande plutôt qu'une panne.
            return [];
        }
    }
}
