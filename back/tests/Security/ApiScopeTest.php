<?php

namespace App\Tests\Security;

use App\Entity\{Ecole, Groupe, Liste, User};
use App\EventSubscriber\ApiScopeSubscriber;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\EntityRepository;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\HttpKernelInterface;
use Symfony\Component\Security\Core\Authentication\Token\Storage\TokenStorage;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;

final class ApiScopeTest extends TestCase
{
    private function check(User $user, Request $request, object $entity, ?int $lookups = null): void
    {
        $tokens = new TokenStorage();
        $tokens->setToken(new UsernamePasswordToken($user, 'api', $user->getRoles()));
        $repository = $this->createMock(EntityRepository::class);
        if ($lookups !== null) {
            $repository->expects(self::exactly($lookups))->method('find')->willReturn($entity);
        } else {
            $repository->method('find')->willReturn($entity);
        }
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('getRepository')->willReturn($repository);
        $event = new ControllerEvent($this->createMock(HttpKernelInterface::class), static fn () => null, $request, HttpKernelInterface::MAIN_REQUEST);
        (new ApiScopeSubscriber($tokens, $em))->check($event);
    }

    public function testSchoolAdminCannotAccessAnotherSchool(): void
    {
        $own = (new Ecole())->setId('1');
        $other = (new Ecole())->setId('2');
        $user = (new User())->setRoles(['ROLE_ECOLE_ADMIN'])->addEcole($own);
        $this->expectException(AccessDeniedHttpException::class);
        $this->check($user, Request::create('/api/liste-find?liste=10'), (new Liste())->setEcole($other));
    }

    public function testCoachCannotGradeAnUnassignedGroup(): void
    {
        $school = (new Ecole())->setId('1');
        $coach = (new User())->setRoles(['ROLE_COACH'])->addEcole($school);
        (new \ReflectionProperty(User::class, 'id'))->setValue($coach, 1);
        $group = (new Groupe())->setListe((new Liste())->setEcole($school));
        $request = Request::create('/api/notes', 'POST', [], [], [], ['CONTENT_TYPE' => 'application/json'], '{"notes":[{"id":1,"note":12}]}');
        $this->expectException(AccessDeniedHttpException::class);
        $this->check($coach, $request, $group);
    }

    /** @dataProvider schoolSelections */
    public function testUserCreationAcceptsSchoolSelections(array $schools): void
    {
        $admin = (new User())->setRoles(['ROLE_ADMIN']);
        $request = Request::create('/api/add-user', 'POST', [], [], [], ['CONTENT_TYPE' => 'application/json'], json_encode(['ecole' => $schools]));
        $this->check($admin, $request, (new Ecole())->setId('1'), count($schools));
    }

    public function schoolSelections(): array
    {
        return ['no school for global admin' => [[]], 'multiple schools' => [['1', '2']]];
    }
}
