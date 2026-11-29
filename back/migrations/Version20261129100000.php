<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Demandes de devis (offre Établissement) envoyées depuis la page publique';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE demande_devis (id INT AUTO_INCREMENT NOT NULL, etablissement VARCHAR(120) NOT NULL, membres INT NOT NULL, contact VARCHAR(120) NOT NULL, cree_le DATETIME NOT NULL COMMENT \'(DC2Type:datetime_immutable)\', ip VARCHAR(45) DEFAULT NULL, traitee TINYINT(1) DEFAULT 0 NOT NULL, INDEX IDX_DEMANDE_DEVIS_IP_DATE (ip, cree_le), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE demande_devis');
    }
}
