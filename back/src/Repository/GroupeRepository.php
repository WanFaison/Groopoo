<?php

namespace App\Repository;

use App\Entity\Coach;
use App\Entity\Groupe;
use App\Entity\Liste;
use App\Entity\Salle;
use App\Entity\Theme;
use App\Entity\User;
use App\Service\PaginatorService;
use Doctrine\ORM\Tools\Pagination\Paginator;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Groupe>
 */
class GroupeRepository extends ServiceEntityRepository
{
    private $entityManager;
    public function __construct(ManagerRegistry $registry, EntityManagerInterface $entityManager)
    {
        parent::__construct($registry, Groupe::class);
        $this->entityManager = $entityManager;
    }

    public function addOrUpdate(Groupe $entity): void
    {
        $this->entityManager->persist($entity);
        $this->entityManager->flush();
    }

    public function deleteById(int $id): bool
    {
        $grp = $this->find($id);

        if (!$grp) {
            return false;
        }
        $this->entityManager->remove($grp);
        $this->entityManager->flush(); 

        return true;
    }

    /**
     * Groupes actifs d'une liste, filtrés par nom (contient), salle et/ou coach.
     */
    public function findForListePaginated(int $page, int $limit, Liste $liste, string $keyword = '', int $salleId = 0, int $coachId = 0, int $groupeId = 0): Paginator
    {
        $qb = $this->createQueryBuilder('r')
            ->andWhere('r.liste = :liste')->setParameter('liste', $liste)
            ->andWhere('r.isArchived = false');
        if (trim($keyword) !== '') {
            $kw = mb_strtolower(trim($keyword));
            // « Groupe 1 » trouve aussi « Groupe 12 » : le nom qui se termine exactement par la recherche passe en premier.
            $qb->andWhere('LOWER(r.libelle) LIKE :keyword')->setParameter('keyword', '%'.$kw.'%')
               ->addSelect('(CASE WHEN LOWER(r.libelle) LIKE :exact THEN 0 ELSE 1 END) AS HIDDEN exactFirst')
               ->setParameter('exact', '%'.$kw)
               ->addOrderBy('exactFirst', 'ASC');
        }
        if ($salleId > 0) {
            $qb->andWhere('IDENTITY(r.salle) = :salle')->setParameter('salle', $salleId);
        }
        if ($coachId > 0) {
            $qb->andWhere('IDENTITY(r.coach) = :coach')->setParameter('coach', $coachId);
        }
        if ($groupeId > 0) {
            $qb->andWhere('r.id = :groupe')->setParameter('groupe', $groupeId);
        }
        return PaginatorService::pageInator($qb->addOrderBy('r.id', 'ASC')->getQuery(), $page, $limit);
    }

    public function findAllByListeGroupeSallePaginated(int $page, int $limit, ?Liste $liste=null, ?Groupe $groupe=null, ?Salle $salle=null): Paginator
    {
        $queryBuilder = $this->createQueryBuilder('r');
        if ($liste) {
            $queryBuilder->andWhere('r.liste = :liste')
                         ->setParameter('liste', $liste);
        }
        if ($groupe) {
            $queryBuilder->andWhere('r.id = :id')
                         ->setParameter('id', $groupe->getId());
        }
        if ($salle) {
            $queryBuilder->andWhere('r.salle = :salle')
                         ->setParameter('salle', $salle);
        }
        $query = $queryBuilder->andWhere('r.isArchived = :isArchived')
                            ->setParameter('isArchived', false)
                            ->orderBy('r.id', 'ASC')
                            ->getQuery();

        return PaginatorService::pageInator($query, $page, $limit);
    }

