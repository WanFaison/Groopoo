<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261117110000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Permissions par rôle ; permission « Transférer un étudiant » séparée';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE role_permission (id INT AUTO_INCREMENT NOT NULL, role VARCHAR(30) NOT NULL, permissions JSON NOT NULL, UNIQUE INDEX UNIQ_ROLE_PERMISSION_ROLE (role), PRIMARY KEY(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        // Les comptes qui pouvaient « modifier la composition des groupes » gardent le transfert d'étudiants.
        $this->addSql("UPDATE user SET permissions = JSON_ARRAY_APPEND(permissions, '$', 'ETUDIANTS_TRANSFERER') WHERE permissions IS NOT NULL AND JSON_CONTAINS(permissions, '\"GROUPES_MODIFIER\"') AND NOT JSON_CONTAINS(permissions, '\"ETUDIANTS_TRANSFERER\"')");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE role_permission');
    }
}
