<?php

namespace App\Entity;

use App\Repository\AbonnementRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Droits d'une organisation cliente : Découverte (compte créé, aucun projet), Pass Projet
 * (1 projet, 400 membres, 60 jours) ou Établissement (licence annuelle, activée sur devis).
 * Une organisation sans aucun abonnement (clients historiques) n'est pas limitée.
 */
#[ORM\Entity(repositoryClass: AbonnementRepository::class)]
#[ORM\Table(name: 'abonnement')]
#[ORM\Index(name: 'IDX_ABONNEMENT_ECOLE_FIN', columns: ['ecole_id', 'fin'])]
class Abonnement
{
    public const DECOUVERTE = 'decouverte';
    public const PASS = 'pass';
    public const ETABLISSEMENT = 'etablissement';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false)]
    private Ecole $ecole;

    #[ORM\Column(length: 20)]
    private string $offre;

    #[ORM\Column]
    private \DateTimeImmutable $debut;

    /** Null : sans échéance (Découverte). */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $fin;

    /** Membres maximum par projet (Pass) ou distincts sur la période (Établissement) ; null = sans limite. */
    #[ORM\Column(name: 'quota_membres', nullable: true)]
    private ?int $quotaMembres;

    /** Projets encore créables ; null = illimité. */
    #[ORM\Column(name: 'projets_restants', nullable: true)]
    private ?int $projetsRestants;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Commande $commande;

    #[ORM\Column(name: 'cree_le')]
    private \DateTimeImmutable $creeLe;

    public function __construct(Ecole $ecole, string $offre, \DateTimeImmutable $debut, ?\DateTimeImmutable $fin, ?int $quotaMembres, ?int $projetsRestants, ?Commande $commande = null)
    {
        $this->ecole = $ecole;
        $this->offre = $offre;
        $this->debut = $debut;
        $this->fin = $fin;
        $this->quotaMembres = $quotaMembres;
        $this->projetsRestants = $projetsRestants;
        $this->commande = $commande;
        $this->creeLe = new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getEcole(): Ecole { return $this->ecole; }
    public function getOffre(): string { return $this->offre; }
    public function getDebut(): \DateTimeImmutable { return $this->debut; }
    public function getFin(): ?\DateTimeImmutable { return $this->fin; }
    public function setFin(?\DateTimeImmutable $fin): static { $this->fin = $fin; return $this; }
    public function getQuotaMembres(): ?int { return $this->quotaMembres; }
    public function getProjetsRestants(): ?int { return $this->projetsRestants; }
    public function getCommande(): ?Commande { return $this->commande; }

    /** Offre payante en cours (Découverte n'ouvre aucun projet). */
    public function estActif(\DateTimeImmutable $maintenant): bool
    {
        return $this->offre !== self::DECOUVERTE && $this->debut <= $maintenant && ($this->fin === null || $maintenant <= $this->fin);
    }

    public function consommerProjet(): void
    {
        if ($this->projetsRestants !== null) {
            $this->projetsRestants = max(0, $this->projetsRestants - 1);
        }
    }
}