    public function findAllByListeGroupeSalleUnArchived(?Liste $liste=null, ?Salle $salle=null, ?Groupe $groupe=null): array
    {
        $queryBuilder = $this->createQueryBuilder('r');
        if ($liste) {
            $queryBuilder->andWhere('r.liste = :liste')
                         ->setParameter('liste', $liste);
        }
        if ($groupe) {
            $queryBuilder->andWhere('r.id = :id')
                         ->setParameter('id', $groupe->getId());
        }
        if ($salle) {
            $queryBuilder->andWhere('r.salle = :salle')
                         ->setParameter('salle', $salle);
        }
        $query = $queryBuilder->andWhere('r.isArchived = :isArchived')
                            ->setParameter('isArchived', false)
                            ->orderBy('r.id', 'ASC')
                            ->getQuery()
                            ->getResult();

        return $query;
    }

    /**
     * Groupes d'une liste sans leurs membres (étape Groupes rangée par coach) : une seule requête.
     * $keyword cherche dans le groupe, le coach, la salle, la thématique et les membres (nom, prénom, matricule).
     *
     * @return list<array{id:int, libelle:?string, note:?float, coachId:?int, coachNom:?string, coachPrenom:?string, salleId:?int, salle:?string, themeId:?int, theme:?string}>
     */
    public function findLegersParListe(Liste $liste, string $keyword = ''): array
    {
        $qb = $this->createQueryBuilder('g')
            ->select('g.id', 'g.libelle', 'g.note', 'c.id AS coachId', 'c.nom AS coachNom', 'c.prenom AS coachPrenom',
                's.id AS salleId', 's.libelle AS salle', 't.id AS themeId', 't.libelle AS theme')
            ->leftJoin('g.coach', 'c')
            ->leftJoin('g.salle', 's')
            ->leftJoin('g.theme', 't')
            ->andWhere('g.liste = :liste')->setParameter('liste', $liste)
            ->andWhere('g.isArchived = false')
            ->orderBy('g.id', 'ASC');
        $keyword = trim($keyword);
        if ($keyword !== '') {
            $membre = $this->getEntityManager()->createQueryBuilder()
                ->select('1')->from(\App\Entity\Etudiant::class, 'e')
                ->andWhere('e.groupe = g')->andWhere('e.isArchived = false')
                ->andWhere('e.nom LIKE :kw OR e.prenom LIKE :kw OR e.matricule LIKE :kw OR CONCAT(e.nom, \' \', e.prenom) LIKE :kw OR CONCAT(e.prenom, \' \', e.nom) LIKE :kw');
            $qb->andWhere($qb->expr()->orX(
                'g.libelle LIKE :kw', 's.libelle LIKE :kw', 't.libelle LIKE :kw',
                'c.nom LIKE :kw', 'c.prenom LIKE :kw', "CONCAT(c.nom, ' ', c.prenom) LIKE :kw", "CONCAT(c.prenom, ' ', c.nom) LIKE :kw",
                $qb->expr()->exists($membre->getDQL()),
            ))->setParameter('kw', '%'.addcslashes($keyword, '%_').'%');
        }
        return $qb->getQuery()->getArrayResult();
    }

    /**
     * Nombre de membres par groupe et par niveau (une seule requête).
     * @param list<int> $groupes
     * @return list<array{groupe:int, niveau:?string, n:int}>
     */
    public function compterMembresParNiveau(array $groupes): array
    {
        if (!$groupes) return [];
        return $this->getEntityManager()->createQueryBuilder()
            ->select('IDENTITY(e.groupe) AS groupe', 'niv.libelle AS niveau', 'COUNT(e.id) AS n')
            ->from(\App\Entity\Etudiant::class, 'e')
            ->leftJoin('e.classe', 'cl')
            ->leftJoin('cl.niveau', 'niv')
            ->andWhere('e.groupe IN (:groupes)')->setParameter('groupes', $groupes)
            ->andWhere('e.isArchived = false')
            ->groupBy('e.groupe', 'niv.libelle')
            ->getQuery()->getArrayResult();
    }

    public function findAllByListe(?Liste $liste=null):array
    {
        $queryBuilder = $this->createQueryBuilder('r');
        if ($liste) {
            $queryBuilder->andWhere('r.liste = :liste')
                         ->setParameter('liste', $liste);
        }
        $query = $queryBuilder->andWhere('r.isArchived = :isArchived')
                            ->setParameter('isArchived', false)
                            ->orderBy('r.id', 'ASC')
                            ->getQuery()
                            ->getResult();

        return $query;
    }

