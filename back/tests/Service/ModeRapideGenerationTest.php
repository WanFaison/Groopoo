<?php

namespace App\Tests\Service;

use App\Entity\{AbstractEntity, Classe, Etudiant, Groupe, Liste};
use App\Service\GroupeService;
use App\Service\SexeGroupBalancer;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/**
 * Mode rapide : « Mélanger » (critère Diversifier) et « Équilibrer le sexe » (sexeEquilibre),
 * qui répartit les filles au plus près de la proportion générale sans jamais refuser.
 */
final class ModeRapideGenerationTest extends TestCase
{
    private array $groups = [];

    private function service(): GroupeService
    {
        $this->groups = [];
        $groups = &$this->groups;
        $manager = $this->createMock(EntityManagerInterface::class);
        $manager->method('persist')->willReturnCallback(static function ($e) use (&$groups): void {
            if ($e instanceof Groupe) $groups[] = $e;
        });
        $service = (new \ReflectionClass(GroupeService::class))->newInstanceWithoutConstructor();
        (new \ReflectionProperty(GroupeService::class, 'entityManager'))->setValue($service, $manager);
        return $service;
    }

    /** @return list<Classe> classes distinctes comme en base (identifiant propre à chacune) */
    private function classes(int $n): array
    {
        return array_map(static function (int $id): Classe {
            $c = new Classe();
            (new \ReflectionProperty(AbstractEntity::class, 'id'))->setValue($c, $id);
            return $c;
        }, range(1, $n));
    }

    private function generate(array $criteria, array $students, int $size): void
    {
        $service = $this->service();
        (new \ReflectionMethod($service, 'validateCriteria'))->invoke($service, $criteria, $size);
        (new \ReflectionMethod($service, 'loadGroups'))->invoke($service, $criteria, $students, $size, new Liste());
    }

    private static function females(Groupe $g): int
    {
        return count(array_filter($g->getEtudiant()->toArray(), static fn ($m) => SexeGroupBalancer::normalize($m->getSexe()) === 'F'));
    }

    private function assertEveryoneOnce(int $expected): void
    {
        $seen = [];
        foreach ($this->groups as $g) foreach ($g->getEtudiant() as $m) $seen[spl_object_id($m)] = true;
        self::assertCount($expected, $seen, 'chaque membre est placé une seule fois');
    }

    public function testSeptanteTrenteEnGroupesDeDouzeEstEquilibreSansRefus(): void
    {
        // Impossible en quotas exacts (il faudrait 32 garçons) : l'équilibrage donne 8 ou 9 filles par groupe complet.
        $classes = $this->classes(1);
        $students = [];
        for ($i = 0; $i < 100; $i++) $students[] = (new Etudiant())->setClasse($classes[0])->setSexe($i < 70 ? 'Féminin' : 'Masculin');
        $this->generate(['sexeEquilibre' => true], $students, 12);
        self::assertSame([12, 12, 12, 12, 12, 12, 12, 12, 4], array_map(static fn ($g) => count($g->getEtudiant()), $this->groups));
        foreach ($this->groups as $g) {
            $share = count($g->getEtudiant()) * 0.7;
            self::assertGreaterThanOrEqual((int) floor($share), self::females($g));
            self::assertLessThanOrEqual((int) ceil($share), self::females($g));
        }
        $this->assertEveryoneOnce(100);
    }

    public function testMelangerLesClassesEtEquilibrerLeSexe(): void
    {
        $classes = $this->classes(6);
        $students = [];
        for ($i = 0; $i < 108; $i++) {
            $students[] = (new Etudiant())->setClasse($classes[$i % 6])->setSexe(intdiv($i, 6) % 3 === 2 ? 'M' : 'F');
        }
        $this->generate(['classe' => [['choix' => '-1', 'taille' => '12']], 'sexeEquilibre' => true], $students, 12);
        foreach ($this->groups as $g) {
            if (count($g->getEtudiant()) === 12) self::assertSame(8, self::females($g));
        }
        $this->assertEveryoneOnce(108);
    }

    public function testClassesDUnSeulSexeNeBloquentPas(): void
    {
        // Classes 3 et 6 : uniquement des garçons. En quotas exacts le serveur refusait ; ici il fait au mieux.
        $classes = $this->classes(6);
        $students = [];
        for ($i = 0; $i < 108; $i++) $students[] = (new Etudiant())->setClasse($classes[$i % 6])->setSexe($i % 3 === 2 ? 'M' : 'F');
        $this->generate(['classe' => [['choix' => '-1', 'taille' => '12']], 'sexeEquilibre' => true], $students, 12);
        self::assertNotEmpty($this->groups);
        $this->assertEveryoneOnce(108);
    }

    public function testCombinaisonAvecDesQuotasExactsRefusee(): void
    {
        $this->expectExceptionMessage('Choisissez des effectifs par sexe ou l’équilibrage du sexe, pas les deux.');
        $this->generate(['sexe' => [['choix' => 'F', 'taille' => 6]], 'sexeEquilibre' => true], [], 12);
    }

    public function testValeurInvalideRefusee(): void
    {
        $this->expectExceptionMessage('Critère « équilibrer le sexe » invalide.');
        $this->generate(['sexeEquilibre' => 'oui'], [], 12);
    }
}
