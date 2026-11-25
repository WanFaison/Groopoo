<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261124123621 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Rotation sans répétition : listes de séance d’un coach pour une journée (une par coach et par journée)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE rotation (id INT AUTO_INCREMENT NOT NULL, liste_id INT NOT NULL, coach_id INT NOT NULL, jour_id INT NOT NULL, parametres JSON NOT NULL, seances JSON NOT NULL, enregistre_le DATETIME NOT NULL, INDEX IDX_297C98F1E85441D8 (liste_id), INDEX IDX_297C98F13C105691 (coach_id), INDEX IDX_297C98F1220C6AD0 (jour_id), UNIQUE INDEX UNIQ_ROTATION_COACH_JOUR (coach_id, jour_id), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        $this->addSql('ALTER TABLE rotation ADD CONSTRAINT FK_297C98F1E85441D8 FOREIGN KEY (liste_id) REFERENCES liste (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE rotation ADD CONSTRAINT FK_297C98F13C105691 FOREIGN KEY (coach_id) REFERENCES user (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE rotation ADD CONSTRAINT FK_297C98F1220C6AD0 FOREIGN KEY (jour_id) REFERENCES jour (id) ON DELETE CASCADE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE rotation DROP FOREIGN KEY FK_297C98F1E85441D8');
        $this->addSql('ALTER TABLE rotation DROP FOREIGN KEY FK_297C98F13C105691');
        $this->addSql('ALTER TABLE rotation DROP FOREIGN KEY FK_297C98F1220C6AD0');
        $this->addSql('DROP TABLE rotation');
    }
}
