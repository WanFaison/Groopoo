<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261202090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Thématiques par organisation : theme.ecole_id (null = thématique commune existante)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE theme ADD ecole_id INT DEFAULT NULL');
        $this->addSql('ALTER TABLE theme ADD CONSTRAINT FK_9775E70877EF1B1E FOREIGN KEY (ecole_id) REFERENCES ecole (id) ON DELETE SET NULL');
        $this->addSql('CREATE INDEX IDX_9775E70877EF1B1E ON theme (ecole_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE theme DROP FOREIGN KEY FK_9775E70877EF1B1E');
        $this->addSql('DROP INDEX IDX_9775E70877EF1B1E ON theme');
        $this->addSql('ALTER TABLE theme DROP ecole_id');
    }
}
