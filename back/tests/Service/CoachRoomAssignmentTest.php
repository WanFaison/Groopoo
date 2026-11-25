<?php
namespace App\Tests\Service;

use App\Entity\{Ecole, Groupe, Jury, Liste, Salle, User};
use App\Repository\{GroupeRepository, ListeRepository, UserRepository};
use App\Service\CoachService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class CoachRoomAssignmentTest extends TestCase
{
    /** @dataProvider groupCounts */
    public function testExplicitPairsProduceOneRoomAndOneJuryPerCoach(int $count, array $sizes): void
    {
        $list = (new Liste())->setEcole(new Ecole());
        $coaches = [new User(), new User(), new User()];
        $rooms = [(new Salle())->setLibelle('201'), (new Salle())->setLibelle('202'), (new Salle())->setLibelle('203')];
        $oldJury = new Jury(); $list->addJury($oldJury); $oldJury->addCoach($coaches[0]);
        $groups = [];
        for ($i = 0; $i < $count; $i++) {
            $group = (new Groupe())->setId((string)($i + 1))->setListe($list);
            // Start with inconsistent old room and coach collections to exercise reassignment.
            $coaches[$i % 3]->addGroupe($group); $rooms[0]->addGroupe($group); $oldJury->addGroupe($group);
            $groups[] = $group;
        }
        $manager = $this->createMock(EntityManagerInterface::class);
        $manager->expects(self::once())->method('remove')->with($oldJury);
        $manager->expects(self::once())->method('flush');
        $repo = $this->createMock(GroupeRepository::class); $repo->method('findAllByListe')->with($list)->willReturn($groups);
        $users = $this->createMock(UserRepository::class); $users->method('findAllByEcoleOrRole')->willReturn($coaches);
        $service = new CoachService($manager, $users, $repo, $this->createMock(ListeRepository::class));
        $service->assignCoachRooms($list, [['coach'=>$coaches[0], 'room'=>$rooms[2]], ['coach'=>$coaches[1], 'room'=>$rooms[0]], ['coach'=>$coaches[2], 'room'=>$rooms[1]]]);
        self::assertCount(3, $list->getJuries());
        $offset = 0;
        foreach (array_values($list->getJuries()->toArray()) as $index=>$jury) {
            self::assertCount($sizes[$index], $jury->getGroupes());
            $expectedRoom = [$rooms[2], $rooms[0], $rooms[1]][$index];
            self::assertSame('Jury '.($index + 1).' - '.$expectedRoom->getLibelle(), $jury->getLibelle());
            foreach ($jury->getGroupes() as $group) {
                self::assertSame($coaches[$index], $group->getCoach()); self::assertSame($expectedRoom, $group->getSalle());
                self::assertSame($jury, $group->getJury()); $offset++;
            }
        }
        self::assertSame($count, $offset);
        self::assertCount(0, $oldJury->getGroupes());
    }
    public function groupCounts(): array { return [[15,[5,5,5]], [7,[3,2,2]]]; }

    public function testTooManyCoachesIsRejectedBeforeAnyChanges(): void
    {
        $list = new Liste(); $coach = new User(); $room = new Salle(); $group = (new Groupe())->setListe($list)->setCoach($coach)->setSalle($room);
        $repo = $this->createMock(GroupeRepository::class); $repo->method('findAllByListe')->willReturn([$group]);
        $manager = $this->createMock(EntityManagerInterface::class); $manager->expects(self::never())->method('flush');
        $service = new CoachService($manager, $this->createMock(UserRepository::class), $repo, $this->createMock(ListeRepository::class));
        try { $service->assignCoachRooms($list, [['coach'=>new User(),'room'=>new Salle()], ['coach'=>new User(),'room'=>new Salle()]]); self::fail('Accepted too many coaches'); }
        catch (\InvalidArgumentException $error) { self::assertSame($coach, $group->getCoach()); self::assertSame($room, $group->getSalle()); }
    }

    public function testRandomDistributionKeepsEqualSharesAndOneRoomPerCoach(): void
    {
        mt_srand(7);
        $list = (new Liste())->setEcole(new Ecole());
        $coaches = [new User(), new User(), new User()];
        $rooms = [(new Salle())->setLibelle('201'), (new Salle())->setLibelle('202'), (new Salle())->setLibelle('203')];
        $groups = [];
        for ($i = 0; $i < 30; $i++) { $groups[] = (new Groupe())->setId((string)($i + 1))->setListe($list); }
        $repo = $this->createMock(GroupeRepository::class); $repo->method('findAllByListe')->willReturn($groups);
        $users = $this->createMock(UserRepository::class); $users->method('findAllByEcoleOrRole')->willReturn($coaches);
        $service = new CoachService($this->createMock(EntityManagerInterface::class), $users, $repo, $this->createMock(ListeRepository::class));
        $service->assignCoachRooms($list, [['coach'=>$coaches[0], 'room'=>$rooms[0]], ['coach'=>$coaches[1], 'room'=>$rooms[1]], ['coach'=>$coaches[2], 'room'=>$rooms[2]]], true);
        $ids = static fn (User $c) => array_map(static fn (Groupe $g) => (int) $g->getId(), array_values(array_filter($groups, static fn ($g) => $g->getCoach() === $c)));
        foreach ($coaches as $i => $coach) {
            self::assertCount(10, $ids($coach), 'parts égales');
            foreach ($groups as $g) if ($g->getCoach() === $coach) self::assertSame($rooms[$i], $g->getSalle(), 'une salle par coach');
        }
        self::assertNotSame(range(1, 10), $ids($coaches[0]), 'groupes mélangés, pas pris dans l’ordre');
    }
}
