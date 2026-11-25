<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261117120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Monitoring : journal des actions de l’API';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE audit_log (id INT AUTO_INCREMENT NOT NULL, created_at DATETIME NOT NULL, user_id INT DEFAULT NULL, username VARCHAR(100) DEFAULT NULL, method VARCHAR(10) NOT NULL, route VARCHAR(100) DEFAULT NULL, path VARCHAR(255) NOT NULL, status SMALLINT NOT NULL, duration_ms INT NOT NULL, ip VARCHAR(45) DEFAULT NULL, message VARCHAR(255) DEFAULT NULL, INDEX IDX_AUDIT_LOG_CREATED (created_at), INDEX IDX_AUDIT_LOG_USER (user_id), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE audit_log');
    }
}
