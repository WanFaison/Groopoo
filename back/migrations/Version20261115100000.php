<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261115100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Absences importées (émargements manqués restant à cocher dans les journées)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE etudiant ADD absences_importees INT DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE etudiant DROP absences_importees');
    }
}
