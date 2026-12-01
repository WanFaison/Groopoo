<?php

namespace App\Tests\Service;

use App\Controller\GroupeController;
use App\Controller\CoachController;
use App\Entity\{Ecole, Groupe, Liste, Salle, User};
use App\Repository\{GroupeRepository, ListeRepository, UserRepository};
use App\Service\CoachService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

final class CoachRoomChangeTest extends TestCase
{
    private function service(User $coach, Liste $list, array $groups): CoachService
    {
        $repository = $this->createMock(GroupeRepository::class);
        $repository->method('findAllByCoachListe')->with($coach, $list)->willReturn($groups);
        return new CoachService($this->createMock(EntityManagerInterface::class), $this->createMock(UserRepository::class), $repository, $this->createMock(ListeRepository::class));
    }

    public function testChangingCoachAlsoMovesTheRoomAndKeepsBothAssociationsConsistent(): void
    {
        $list = new Liste(); $oldCoach = new User(); $coach = new User();
        $oldRoom = (new Salle())->setId('1')->setLibelle('201');
        $room = (new Salle())->setId('2')->setLibelle('202');
        $group = (new Groupe())->setListe($list);
        $oldCoach->addGroupe($group); $oldRoom->addGroupe($group);
        $reference = (new Groupe())->setListe($list); $coach->addGroupe($reference); $room->addGroupe($reference);
        // A room on another list must not be used as the destination.
        $foreign = (new Groupe())->setListe(new Liste())->setSalle(new Salle()); $coach->addGroupe($foreign);
        $result = $this->service($coach, $list, [$reference])->changeGroupCoach($group, $coach);
        self::assertSame($room, $result);
        self::assertSame($coach, $group->getCoach()); self::assertSame($room, $group->getSalle());
        self::assertFalse($oldCoach->getGroupes()->contains($group)); self::assertFalse($oldRoom->getGroupes()->contains($group));
        self::assertTrue($coach->getGroupes()->contains($group)); self::assertTrue($room->getGroupes()->contains($group));
        self::assertSame($room, $reference->getSalle());
    }

    /** @dataProvider invalidRooms */
    public function testMissingOrAmbiguousRoomsLeaveTheGroupUnchanged(array $roomIds): void
    {
        $list = new Liste(); $oldCoach = new User(); $coach = new User(); $oldRoom = new Salle();
        $group = (new Groupe())->setListe($list); $oldCoach->addGroupe($group); $oldRoom->addGroupe($group);
        $references = array_map(static fn ($id) => (new Groupe())->setListe($list)->setSalle((new Salle())->setId((string)$id)), $roomIds);
        try { $this->service($coach, $list, $references)->changeGroupCoach($group, $coach); self::fail('Invalid destination accepted'); }
        catch (\InvalidArgumentException $error) {
            self::assertSame($oldCoach, $group->getCoach()); self::assertSame($oldRoom, $group->getSalle());
            self::assertTrue($oldCoach->getGroupes()->contains($group));
        }
    }
    public function invalidRooms(): array { return [[[2,3]]]; }

    public function testCoachWithoutRoomTakesTheGroupRoom(): void
    {
        $list = new Liste(); $oldCoach = new User(); $coach = new User(); $room = (new Salle())->setId('4');
        $group = (new Groupe())->setListe($list); $oldCoach->addGroupe($group); $room->addGroupe($group);
        self::assertSame($room, $this->service($coach, $list, [])->changeGroupCoach($group, $coach));
        self::assertSame($coach, $group->getCoach()); self::assertSame($room, $group->getSalle());
    }

    public function testNoRoomAnywhereIsRefused(): void
    {
        $list = new Liste(); $oldCoach = new User(); $coach = new User();
        $group = (new Groupe())->setListe($list); $oldCoach->addGroupe($group);
        $this->expectException(\InvalidArgumentException::class);
        $this->service($coach, $list, [])->changeGroupCoach($group, $coach);
    }

    public function testSeveralGroupsWithTheSameRoomAreNotAmbiguous(): void
    {
        $list = new Liste(); $coach = new User(); $room = (new Salle())->setId('2');
        $references = [(new Groupe())->setSalle($room), (new Groupe())->setSalle($room)];
        $group = (new Groupe())->setListe($list);
        $this->service($coach, $list, $references)->changeGroupCoach($group, $coach);
        self::assertSame($room, $group->getSalle());
    }

    public function testLockedListCannotBeChanged(): void
    {
        $list = (new Liste())->setComplete(true); $coach = new User(); $group = (new Groupe())->setListe($list);
        $this->expectException(AccessDeniedHttpException::class);
        $this->service($coach, $list, [])->changeGroupCoach($group, $coach);
    }

