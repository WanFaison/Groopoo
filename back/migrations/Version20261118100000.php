<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261118100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Pointage des journées par compte (et non plus un seul pointage par journée)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE jour_pointage (id INT AUTO_INCREMENT NOT NULL, jour_id INT NOT NULL, user_id INT NOT NULL, pointe_le DATETIME NOT NULL, INDEX IDX_D347E879220C6AD0 (jour_id), INDEX IDX_D347E879A76ED395 (user_id), UNIQUE INDEX UNIQ_JOUR_POINTAGE (jour_id, user_id), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        // Reprise des pointages existants : rattachés au compte dont « prénom nom » (ou l'identifiant) correspond à l'auteur enregistré.
        $this->addSql("INSERT INTO jour_pointage (jour_id, user_id, pointe_le)
            SELECT j.id, MIN(u.id), j.pointe_le FROM jour j
            JOIN user u ON TRIM(CONCAT(IFNULL(u.prenom, ''), ' ', IFNULL(u.nom, ''))) = j.pointe_par OR u.username = j.pointe_par
            WHERE j.pointe_le IS NOT NULL GROUP BY j.id, j.pointe_le");
        $this->addSql('ALTER TABLE jour_pointage ADD CONSTRAINT FK_D347E879220C6AD0 FOREIGN KEY (jour_id) REFERENCES jour (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE jour_pointage ADD CONSTRAINT FK_D347E879A76ED395 FOREIGN KEY (user_id) REFERENCES user (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE jour DROP pointe_le, DROP pointe_par');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE jour ADD pointe_le DATETIME DEFAULT NULL, ADD pointe_par VARCHAR(100) DEFAULT NULL');
        $this->addSql('DROP TABLE jour_pointage');
    }
}
