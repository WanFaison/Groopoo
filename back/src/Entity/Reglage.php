<?php

namespace App\Entity;

use App\Repository\ReglageRepository;
use Doctrine\ORM\Mapping as ORM;

/** Réglage de la plateforme modifiable par l'administrateur (ex. lien de paiement Wave). */
#[ORM\Entity(repositoryClass: ReglageRepository::class)]
#[ORM\Table(name: 'reglage')]
class Reglage
{
    #[ORM\Id]
    #[ORM\Column(length: 40)]
    private string $cle;

    #[ORM\Column(length: 500, nullable: true)]
    private ?string $valeur;

    public function __construct(string $cle, ?string $valeur)
    {
        $this->cle = $cle;
        $this->valeur = $valeur;
    }

    public function getCle(): string { return $this->cle; }
    public function getValeur(): ?string { return $this->valeur; }
    public function setValeur(?string $valeur): static { $this->valeur = $valeur; return $this; }
}
