<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261125100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Rôles personnalisés (Rôles & permissions) : nom, description et modèle de départ ; leurs droits restent dans role_permission';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE role_perso (id INT AUTO_INCREMENT NOT NULL, code VARCHAR(30) NOT NULL, libelle VARCHAR(80) NOT NULL, description VARCHAR(255) DEFAULT NULL, modele VARCHAR(30) DEFAULT NULL, cree_le DATETIME NOT NULL COMMENT \'(DC2Type:datetime_immutable)\', UNIQUE INDEX UNIQ_ROLE_PERSO_CODE (code), UNIQUE INDEX UNIQ_ROLE_PERSO_LIBELLE (libelle), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE role_perso');
    }
}
