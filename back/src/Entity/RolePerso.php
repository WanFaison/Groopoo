<?php

namespace App\Entity;

use App\Repository\RolePersoRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * Rôle personnalisé créé dans « Rôles & permissions » (§7.6).
 * Ses droits sont dans role_permission (role = code) ; les comptes du rôle ont roles = [code].
 */
#[ORM\Entity(repositoryClass: RolePersoRepository::class)]
#[ORM\Table(name: 'role_perso')]
#[ORM\UniqueConstraint(name: 'UNIQ_ROLE_PERSO_CODE', fields: ['code'])]
#[ORM\UniqueConstraint(name: 'UNIQ_ROLE_PERSO_LIBELLE', fields: ['libelle'])]
class RolePerso
{
    public const PREFIXE = 'ROLE_PERSO_';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    /** ROLE_PERSO_<n>, attribué à la création et jamais modifié. */
    #[ORM\Column(length: 30)]
    private string $code;

    #[ORM\Column(length: 80)]
    private string $libelle;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $description = null;

    /** Rôle dont les droits ont servi de point de départ (« Rétablir les droits d'origine »), null = aucun droit. */
    #[ORM\Column(length: 30, nullable: true)]
    private ?string $modele = null;

    #[ORM\Column]
    private \DateTimeImmutable $creeLe;

    public function __construct(string $code, string $libelle, ?string $description = null, ?string $modele = null)
    {
        $this->code = $code;
        $this->libelle = $libelle;
        $this->description = $description;
        $this->modele = $modele;
        $this->creeLe = new \DateTimeImmutable();
    }

    public static function estCode(?string $role): bool
    {
        return is_string($role) && str_starts_with($role, self::PREFIXE);
    }

    public function getId(): ?int { return $this->id; }
    public function getCode(): string { return $this->code; }
    public function getLibelle(): string { return $this->libelle; }
    public function setLibelle(string $libelle): static { $this->libelle = $libelle; return $this; }
    public function getDescription(): ?string { return $this->description; }
    public function setDescription(?string $description): static { $this->description = $description; return $this; }
    public function getModele(): ?string { return $this->modele; }
    public function getCreeLe(): \DateTimeImmutable { return $this->creeLe; }
}
