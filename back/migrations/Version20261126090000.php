<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261126090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Monitoring : projet touché par chaque action du journal (colonne Projet, indicateur Projets concernés)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE audit_log ADD liste_id INT DEFAULT NULL');
        $this->addSql('CREATE INDEX IDX_AUDIT_LOG_LISTE ON audit_log (liste_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX IDX_AUDIT_LOG_LISTE ON audit_log');
        $this->addSql('ALTER TABLE audit_log DROP liste_id');
    }
}
