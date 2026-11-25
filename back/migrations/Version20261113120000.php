<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261113120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Permissions personnalisées par utilisateur (NULL = droits par défaut du rôle)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE user ADD permissions JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE user DROP permissions');
    }
}
