<?php

namespace App\Entity;

use App\Repository\AuditLogRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Journal des actions de l'API (monitoring administrateur).
 * Aucune donnée envoyée n'est conservée (ni mot de passe, ni contenu) : seulement qui, quoi, quand, résultat.
 */
#[ORM\Entity(repositoryClass: AuditLogRepository::class)]
#[ORM\Table(name: 'audit_log')]
#[ORM\Index(name: 'IDX_AUDIT_LOG_CREATED', columns: ['created_at'])]
#[ORM\Index(name: 'IDX_AUDIT_LOG_USER', columns: ['user_id'])]
#[ORM\Index(name: 'IDX_AUDIT_LOG_LISTE', columns: ['liste_id'])]
class AuditLog
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(type: Types::DATETIME_MUTABLE)]
    private \DateTimeInterface $createdAt;

    #[ORM\Column(nullable: true)]
    private ?int $userId = null;

    #[ORM\Column(length: 100, nullable: true)]
    private ?string $username = null;

    #[ORM\Column(length: 10)]
    private string $method = '';

    #[ORM\Column(length: 100, nullable: true)]
    private ?string $route = null;

    #[ORM\Column(length: 255)]
    private string $path = '';

    #[ORM\Column(type: Types::SMALLINT)]
    private int $status = 0;

    #[ORM\Column]
    private int $durationMs = 0;

    #[ORM\Column(length: 45, nullable: true)]
    private ?string $ip = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $message = null;

    /** Projet touché par l'action (retrouvé à partir de la requête), sans clé étrangère : le journal survit au projet. */
    #[ORM\Column(nullable: true)]
    private ?int $listeId = null;

    public function __construct() { $this->createdAt = new \DateTime(); }

    public function getId(): ?int { return $this->id; }
    public function getCreatedAt(): \DateTimeInterface { return $this->createdAt; }
    public function getUserId(): ?int { return $this->userId; }
    public function getUsername(): ?string { return $this->username; }
    public function getMethod(): string { return $this->method; }
    public function getRoute(): ?string { return $this->route; }
    public function getPath(): string { return $this->path; }
    public function getStatus(): int { return $this->status; }
    public function getDurationMs(): int { return $this->durationMs; }
    public function getIp(): ?string { return $this->ip; }
    public function getMessage(): ?string { return $this->message; }
    public function getListeId(): ?int { return $this->listeId; }
}