    public function testEndpointReturnsTheUpdatedCoachAndRoomForImmediateDisplay(): void
    {
        $list = new Liste(); $coach = (new User())->setNom('TALL')->setPrenom('Amadou');
        $room = (new Salle())->setId('2')->setLibelle('202');
        $group = (new Groupe())->setId('10')->setListe($list);
        $reference = (new Groupe())->setSalle($room);
        $service = $this->service($coach, $list, [$reference]);
        $controller = (new \ReflectionClass(GroupeController::class))->newInstanceWithoutConstructor();
        $users = $this->createMock(UserRepository::class); $users->method('find')->with(4)->willReturn($coach);
        $groups = $this->createMock(GroupeRepository::class); $groups->method('find')->with(10)->willReturn($group);
        $manager = $this->createMock(EntityManagerInterface::class); $manager->expects(self::once())->method('flush');
        foreach (['userRepository'=>$users, 'groupeRepository'=>$groups, 'coachService'=>$service, 'entityManager'=>$manager] as $property=>$value) {
            (new \ReflectionProperty($controller, $property))->setValue($controller, $value);
        }
        $response = $controller->changeCoachGroups(Request::create('/api/change-groupe-coach?groupe=10&coach=4', 'PATCH'));
        $body = json_decode($response->getContent(), true);
        self::assertSame(10, $body['data']);
        self::assertSame(['id'=>10, 'coach'=>'TALL Amadou', 'salle'=>'202'], $body['group']);
    }
    public function testChoosingTheUniqueCoachRoomRepairsAllTheirGroups(): void
    {
        $list = new Liste(); $coach = new User();
        $first = (new Salle())->setId('2')->setLibelle('202');
        $second = (new Salle())->setId('3')->setLibelle('203');
        $group = (new Groupe())->setListe($list);
        $references = [(new Groupe())->setSalle($first), (new Groupe())->setSalle($second)];
        $room = $this->service($coach, $list, $references)->changeGroupCoach($group, $coach, 3);
        self::assertSame($second, $room);
        self::assertSame($second, $group->getSalle());
        self::assertSame($coach, $group->getCoach());
        foreach ($references as $reference) self::assertSame($second, $reference->getSalle());
    }

    public function testAChosenRoomOutsideTheCoachsAssignmentsIsRejectedWithoutChangingTheGroup(): void
    {
        $list = new Liste(); $coach = new User(); $oldCoach = new User(); $oldRoom = new Salle();
        $group = (new Groupe())->setListe($list); $oldCoach->addGroupe($group); $oldRoom->addGroupe($group);
        $reference = (new Groupe())->setSalle((new Salle())->setId('2'));
        try { $this->service($coach, $list, [$reference])->changeGroupCoach($group, $coach, 99); self::fail('Foreign room accepted'); }
        catch (\InvalidArgumentException $error) {
            self::assertSame($oldCoach, $group->getCoach()); self::assertSame($oldRoom, $group->getSalle());
        }
    }

    public function testCoachChoicesIncludeTheirDistinctRoomsFromTheCurrentList(): void
    {
        $list = (new Liste())->setEcole(new Ecole()); $coach = (new User())->setNom('TALL')->setPrenom('Amadou');
        (new \ReflectionProperty(User::class, 'id'))->setValue($coach, 4);
        $room = (new Salle())->setId('2')->setLibelle('202');
        $second = (new Salle())->setId('3')->setLibelle('203');
        $target = (new Groupe())->setListe($list);
        $references = [(new Groupe())->setCoach($coach)->setSalle($room), (new Groupe())->setCoach($coach)->setSalle($room), (new Groupe())->setCoach($coach)->setSalle($second)];
        $controller = (new \ReflectionClass(CoachController::class))->newInstanceWithoutConstructor();
        $users = $this->createMock(UserRepository::class); $users->method('findAllByEcoleOrRole')->willReturn([$coach]);
        $groups = $this->createMock(GroupeRepository::class); $groups->method('find')->willReturn($target);
        $groups->method('findAllByListe')->with($list)->willReturn($references);
        foreach (['userRepository'=>$users, 'groupeRepository'=>$groups] as $property=>$value) {
            (new \ReflectionProperty($controller, $property))->setValue($controller, $value);
        }
        $response = $controller->findAllExceptOne(Request::create('/api/except-one-coach?groupe=10'));
        $body = json_decode($response->getContent(), true);
        self::assertSame([['id'=>2, 'libelle'=>'202'], ['id'=>3, 'libelle'=>'203']], $body['results'][0]['salles']);
    }

}