    public function findAllFinalByListe(?Liste $liste=null):array
    {
        $queryBuilder = $this->createQueryBuilder('r');
        if ($liste) {
            $queryBuilder->andWhere('r.liste = :liste')
                         ->setParameter('liste', $liste);
        }
        $query = $queryBuilder->andWhere('r.isArchived = :isArchived')
                            ->setParameter('isArchived', false)
                            ->andWhere('r.isFinal = :isFinal')
                            ->setParameter('isFinal', true)
                            ->orderBy('r.id', 'ASC')
                            ->getQuery()
                            ->getResult();

        return $query;
    }

    public function findGroupesWithoutEtudiants(): array
    {
        return array_filter($this->findAll(), function ($groupe) {
            return $groupe->getEtudiant()->isEmpty();
        });
    }

    public function findAllByListeTheme(?Liste $liste=null, ?Theme $theme=null): array
    {
        $queryBuilder = $this->createQueryBuilder('r');
        if ($liste) {
            $queryBuilder->andWhere('r.liste = :liste')
                         ->setParameter('liste', $liste);
        }
        if ($theme) {
            $queryBuilder->andWhere('r.theme = :theme')
                         ->setParameter('theme', $theme);
        }
        $query = $queryBuilder->andWhere('r.isArchived = :isArchived')
                            ->setParameter('isArchived', false)
                            ->orderBy('r.id', 'ASC')
                            ->getQuery()
                            ->getResult();

        return $query;
    }

    public function findAllByCoachListe(?User $coach=null, ?Liste $liste=null):array
    {
        $queryBuilder = $this->createQueryBuilder('r');
        if ($liste) {
            $queryBuilder->andWhere('r.liste = :liste')
                         ->setParameter('liste', $liste);
        }
        if ($coach) {
            $queryBuilder->andWhere('r.coach = :coach')
                         ->setParameter('coach', $coach);
        }
        $query = $queryBuilder->andWhere('r.isArchived = :isArchived')
                            ->setParameter('isArchived', false)
                            ->orderBy('r.id', 'ASC')
                            ->getQuery()
                            ->getResult();

        return $query;
    }

    public function findAllByCoachListePaginated(int $page, int $limit, ?User $coach=null, ?Liste $liste=null, ?Groupe $groupe=null):Paginator
    {
        $queryBuilder = $this->createQueryBuilder('r');
        if ($liste) {
            $queryBuilder->andWhere('r.liste = :liste')
                         ->setParameter('liste', $liste);
        }
        if ($coach) {
            $queryBuilder->andWhere('r.coach = :coach')
                         ->setParameter('coach', $coach);
        }
        if ($groupe) {
            $queryBuilder->andWhere('r.id = :id')
                         ->setParameter('id', $groupe->getId());
        }
        $query = $queryBuilder->andWhere('r.isArchived = :isArchived')
                            ->setParameter('isArchived', false)
                            ->orderBy('r.id', 'ASC')
                            ->getQuery();

        return PaginatorService::pageInator($query, $page, $limit);
    }
    

//    /**
//     * @return Groupe[] Returns an array of Groupe objects
//     */
//    public function findByExampleField($value): array
//    {
//        return $this->createQueryBuilder('g')
//            ->andWhere('g.exampleField = :val')
//            ->setParameter('val', $value)
//            ->orderBy('g.id', 'ASC')
//            ->setMaxResults(10)
//            ->getQuery()
//            ->getResult()
//        ;
//    }

//    public function findOneBySomeField($value): ?Groupe
//    {
//        return $this->createQueryBuilder('g')
//            ->andWhere('g.exampleField = :val')
//            ->setParameter('val', $value)
//            ->getQuery()
//            ->getOneOrNullResult()
//        ;
//    }
}
