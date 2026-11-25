<?php

namespace App\Tests\Service;

use App\Entity\{Ecole, Groupe, Jury, Liste, Salle, User};
use App\Repository\{GroupeRepository, ListeRepository, UserRepository};
use App\Service\CoachService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class ReplaceCoachTest extends TestCase
{
    private function coach(int $id, Ecole $ecole): User
    {
        $u = (new User())->setUsername('c'.$id)->setNom('C')->setPrenom((string) $id)->setRoles(['ROLE_COACH'])->setArchived(false)->addEcole($ecole);
        (new \ReflectionProperty(User::class, 'id'))->setValue($u, $id);
        return $u;
    }

    private function service(array $groupes): CoachService
    {
        $repo = $this->createMock(GroupeRepository::class);
        $repo->method('findAllByCoachListe')->willReturnCallback(static fn (User $c) => array_values(array_filter($groupes, static fn (Groupe $g) => $g->getCoach() === $c)));
        return new CoachService($this->createMock(EntityManagerInterface::class), $this->createMock(UserRepository::class), $repo, $this->createMock(ListeRepository::class));
    }

    public function testTheNewCoachTakesOverGroupsRoomAndJuryPlace(): void
    {
        $ecole = new Ecole();
        $liste = (new Liste())->setEcole($ecole);
        [$ancien, $nouveau, $autre] = [$this->coach(1, $ecole), $this->coach(2, $ecole), $this->coach(3, $ecole)];
        $salle = (new Salle())->setLibelle('201');
        $groupes = [];
        foreach ([1, 2, 3] as $i) {
            $g = (new Groupe())->setListe($liste)->setCoach($ancien)->setSalle($salle);
            $ancien->addGroupe($g); $groupes[] = $g;
        }
        $groupes[] = (new Groupe())->setListe($liste)->setCoach($autre);
        $jury = (new Jury())->setListe($liste); $jury->addCoach($ancien); $jury->addCoach($autre); $liste->addJury($jury);
        $ancien->addListe($liste);

        self::assertSame(3, $this->service($groupes)->replaceCoach($liste, $ancien, $nouveau));
        foreach (array_slice($groupes, 0, 3) as $g) {
            self::assertSame($nouveau, $g->getCoach());
            self::assertSame($salle, $g->getSalle(), 'même salle');
        }
        self::assertSame($autre, $groupes[3]->getCoach(), 'les groupes des autres coachs ne bougent pas');
        self::assertTrue($jury->getCoaches()->contains($nouveau));
        self::assertFalse($jury->getCoaches()->contains($ancien));
        self::assertTrue($nouveau->getListes()->contains($liste));
    }

    public function testACoachAlreadyInTheListOrFromAnotherSchoolIsRefused(): void
    {
        $ecole = new Ecole();
        $liste = (new Liste())->setEcole($ecole);
        [$ancien, $occupe] = [$this->coach(1, $ecole), $this->coach(2, $ecole)];
        $groupes = [(new Groupe())->setListe($liste)->setCoach($ancien), (new Groupe())->setListe($liste)->setCoach($occupe)];
        try {
            $this->service($groupes)->replaceCoach($liste, $ancien, $occupe);
            self::fail('Coach déjà occupé accepté');
        } catch (\InvalidArgumentException $e) {
            self::assertStringContainsString('Déplacer le groupe', $e->getMessage());
        }
        $this->expectExceptionMessage('coach actif de cette organisation');
        $this->service($groupes)->replaceCoach($liste, $ancien, $this->coach(9, new Ecole()));
    }

    public function testASecondCoachSharesTheRoomWithTheCheckedGroups(): void
    {
        $ecole = new Ecole();
        $liste = (new Liste())->setEcole($ecole);
        [$titulaire, $ajoute] = [$this->coach(1, $ecole), $this->coach(2, $ecole)];
        $salle = (new Salle())->setLibelle('201');
        $groupes = [];
        foreach ([1, 2, 3, 4, 5, 6] as $i) {
            $g = (new Groupe())->setListe($liste)->setCoach($titulaire)->setSalle($salle);
            $titulaire->addGroupe($g); $groupes[] = $g;
        }
        self::assertSame(3, $this->service($groupes)->addCoachToRoom($liste, $salle, $ajoute, array_slice($groupes, 3)));
        self::assertSame([1, 1, 1, 2, 2, 2], array_map(static fn (Groupe $g) => $g->getCoach()->getId(), $groupes));
        self::assertTrue(array_reduce($groupes, static fn ($ok, Groupe $g) => $ok && $g->getSalle() === $salle, true), 'tous restent dans la salle 201');
        self::assertTrue($ajoute->getListes()->contains($liste));
    }

    public function testOnlyGroupsOfThatRoomAndAFreeCoachAreAccepted(): void
    {
        $ecole = new Ecole();
        $liste = (new Liste())->setEcole($ecole);
        [$titulaire, $ajoute] = [$this->coach(1, $ecole), $this->coach(2, $ecole)];
        [$s201, $s202] = [(new Salle())->setLibelle('201'), (new Salle())->setLibelle('202')];
        $ailleurs = (new Groupe())->setListe($liste)->setCoach($titulaire)->setSalle($s202);
        $this->expectExceptionMessage('dans la salle 201');
        $this->service([$ailleurs])->addCoachToRoom($liste, $s201, $ajoute, [$ailleurs]);
    }
}
