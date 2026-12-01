<?php

namespace App\Entity;

use App\Repository\CommandeRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Achat d'une offre (Pass Projet) par une organisation cliente.
 * Phase 1 : le client paie par lien Wave / Orange Money puis déclare son paiement ;
 * l'administrateur de la plateforme le vérifie et valide (Monitoring › Paiements à valider).
 */
#[ORM\Entity(repositoryClass: CommandeRepository::class)]
#[ORM\Table(name: 'commande')]
#[ORM\UniqueConstraint(name: 'UNIQ_COMMANDE_REFERENCE', fields: ['reference'])]
#[ORM\Index(name: 'IDX_COMMANDE_STATUT', columns: ['statut'])]
class Commande
{
    public const EN_ATTENTE = 'en_attente';   // créée, pas encore déclarée payée
    public const DECLAREE = 'declaree';       // le client dit avoir payé : à vérifier
    public const PAYEE = 'payee';             // validée : abonnement activé
    public const REFUSEE = 'refusee';
    public const EXPIREE = 'expiree';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 20)]
    private string $reference;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false)]
    private User $user;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false)]
    private Ecole $ecole;

    #[ORM\Column(length: 20)]
    private string $offre;

    #[ORM\Column]
    private int $montant;

    #[ORM\Column(length: 20)]
    private string $moyen;

    #[ORM\Column(length: 20)]
    private string $statut = self::EN_ATTENTE;

    #[ORM\Column(length: 20, nullable: true)]
    private ?string $telephone = null;

    #[ORM\Column(length: 60, nullable: true)]
    private ?string $transaction = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $motif = null;

    #[ORM\Column(name: 'cree_le')]
    private \DateTimeImmutable $creeLe;

    #[ORM\Column(name: 'declaree_le', nullable: true)]
    private ?\DateTimeImmutable $declareeLe = null;

    #[ORM\Column(name: 'traitee_le', nullable: true)]
    private ?\DateTimeImmutable $traiteeLe = null;

    public function __construct(string $reference, User $user, Ecole $ecole, string $offre, int $montant, string $moyen)
    {
        $this->reference = $reference;
        $this->user = $user;
        $this->ecole = $ecole;
        $this->offre = $offre;
        $this->montant = $montant;
        $this->moyen = $moyen;
        $this->creeLe = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getReference(): string { return $this->reference; }
    public function setReference(string $r): static { $this->reference = $r; return $this; }
    public function getUser(): User { return $this->user; }
    public function getEcole(): Ecole { return $this->ecole; }
    public function getOffre(): string { return $this->offre; }
    public function getMontant(): int { return $this->montant; }
    public function getMoyen(): string { return $this->moyen; }
    public function getStatut(): string { return $this->statut; }
    public function getTelephone(): ?string { return $this->telephone; }
    public function getTransaction(): ?string { return $this->transaction; }
    public function getMotif(): ?string { return $this->motif; }
    public function getCreeLe(): \DateTimeImmutable { return $this->creeLe; }
    public function getDeclareeLe(): ?\DateTimeImmutable { return $this->declareeLe; }
    public function getTraiteeLe(): ?\DateTimeImmutable { return $this->traiteeLe; }

    public function declarer(string $telephone, string $transaction): void
    {
        $this->telephone = $telephone;
        $this->transaction = $transaction;
        $this->statut = self::DECLAREE;
        $this->motif = null;
        $this->declareeLe = new \DateTimeImmutable();
    }

    public function traiter(string $statut, ?string $motif = null): void
    {
        $this->statut = $statut;
        $this->motif = $motif;
        $this->traiteeLe = new \DateTimeImmutable();
    }
}
