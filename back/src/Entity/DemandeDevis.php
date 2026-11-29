<?php

namespace App\Entity;

use App\Repository\DemandeDevisRepository;
use Doctrine\ORM\Mapping as ORM;

/** Demande de devis de l'offre Établissement, envoyée depuis la page publique (§6.1). */
#[ORM\Entity(repositoryClass: DemandeDevisRepository::class)]
#[ORM\Table(name: 'demande_devis')]
#[ORM\Index(name: 'IDX_DEMANDE_DEVIS_IP_DATE', columns: ['ip', 'cree_le'])]
class DemandeDevis
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 120)]
    private string $etablissement;

    /** Nombre de membres par an annoncé. */
    #[ORM\Column]
    private int $membres;

    /** E-mail ou numéro WhatsApp. */
    #[ORM\Column(length: 120)]
    private string $contact;

    #[ORM\Column(name: 'cree_le')]
    private \DateTimeImmutable $creeLe;

    #[ORM\Column(length: 45, nullable: true)]
    private ?string $ip;

    /** Traitée par un administrateur (contact pris). */
    #[ORM\Column(options: ['default' => false])]
    private bool $traitee = false;

    public function __construct(string $etablissement, int $membres, string $contact, ?string $ip = null, ?\DateTimeImmutable $creeLe = null)
    {
        $this->etablissement = $etablissement;
        $this->membres = $membres;
        $this->contact = $contact;
        $this->ip = $ip;
        $this->creeLe = $creeLe ?? new \DateTimeImmutable();
    }

    public function getId(): ?int { return $this->id; }
    public function getEtablissement(): string { return $this->etablissement; }
    public function getMembres(): int { return $this->membres; }
    public function getContact(): string { return $this->contact; }
    public function getCreeLe(): \DateTimeImmutable { return $this->creeLe; }
    public function getIp(): ?string { return $this->ip; }
    public function isTraitee(): bool { return $this->traitee; }
    public function setTraitee(bool $traitee): static { $this->traitee = $traitee; return $this; }
}
