<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261201100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Offres et abonnements (phase 1) : commandes de Pass Projet, abonnements des organisations clientes, réglages de paiement';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE reglage (cle VARCHAR(40) NOT NULL, valeur VARCHAR(500) DEFAULT NULL, PRIMARY KEY(cle)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        $this->addSql('CREATE TABLE commande (id INT AUTO_INCREMENT NOT NULL, user_id INT NOT NULL, ecole_id INT NOT NULL, reference VARCHAR(20) NOT NULL, offre VARCHAR(20) NOT NULL, montant INT NOT NULL, moyen VARCHAR(20) NOT NULL, statut VARCHAR(20) NOT NULL, telephone VARCHAR(20) DEFAULT NULL, transaction VARCHAR(60) DEFAULT NULL, motif VARCHAR(255) DEFAULT NULL, cree_le DATETIME NOT NULL COMMENT \'(DC2Type:datetime_immutable)\', declaree_le DATETIME DEFAULT NULL COMMENT \'(DC2Type:datetime_immutable)\', traitee_le DATETIME DEFAULT NULL COMMENT \'(DC2Type:datetime_immutable)\', INDEX IDX_6EEAA67DA76ED395 (user_id), INDEX IDX_6EEAA67D77EF1B1E (ecole_id), INDEX IDX_COMMANDE_STATUT (statut), UNIQUE INDEX UNIQ_COMMANDE_REFERENCE (reference), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        $this->addSql('CREATE TABLE abonnement (id INT AUTO_INCREMENT NOT NULL, ecole_id INT NOT NULL, commande_id INT DEFAULT NULL, offre VARCHAR(20) NOT NULL, debut DATETIME NOT NULL COMMENT \'(DC2Type:datetime_immutable)\', fin DATETIME DEFAULT NULL COMMENT \'(DC2Type:datetime_immutable)\', quota_membres INT DEFAULT NULL, projets_restants INT DEFAULT NULL, cree_le DATETIME NOT NULL COMMENT \'(DC2Type:datetime_immutable)\', INDEX IDX_351268BB77EF1B1E (ecole_id), INDEX IDX_351268BB82EA2E54 (commande_id), INDEX IDX_ABONNEMENT_ECOLE_FIN (ecole_id, fin), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        $this->addSql('ALTER TABLE commande ADD CONSTRAINT FK_6EEAA67DA76ED395 FOREIGN KEY (user_id) REFERENCES user (id)');
        $this->addSql('ALTER TABLE commande ADD CONSTRAINT FK_6EEAA67D77EF1B1E FOREIGN KEY (ecole_id) REFERENCES ecole (id)');
        $this->addSql('ALTER TABLE abonnement ADD CONSTRAINT FK_351268BB77EF1B1E FOREIGN KEY (ecole_id) REFERENCES ecole (id)');
        $this->addSql('ALTER TABLE abonnement ADD CONSTRAINT FK_351268BB82EA2E54 FOREIGN KEY (commande_id) REFERENCES commande (id) ON DELETE SET NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE abonnement DROP FOREIGN KEY FK_351268BB82EA2E54');
        $this->addSql('DROP TABLE abonnement');
        $this->addSql('DROP TABLE commande');
        $this->addSql('DROP TABLE reglage');
    }
}
