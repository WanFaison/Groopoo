<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261117100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Journées : signalement « pointée » (date et auteur)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE jour ADD pointe_le DATETIME DEFAULT NULL, ADD pointe_par VARCHAR(100) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE jour DROP pointe_le, DROP pointe_par');
    }
}
