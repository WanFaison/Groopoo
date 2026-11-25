<?php
namespace App\Tests\Service;

use App\Controller\CoachController;
use App\Entity\{Ecole, Liste, Salle, User};
use App\Repository\{ListeRepository, SalleRepository, UserRepository};
use App\Service\CoachService;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;

final class CoachRoomPayloadTest extends TestCase
{
    private function fixtures(): array
    {
        $school = new Ecole(); $list = (new Liste())->setEcole($school);
        $coaches = [];
        foreach ([1,2] as $id) {
            $coaches[$id] = (new User())->addEcole($school);
            (new \ReflectionProperty(User::class, 'id'))->setValue($coaches[$id], $id);
        }
        $rooms = [10=>(new Salle())->setId('10')->setEcole($school), 20=>(new Salle())->setId('20')->setEcole($school)];
        return [$list, $coaches, $rooms];
    }
    private function controller(Liste $list, array $coaches, array $rooms, CoachService $service): CoachController
    {
        $controller = (new \ReflectionClass(CoachController::class))->newInstanceWithoutConstructor();
        $lists = $this->createMock(ListeRepository::class); $lists->method('find')->willReturn($list);
        $users = $this->createMock(UserRepository::class); $users->method('find')->willReturnCallback(static fn ($id) => $coaches[$id] ?? null);
        $salles = $this->createMock(SalleRepository::class); $salles->method('find')->willReturnCallback(static fn ($id) => $rooms[$id] ?? null);
        foreach (['listeRepository'=>$lists,'userRepository'=>$users,'salleRepository'=>$salles,'coachService'=>$service] as $property=>$value) {
            (new \ReflectionProperty($controller, $property))->setValue($controller, $value);
        }
        return $controller;
    }
    private function request(array $coaches): Request
    {
        return Request::create('/api/assign-coach', 'POST', [], [], [], ['CONTENT_TYPE'=>'application/json'], json_encode(['liste'=>1,'coachs'=>$coaches]));
    }
    public function testExplicitRoomsArePassedWithTheirCoachesWithoutDependingOnCatalogueOrder(): void
    {
        [$list,$coaches,$rooms] = $this->fixtures();
        $service = $this->createMock(CoachService::class);
        $service->expects(self::once())->method('assignCoachRooms')->with($list, [['coach'=>$coaches[2],'room'=>$rooms[10]], ['coach'=>$coaches[1],'room'=>$rooms[20]]]);
        $response = $this->controller($list,$coaches,$rooms,$service)->assignCoach($this->request([['id'=>2,'salleId'=>10],['id'=>1,'salleId'=>20]]));
        self::assertSame(0, json_decode($response->getContent(), true)['data']);
    }
    /** @dataProvider invalidPairs */
    public function testInvalidMappingsAreRejectedBeforeReassigningAnyGroup(array $pairs): void
    {
        [$list,$coaches,$rooms] = $this->fixtures();
        $service = $this->createMock(CoachService::class); $service->expects(self::never())->method('assignCoachRooms');
        $this->expectException(\InvalidArgumentException::class);
        $this->controller($list,$coaches,$rooms,$service)->assignCoach($this->request($pairs));
    }
    public function invalidPairs(): array
    {
        return [
            [[['id'=>1,'salleId'=>10],['id'=>2]]],
            [[['id'=>1,'salleId'=>10],['id'=>2,'salleId'=>10]]],
            [[['id'=>1,'salleId'=>10],['id'=>1,'salleId'=>20]]],
            [[['id'=>1,'salleId'=>999]]],
        ];
    }
    public function testForeignOrArchivedRoomCannotBeAssigned(): void
    {
        [$list,$coaches,$rooms] = $this->fixtures();
        $rooms[20]->setEcole(new Ecole());
        $service = $this->createMock(CoachService::class); $service->expects(self::never())->method('assignCoachRooms');
        $this->expectException(\InvalidArgumentException::class);
        $this->controller($list,$coaches,$rooms,$service)->assignCoach($this->request([['id'=>1,'salleId'=>20]]));
    }
}
