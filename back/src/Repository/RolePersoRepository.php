<?php

namespace App\Repository;

use App\Entity\RolePerso;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<RolePerso> */
class RolePersoRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, RolePerso::class);
    }

    public function findOneByCode(string $code): ?RolePerso
    {
        return $this->findOneBy(['code' => $code]);
    }

    /** @return list<RolePerso> */
    public function tous(): array
    {
        try {
            return $this->findBy([], ['libelle' => 'ASC']);
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
            // SQL de mise à jour pas encore passé : aucun rôle personnalisé plutôt qu'une panne.
            return [];
        }
    }
}
