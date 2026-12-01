<?php

namespace App\Tests\Service;

use App\Entity\{Groupe, Liste, Salle, User};
use App\Repository\{GroupeRepository, ListeRepository, UserRepository};
use App\Service\CoachService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/** « Changer les salles » : chaque coach garde ses groupes, seule leur salle change. */
final class CoachChangerSallesTest extends TestCase
{
    private function coach(int $id): User
    {
        $u = new User(); $r = new \ReflectionProperty(User::class, 'id'); $r->setValue($u, $id); return $u;
    }

    private function service(array $groupes): CoachService
    {
        $repo = $this->createMock(GroupeRepository::class);
        $repo->method('findAllByListe')->willReturn($groupes);
        return new CoachService($this->createMock(EntityManagerInterface::class), $this->createMock(UserRepository::class), $repo, $this->createMock(ListeRepository::class));
    }

    public function testGroupsFollowTheirCoachIntoTheNewRoom(): void
    {
        $liste = new Liste(); $a = $this->coach(1); $b = $this->coach(2);
        $s1 = (new Salle())->setId('1'); $s2 = (new Salle())->setId('2'); $s3 = (new Salle())->setId('3');
        $g1 = (new Groupe())->setListe($liste)->setCoach($a)->setSalle($s1); $s1->addGroupe($g1);
        $g2 = (new Groupe())->setListe($liste)->setCoach($a)->setSalle($s1); $s1->addGroupe($g2);
        $g3 = (new Groupe())->setListe($liste)->setCoach($b)->setSalle($s2); $s2->addGroupe($g3);
        $n = $this->service([$g1, $g2, $g3])->changerSalles($liste, [['coach' => $a, 'room' => $s3], ['coach' => $b, 'room' => $s2]]);
        self::assertSame(1, $n);
        self::assertSame($s3, $g1->getSalle()); self::assertSame($s3, $g2->getSalle()); self::assertSame($s2, $g3->getSalle());
        self::assertSame($a, $g1->getCoach()); self::assertSame($b, $g3->getCoach());
        self::assertFalse($s1->getGroupes()->contains($g1)); self::assertTrue($s3->getGroupes()->contains($g2));
    }

    public function testDifferentCoachesRequireAFullDistribution(): void
    {
        $liste = new Liste(); $a = $this->coach(1); $c = $this->coach(3); $s1 = (new Salle())->setId('1');
        $g1 = (new Groupe())->setListe($liste)->setCoach($a)->setSalle($s1);
        $this->expectExceptionMessage('répartition complète');
        $this->service([$g1])->changerSalles($liste, [['coach' => $c, 'room' => $s1]]);
    }
}
