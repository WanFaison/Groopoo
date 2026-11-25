<?php

namespace App\Tests\Service;

use App\Entity\{Classe, Etudiant, Groupe};
use App\Service\SexeGroupBalancer;
use PHPUnit\Framework\TestCase;

final class SexeGroupBalancerTest extends TestCase
{
    private function group(array $sexes, ?Classe $class = null): Groupe
    {
        $group = (new Groupe())->setTaille(count($sexes));
        foreach ($sexes as $sex) $group->addEtudiant((new Etudiant())->setSexe($sex)->setClasse($class ?? new Classe()));
        return $group;
    }

    private function females(Groupe $group): int
    {
        return count(array_filter($group->getEtudiant()->toArray(), static fn ($student) => SexeGroupBalancer::normalize($student->getSexe()) === 'F'));
    }

    private function ids(array $groups): array
    {
        $ids = [];
        foreach ($groups as $group) foreach ($group->getEtudiant() as $student) $ids[] = spl_object_id($student);
        sort($ids);
        return $ids;
    }

    public function testExactCompositionWithAliasesAndNoStudentLost(): void
    {
        $groups = [$this->group(['Féminin','F','Feminin','female','femme']), $this->group(['F','M','Masculin','Masculine','male'])];
        $before = $this->ids($groups);
        (new SexeGroupBalancer())->balance($groups, ['sexe'=>[['choix'=>'F','taille'=>3]]], 5);
        self::assertSame([3,3],array_map([$this,'females'],$groups));
        self::assertSame($before,$this->ids($groups));
        foreach ($groups as $group) {
            self::assertCount(5,$group->getEtudiant());
            foreach ($group->getEtudiant() as $student) self::assertSame($group,$student->getGroupe());
        }
    }

    public function testClassCompositionIsPreservedWhileSexesAreRebalanced(): void
    {
        $classA = new Classe(); $classB = new Classe();
        $groups = [new Groupe(),new Groupe()];
        foreach ($groups as $index=>$group) {
            foreach ([$classA,$classB] as $class) for ($i=0;$i<2;$i++) $group->addEtudiant((new Etudiant())->setClasse($class)->setSexe($index===0?'F':'M'));
        }
        (new SexeGroupBalancer())->balance($groups,['classe'=>[['choix'=>1,'taille'=>2]],'sexe'=>[['choix'=>'F','taille'=>2],['choix'=>'M','taille'=>2]]],4);
        foreach ($groups as $group) {
            self::assertSame(2,$this->females($group));
            self::assertCount(2,array_filter($group->getEtudiant()->toArray(),static fn($student)=>$student->getClasse()===$classA));
        }
    }

    public function testLastPartialGroupUsesRemainingStudents(): void
    {
        $groups=[$this->group(['F','F','F']),$this->group(['F','F','M']),$this->group(['M'])];
        (new SexeGroupBalancer())->balance($groups,['sexe'=>[['choix'=>'F','taille'=>2]]],3);
        self::assertSame([2,2,1],array_map([$this,'females'],$groups));
        self::assertSame([3,3,1],array_map(static fn($group)=>count($group->getEtudiant()),$groups));
    }

    public function testImpossibleCompositionDoesNotMoveAnyStudent(): void
    {
        $groups=[$this->group(['F','F','F']),$this->group(['F','F','F'])];
        $before=array_map(static fn($group)=>$group->getEtudiant()->toArray(),$groups);
        try {
            (new SexeGroupBalancer())->balance($groups,['sexe'=>[['choix'=>'M','taille'=>1]]],3);
            self::fail('Expected impossible allocation');
        } catch (\InvalidArgumentException $error) {
            self::assertStringContainsString('Impossible',$error->getMessage());
            self::assertSame($before,array_map(static fn($group)=>$group->getEtudiant()->toArray(),$groups));
        }
    }

    public function testNoConstraintAcceptsExistingUnknownValuesWithoutChanges(): void
    {
        $groups=[$this->group(['Non renseigné'])];
        $before=$this->ids($groups);
        (new SexeGroupBalancer())->balance($groups,[],3);
        self::assertSame($before,$this->ids($groups));
    }

    /** @dataProvider invalidCriteria */
    public function testInvalidQuotasAreRejected(array $rows): void
    {
        $this->expectException(\InvalidArgumentException::class);
        SexeGroupBalancer::quotas($rows,5);
    }

    public function invalidCriteria(): array
    {
        return [
            [[['choix'=>'F','taille'=>-1]]],
            [[['choix'=>'M','taille'=>6]]],
            [[['choix'=>'F','taille'=>2],['choix'=>'F','taille'=>3]]],
            [[['choix'=>'F','taille'=>2],['choix'=>'M','taille'=>2]]],
            [[['choix'=>'unknown','taille'=>2]]],
            [[['choix'=>'F','taille'=>1.5]]],
        ];
    }
}
