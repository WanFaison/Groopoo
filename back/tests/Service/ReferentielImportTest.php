<?php

namespace App\Tests\Service;

use App\Entity\{Annee, Ecole, Etage, Salle, Theme};
use App\Repository\{AnneeRepository, EcoleRepository, EtageRepository, SalleRepository, ThemeRepository};
use App\Service\ReferentielImportService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class ReferentielImportTest extends TestCase
{
    private array $persisted = [];

    private function service(array $annees = [], array $ecoles = [], array $etages = [], array $salles = [], array $themes = []): ReferentielImportService
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('persist')->willReturnCallback(function ($entity) { $this->persisted[] = $entity; });
        $repo = function (string $class, array $items) {
            $mock = $this->createMock($class);
            $mock->method('findBy')->willReturn($items);
            $mock->method('findAll')->willReturn($items);
            return $mock;
        };
        $etageRepo = $this->createMock(EtageRepository::class);
        $etageRepo->method('findAllByEcoleUnarchived')->willReturnCallback(static fn (Ecole $e) => array_values(array_filter($etages, static fn (Etage $x) => $x->getEcole() === $e)));
        $salleRepo = $this->createMock(SalleRepository::class);
        $salleRepo->method('findAllForEcole')->willReturnCallback(static fn (Ecole $e) => array_values(array_filter($salles, static fn (Salle $x) => $x->getEcole() === $e)));
        return new ReferentielImportService($em, $repo(AnneeRepository::class, $annees), $repo(EcoleRepository::class, $ecoles),
            $repo(ThemeRepository::class, $themes), $etageRepo, $salleRepo);
    }

    private function school(int $id, string $name, bool $archived = false): Ecole
    {
        return (new Ecole())->setLibelle($name)->setArchived($archived)->setId((string) $id);
    }

    public function testLabelsAreCreatedAndExistingOrRepeatedOnesSkipped(): void
    {
        $result = $this->service([(new Annee())->setLibelle('2025-2026')])->import('annee', [
            ['line' => 2, 'libelle' => '2025-2026'], ['line' => 3, 'libelle' => ' 2026-2027 '], ['line' => 4, 'libelle' => '2026-2027'],
        ]);
        self::assertSame(['created' => 1, 'skipped' => 2, 'etagesCreated' => 0, 'skippedLabels' => ['2025-2026', '2026-2027']], $result);
        self::assertCount(1, $this->persisted);
        self::assertSame('2026-2027', $this->persisted[0]->getLibelle());
    }

    public function testArchivedThemeIsNotDuplicated(): void
    {
        $result = $this->service(themes: [(new Theme())->setLibelle('Énergie')->setArchived(true)])->import('theme', [['line' => 2, 'libelle' => 'energie']]);
        self::assertSame(0, $result['created']);
    }

    public function testRoomsUseTheSchoolNumberAndCreateMissingFloorsOnce(): void
    {
        $ism = $this->school(6, 'Groupe ISM');
        $rdc = (new Etage())->setLibelle('Rez-de-chaussée')->setEcole($ism);
        $existing = (new Salle())->setLibelle('Salle 1')->setEcole($ism);
        $result = $this->service(ecoles: [$ism], etages: [$rdc], salles: [$existing])->import('salle', [
            ['line' => 2, 'organisation' => '6', 'etage' => 'rez-de-chaussée', 'libelle' => 'Salle 2'],
            ['line' => 3, 'organisation' => 'groupe ism', 'etage' => '1er étage', 'libelle' => 'Salle 101'],
            ['line' => 4, 'organisation' => 6, 'etage' => '1ER ÉTAGE', 'libelle' => 'Salle 102'],
            ['line' => 5, 'organisation' => '6', 'etage' => 'Rez-de-chaussée', 'libelle' => 'salle 1'],
        ]);
        self::assertSame(3, $result['created']);
        self::assertSame(1, $result['skipped']);
        self::assertSame(1, $result['etagesCreated'], '« 1er étage » créé une seule fois');
        $rooms = array_values(array_filter($this->persisted, static fn ($e) => $e instanceof Salle));
        self::assertSame($rdc, $rooms[0]->getEtage());
        self::assertSame($rooms[1]->getEtage(), $rooms[2]->getEtage());
        self::assertSame($ism, $rooms[2]->getEcole());
    }

    public function testEveryProblemIsListedAndNothingIsCreated(): void
    {
        $schools = [$this->school(6, 'Groupe ISM'), $this->school(7, 'Ancienne', true), $this->school(8, 'Doublon'), $this->school(9, 'doublon')];
        try {
            $this->service(ecoles: $schools)->import('etage', [
                ['line' => 2, 'organisation' => '99', 'libelle' => 'A'],
                ['line' => 3, 'organisation' => '7', 'libelle' => 'B'],
                ['line' => 4, 'organisation' => 'Doublon', 'libelle' => 'C'],
                ['line' => 5, 'organisation' => '6', 'libelle' => ''],
                ['line' => 6, 'organisation' => '6', 'libelle' => str_repeat('x', 101)],
            ]);
            self::fail('Import accepté');
        } catch (\InvalidArgumentException $error) {
            foreach (['rien n’a été créé', 'Ligne 2 : organisation « 99 » introuvable', 'Ligne 3 : l’organisation « Ancienne » est archivée',
                      'Ligne 4 : organisation « Doublon » ambiguë', 'Ligne 5 : étage vide', 'Ligne 6 : étage trop long'] as $expected) {
                self::assertStringContainsString($expected, $error->getMessage());
            }
        }
        self::assertSame([], $this->persisted);
    }

    public function testUnknownTypeIsRejected(): void
    {
        $this->expectExceptionMessage('Type d’import inconnu');
        $this->service()->import('user', [['libelle' => 'x']]);
    }

    private function responsable(Ecole $ecole): \App\Entity\User
    {
        return (new \App\Entity\User())->setRoles(['ROLE_ECOLE_ADMIN'])->addEcole($ecole);
    }

    public function testResponsableCannotImportYearsOrOrganisations(): void
    {
        $this->expectException(\Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException::class);
        $this->service()->import('annee', [['libelle' => '2030']], $this->responsable($this->school(1, 'ISM')));
    }

    public function testResponsableThemesBelongToHisOrganisation(): void
    {
        $ism = $this->school(1, 'ISM');
        $result = $this->service()->import('theme', [['line' => 2, 'libelle' => 'Santé']], $this->responsable($ism));
        self::assertSame(1, $result['created']);
        self::assertSame($ism, $this->persisted[0]->getEcole());
    }

    public function testResponsableSallesOnlyInHisOrganisation(): void
    {
        $ism = $this->school(1, 'ISM'); $autre = $this->school(2, 'Campus');
        $this->expectException(\InvalidArgumentException::class);
        $this->service([], [$ism, $autre])->import('salle', [['line' => 2, 'libelle' => 'S1', 'organisation' => 'Campus', 'etage' => 'RDC']], $this->responsable($ism));
    }
}
