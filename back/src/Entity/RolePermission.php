<?php

namespace App\Entity;

use App\Repository\RolePermissionRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Fonctionnalités accordées à tous les comptes d'un rôle (réglées dans « Rôles & permissions »). */
#[ORM\Entity(repositoryClass: RolePermissionRepository::class)]
#[ORM\Table(name: 'role_permission')]
#[ORM\UniqueConstraint(name: 'UNIQ_ROLE_PERMISSION_ROLE', fields: ['role'])]
class RolePermission
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 30)]
    private string $role;

    /** @var list<string> codes de App\Enums\Permission */
    #[ORM\Column(type: Types::JSON)]
    private array $permissions = [];

    public function __construct(string $role)
    {
        $this->role = $role;
    }

    public function getId(): ?int { return $this->id; }
    public function getRole(): string { return $this->role; }

    /** @return list<string> */
    public function getPermissions(): array { return $this->permissions; }

    /** @param list<string> $codes */
    public function setPermissions(array $codes): static
    {
        $this->permissions = array_values($codes);
        return $this;
    }
}
