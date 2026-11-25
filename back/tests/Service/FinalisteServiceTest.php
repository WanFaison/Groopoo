<?php

namespace App\Tests\Service;

use App\Entity\{Groupe, Jury, Liste, Theme, User};
use App\Repository\GroupeRepository;
use App\Service\FinalisteService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class FinalisteServiceTest extends TestCase
{
    private function group(int $id, string $name, float $note, ?User $coach = null, ?Theme $theme = null, ?Jury $jury = null): Groupe
    {
        $g = (new Groupe())->setLibelle($name)->setNote($note)->setCoach($coach)->setTheme($theme)->setJury($jury);
        $g->setId((string) $id);
        return $g;
    }

    private function service(array $groups, ?EntityManagerInterface $em = null): FinalisteService
    {
        $repo = $this->createMock(GroupeRepository::class);
        $repo->method('findAllByListe')->willReturn($groups);
        return new FinalisteService($repo, $em ?? $this->createMock(EntityManagerInterface::class));
    }

    private static function names(array $items): array
    {
        return array_map(static fn ($i) => [$i['groupe']->getLibelle(), $i['rubrique']], $items);
    }

    public function testTopNPerRubriqueKeepsTheBestOfEachAndPutsUnassignedLast(): void
    {
        $ndinga = (new User())->setNom('NDINGA')->setPrenom('Christ');
        $diop = (new User())->setNom('DIOP')->setPrenom('Awa');
        $energie = (new Theme())->setLibelle('Énergie');
        $jury1 = (new Jury())->setLibelle('Jury 1')->setFinal(false);
        $finalJury = (new Jury())->setLibelle('Jury Finaliste')->setFinal(true);
        $groups = [
            $this->group(1, 'G1', 12, $ndinga, $energie, $jury1),
            $this->group(2, 'G2', 18, $ndinga, null, $jury1),
            $this->group(3, 'G3', 15, $ndinga, $energie, $finalJury),
            $this->group(4, 'G4', 16, $diop, $energie),
            $this->group(5, 'G5', 19),
        ];
        $service = $this->service($groups);

        self::assertSame([['G5', null], ['G2', null], ['G4', null]], self::names($service->classement(new Liste(), 'global', 3)));
        self::assertSame([['G4', 'DIOP Awa'], ['G2', 'NDINGA Christ'], ['G3', 'NDINGA Christ'], ['G5', 'Sans coach']],
            self::names($service->classement(new Liste(), 'coach', 2)));
        self::assertSame([['G4', 'Énergie'], ['G5', 'Sans thématique']], self::names($service->classement(new Liste(), 'theme', 1)));
        // Jury du 1er tour seulement : le jury final ne compte pas.
        self::assertSame([['G2', 'Jury 1'], ['G5', 'Sans jury']], self::names($service->classement(new Liste(), 'jury', 1)));
    }

    public function testEqualNotesKeepCreationOrder(): void
    {
        $service = $this->service([$this->group(2, 'B', 14), $this->group(1, 'A', 14), $this->group(3, 'C', 17)]);
        self::assertSame([['C', null], ['A', null], ['B', null]], self::names($service->classement(new Liste(), 'global', 10)));
    }

    public function testManualSelectionReplacesThePreviousFinalists(): void
    {
        $groups = [$this->group(1, 'G1', 12), $this->group(2, 'G2', 18), $this->group(3, 'G3', 15)];
        $groups[0]->setFinal(true);
        $em = $this->createMock(EntityManagerInterface::class);
        $em->expects(self::once())->method('flush');
        $service = $this->service($groups, $em);
        self::assertSame(2, $service->definirFinalistes(new Liste(), [2, '3']));
        self::assertSame([false, true, true], array_map(static fn (Groupe $g) => (bool) $g->isFinal(), $groups));
        self::assertSame([['G2', null], ['G3', null]], self::names($service->classement(new Liste(), 'final', 0)));
    }

    public function testGroupsOfAnotherListOrALockedListAreRefused(): void
    {
        $service = $this->service([$this->group(1, 'G1', 12)]);
        try {
            $service->definirFinalistes(new Liste(), [99]);
            self::fail('Groupe étranger accepté');
        } catch (\InvalidArgumentException $e) {
            self::assertStringContainsString('n’appartient pas', $e->getMessage());
        }
        $this->expectException(\Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException::class);
        $service->definirFinalistes((new Liste())->setComplete(true), [1]);
    }

    public function testInvalidRubriqueOrNumberIsRefused(): void
    {
        $this->expectExceptionMessage('entre 1 et 200');
        $this->service([])->classement(new Liste(), 'coach', 0);
    }
}
