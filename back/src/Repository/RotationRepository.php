<?php

namespace App\Repository;

use App\Entity\Jour;
use App\Entity\Liste;
use App\Entity\Rotation;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Rotation> */
class RotationRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Rotation::class);
    }

    public function findOneFor(User $coach, Jour $jour): ?Rotation
    {
        return $this->findOneBy(['coach' => $coach, 'jour' => $jour]);
    }

    /** @return list<Rotation> */
    public function findForListe(Liste $liste, ?User $coach = null): array
    {
        $qb = $this->createQueryBuilder('r')->andWhere('r.liste = :liste')->setParameter('liste', $liste)
            ->orderBy('r.enregistreLe', 'DESC');
        if ($coach) $qb->andWhere('r.coach = :coach')->setParameter('coach', $coach);
        return $qb->getQuery()->getResult();
    }
}
