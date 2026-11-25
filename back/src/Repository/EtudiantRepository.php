<?php

namespace App\Repository;

use App\Entity\Classe;
use App\Entity\Etudiant;
use App\Entity\Liste;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Doctrine\ORM\EntityManagerInterface;

/**
 * @extends ServiceEntityRepository<Etudiant>
 */
class EtudiantRepository extends ServiceEntityRepository
{
    private $entityManager;
    public function __construct(ManagerRegistry $registry, EntityManagerInterface $entityManager)
    {
        parent::__construct($registry, Etudiant::class);
        $this->entityManager = $entityManager;
    }

    public function addOrUpdate(Etudiant $entity): void
    {
        $this->entityManager->persist($entity);
        $this->entityManager->flush();
    }

    public function deleteById(int $id): bool
    {
        $etd = $this->find($id);

        if (!$etd) {
            return false;
        }
        $this->entityManager->remove($etd);
        $this->entityManager->flush(); 

        return true;
    }

    // public function findAllUnarchived(): array
    // {

    // }

    public function findByMatricule(string $matricule): ?Etudiant
    {
        return $this->createQueryBuilder('e')
                    ->where('e.matricule = :matricule') 
                    ->andWhere('e.isArchived = :isArchived') 
                    ->setParameter('matricule', $matricule)
                    ->setParameter('isArchived', false)
                    ->orderBy('e.id', 'DESC')  
                    ->setMaxResults(1)         
                    ->getQuery()
                    ->getOneOrNullResult(); 
    }

    public function findAllByListe(Liste $liste): array
    {
        return $this->createQueryBuilder('e')
            ->innerJoin('e.groupe', 'g')
            ->innerJoin('g.liste', 'l')
            ->where('l = :liste')
            ->setParameter('liste', $liste)
            ->setParameter('isArchived', false)
            ->getQuery()
            ->getResult();
    }

    public function findAllByClasseAndListe(Classe $classe, Liste $liste): array
    {
        return $this->createQueryBuilder('e')
            ->innerJoin('e.groupe', 'g')
            ->innerJoin('g.liste', 'l')
            ->where('l = :liste')
            ->where('e.classe = :classe')
            ->setParameter('liste', $liste)
            ->setParameter('classe', $classe)
            ->setParameter('isArchived', false)
            ->getQuery()
            ->getResult();
    }

    public function checkExist(string $matricule): bool
    {
        $etd = $this->findByMatricule($matricule);
        if($etd){
            return true;
        }

        return false;
    }

//    /**
//     * @return Etudiant[] Returns an array of Etudiant objects
//     */
//    public function findByExampleField($value): array
//    {
//        return $this->createQueryBuilder('e')
//            ->andWhere('e.exampleField = :val')
//            ->setParameter('val', $value)
//            ->orderBy('e.id', 'ASC')
//            ->setMaxResults(10)
//            ->getQuery()
//            ->getResult()
//        ;
//    }

//    public function findOneBySomeField($value): ?Etudiant
//    {
//        return $this->createQueryBuilder('e')
//            ->andWhere('e.exampleField = :val')
//            ->setParameter('val', $value)
//            ->getQuery()
//            ->getOneOrNullResult()
//        ;
//    }

    /**
     * Étudiants d'une liste qui ont encore des absences importées à cocher.
     *
     * @return list<Etudiant>
     */
    public function findWithImportedAbsences(\App\Entity\Liste $liste): array
    {
        return $this->createQueryBuilder('e')
            ->join('e.groupe', 'g')
            ->andWhere('g.liste = :liste')
            ->andWhere('e.absencesImportees > 0')
            ->andWhere('e.isArchived = false')
            ->setParameter('liste', $liste)
            ->orderBy('e.id', 'ASC')
            ->getQuery()
            ->getResult();
    }
}
