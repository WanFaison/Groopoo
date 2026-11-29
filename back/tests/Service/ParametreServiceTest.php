<?php

namespace App\Tests\Service;

use App\Entity\{Ecole, Salle, Theme};
use App\Service\ParametreService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/** Paramètres (§4.15) : on ne supprime que ce qui n'est pas utilisé ; l'archivage ne touche qu'à l'élément. */
final class ParametreServiceTest extends TestCase
{
    private function service(EntityManagerInterface $em, int $compte): ParametreService
    {
        return new ParametreService($em, fn (string $dql) => $compte);
    }

    public function testDecritCeQuiDependDUneOrganisation(): void
    {
        $deps = $this->service($this->createMock(EntityManagerInterface::class), 2)->dependances(new Ecole());
        self::assertSame(['2 projets', '4 étages ou salles rattachés', '2 comptes (coachs ou responsables)', '4 classes ou filières importées'], $deps);
    }

    public function testSingulier(): void
    {
        self::assertSame(['1 projet', '1 groupe'], $this->service($this->createMock(EntityManagerInterface::class), 1)->dependances(new Theme()));
    }

    public function testRefuseDeSupprimerUnElementUtilise(): void
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $em->expects(self::never())->method('remove');
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('Archivez-le plutôt');
        $this->service($em, 3)->supprimer((new Salle())->setLibelle('201'));
    }

    public function testSupprimeUnElementLibre(): void
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $salle = (new Salle())->setLibelle('201');
        $em->expects(self::once())->method('remove')->with($salle);
        $em->expects(self::once())->method('flush');
        $this->service($em, 0)->supprimer($salle);
    }

    public function testArchiveEtRetablitSansCascade(): void
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $em->expects(self::never())->method('remove');
        $ecole = new Ecole();
        $svc = $this->service($em, 0);
        $svc->archiver($ecole, true);
        self::assertTrue($ecole->isArchived());
        $svc->archiver($ecole, false);
        self::assertFalse($ecole->isArchived());
    }

    public function testTypeInconnu(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->service($this->createMock(EntityManagerInterface::class), 0)->trouver('liste', 1);
    }
}
