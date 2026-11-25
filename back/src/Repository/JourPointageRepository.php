<?php

namespace App\Repository;

use App\Entity\Jour;
use App\Entity\JourPointage;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<JourPointage> */
class JourPointageRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, JourPointage::class);
    }

    public function findOneFor(Jour $jour, User $user): ?JourPointage
    {
        return $this->findOneBy(['jour' => $jour, 'user' => $user]);
    }

    /** @return list<JourPointage> du plus ancien au plus récent */
    public function findForJour(Jour $jour): array
    {
        return $this->findBy(['jour' => $jour], ['pointeLe' => 'ASC']);
    }
}
