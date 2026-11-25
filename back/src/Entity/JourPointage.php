<?php

namespace App\Entity;

use App\Repository\JourPointageRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * « J'ai fait l'émargement de mes groupes pour cette journée » : un signalement par compte et par journée.
 * Simple indication pour l'équipe (aucune absence ni note n'est modifiée).
 */
#[ORM\Entity(repositoryClass: JourPointageRepository::class)]
#[ORM\Table(name: 'jour_pointage')]
#[ORM\UniqueConstraint(name: 'UNIQ_JOUR_POINTAGE', columns: ['jour_id', 'user_id'])]
class JourPointage
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Jour $jour;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $user;

    #[ORM\Column(type: Types::DATETIME_MUTABLE)]
    private \DateTimeInterface $pointeLe;

    public function __construct(Jour $jour, User $user)
    {
        $this->jour = $jour;
        $this->user = $user;
        $this->pointeLe = new \DateTime();
    }

    public function getId(): ?int { return $this->id; }
    public function getJour(): Jour { return $this->jour; }
    public function getUser(): User { return $this->user; }
    public function getPointeLe(): \DateTimeInterface { return $this->pointeLe; }
}
