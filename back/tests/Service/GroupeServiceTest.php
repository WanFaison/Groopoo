<?php

namespace App\Tests\Service;

use App\Entity\{Classe, Etudiant, Groupe, Liste};
use App\Service\GroupeService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class GroupeServiceTest extends TestCase
{
    private function service(array &$groups): GroupeService
    {
        $manager = $this->createMock(EntityManagerInterface::class);
        $manager->method('persist')->willReturnCallback(static function ($entity) use (&$groups): void {
            if ($entity instanceof Groupe) {
                $groups[] = $entity;
            }
        });
        $service = (new \ReflectionClass(GroupeService::class))->newInstanceWithoutConstructor();
        (new \ReflectionProperty(GroupeService::class, 'entityManager'))->setValue($service, $manager);
        return $service;
    }

    public function testAllStudentsAreSplitIntoGroupsPerClass(): void
    {
        $groups = [];
        $service = $this->service($groups);
        $classe = new Classe();
        $students = [];
        for ($i = 0; $i < 20; $i++) {
            $students[] = (new Etudiant())->setClasse($classe);
        }
        (new \ReflectionMethod($service, 'loadGroupsPerClasse'))->invoke($service, $students, 5, new Liste());
        self::assertCount(4, $groups);
        $assigned = [];
        foreach ($groups as $group) {
            self::assertCount(5, $group->getEtudiant());
            foreach ($group->getEtudiant() as $student) {
                $assigned[] = spl_object_id($student);
            }
        }
        self::assertCount(20, array_unique($assigned));
    }

    public function testDiversificationTerminatesWhenAllStudentsHaveTheSameClass(): void
    {
        $groups = [];
        $service = $this->service($groups);
        $classe = new Classe();
        $students = array_map(static fn () => (new Etudiant())->setClasse($classe), range(1, 7));
        $criteria = ['classe' => [['choix' => -1]]];
        (new \ReflectionMethod($service, 'loadGroups'))->invoke($service, $criteria, $students, 3, new Liste());
        self::assertSame([3, 3, 1], array_map(static fn ($g) => $g->getTaille(), $groups));
    }

    /** @dataProvider invalidSizes */
    public function testInvalidSizesAreRejectedBeforeAnyWrites(mixed $size): void
    {
        $groups = [];
        $service = $this->service($groups);
        $this->expectException(\InvalidArgumentException::class);
        $service->manageData(1, 1, $size, 'Test', [], [], 0);
    }

    public function invalidSizes(): array
    {
        return [[0], [-1], [1.5], ['abc']];
    }

    /** @dataProvider fixedCounts */
    public function testExactGroupCountBalancesAndAssignsEveryStudentOnce(int $total, int $count): void
    {
        $groups = [];
        $service = $this->service($groups);
        $students = array_map(static fn () => new Etudiant(), range(1, $total));
        (new \ReflectionMethod($service, 'loadGroupsByCount'))->invoke($service, $students, $count, new Liste());
        self::assertCount($count, $groups);
        $sizes = array_map(static fn ($group) => $group->getTaille(), $groups);
        self::assertSame($total, array_sum($sizes));
        self::assertGreaterThanOrEqual(1, min($sizes));
        self::assertLessThanOrEqual(1, max($sizes) - min($sizes));
        $assigned = [];
        foreach ($groups as $group) {
            self::assertCount($group->getTaille(), $group->getEtudiant());
            foreach ($group->getEtudiant() as $student) $assigned[] = spl_object_id($student);
        }
        $expected = array_map('spl_object_id', $students);
        sort($expected);
        sort($assigned);
        self::assertSame($expected, $assigned);
    }

    public function fixedCounts(): array
    {
        return [[89, 10], [20, 4], [3, 3], [5, 1], [10, 3]];
    }

    /** @dataProvider generationModes */
    public function testSexQuotaAppliesToCreationAndRedistribution(bool $redistribute): void
    {
        $groups = [];
        $service = $this->service($groups);
        $students = array_map(static fn ($index) => (new Etudiant())->setSexe($index < 5 ? 'Féminin' : 'Masculin'), range(0, 6));
        $criteria = ['sexe' => [['choix' => 'F', 'taille' => 2]]];
        $liste = new Liste();
        if ($redistribute) {
            for ($i = 0; $i < 3; $i++) $liste->addGroupe(new Groupe());
            $service->reDoGrps($criteria, $students, 3, $liste);
            $result = $liste->getGroupes()->toArray();
        } else {
            (new \ReflectionMethod($service, 'loadGroups'))->invoke($service, $criteria, $students, 3, $liste);
            $result = $groups;
        }
        $femaleCounts = array_map(static fn ($group) => count(array_filter($group->getEtudiant()->toArray(), static fn ($student) => $student->getSexe() === 'Féminin')), $result);
        self::assertSame([2, 2, 1], $femaleCounts);
    }

    public function generationModes(): array { return [[false], [true]]; }

    /** @dataProvider invalidCounts */
    public function testInvalidGroupCountIsRejectedBeforeWrites(mixed $count): void
    {
        $groups = [];
        $service = $this->service($groups);
        $this->expectException(\InvalidArgumentException::class);
        $service->manageData(1, 1, 0, 'Test', array_fill(0, 89, []), [], 0, $count);
    }

    public function invalidCounts(): array
    {
        return [[0], [-1], [90], [2.5], [true], ['abc'], [[]]];
    }
}
