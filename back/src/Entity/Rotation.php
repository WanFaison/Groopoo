<?php

namespace App\Entity;

use App\Repository\RotationRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Rotation sans répétition (spécifications §7.1) : listes de séance d'un coach pour une journée.
 * Ne modifie jamais les groupes officiels. Une seule rotation par coach et par journée (la nouvelle remplace l'ancienne).
 */
#[ORM\Entity(repositoryClass: RotationRepository::class)]
#[ORM\Table(name: 'rotation')]
#[ORM\UniqueConstraint(name: 'UNIQ_ROTATION_COACH_JOUR', columns: ['coach_id', 'jour_id'])]
class Rotation
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Liste $liste;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $coach;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Jour $jour;

    /** Réglages : taille des sous-groupes, règle, paires gardées séparées. */
    #[ORM\Column(type: Types::JSON)]
    private array $parametres = [];

    /** Séances : liste de séances, chacune liste de sous-groupes, chacun liste d'identifiants de membres. */
    #[ORM\Column(type: Types::JSON)]
    private array $seances = [];

    #[ORM\Column(type: Types::DATETIME_MUTABLE)]
    private \DateTimeInterface $enregistreLe;

    public function __construct(Liste $liste, User $coach, Jour $jour)
    {
        $this->liste = $liste;
        $this->coach = $coach;
        $this->jour = $jour;
        $this->enregistreLe = new \DateTime();
    }

    public function getId(): ?int { return $this->id; }
    public function getListe(): Liste { return $this->liste; }
    public function getCoach(): User { return $this->coach; }
    public function getJour(): Jour { return $this->jour; }
    public function getParametres(): array { return $this->parametres; }
    public function getSeances(): array { return $this->seances; }
    public function getEnregistreLe(): \DateTimeInterface { return $this->enregistreLe; }

    public function remplir(array $parametres, array $seances): self
    {
        $this->parametres = $parametres;
        $this->seances = $seances;
        $this->enregistreLe = new \DateTime();
        return $this;
    }
}
