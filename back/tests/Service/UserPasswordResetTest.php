<?php
namespace App\Tests\Service;

use App\Controller\UserController;
use App\Entity\{Ecole, User};
use App\Enums\Role;
use App\Repository\UserRepository;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

final class UserPasswordResetTest extends TestCase
{
    private function controller(UserRepository $repository): UserController
    {
        $controller = (new \ReflectionClass(UserController::class))->newInstanceWithoutConstructor();
        (new \ReflectionProperty($controller,'userRepository'))->setValue($controller,$repository);
        return \App\Tests\Connecte::dans($controller);
    }
    private function request(int $id): Request
    {
        return Request::create('/api/reset-user-password','POST',[],[],[],['CONTENT_TYPE'=>'application/json'],json_encode(['user'=>$id]));
    }
    public function testResetChangesOnlyThePasswordAndReturnsTheNewCredentials(): void
    {
        $school = new Ecole();
        $user = (new User())->setUsername('ETALL')->setEmail('tall@example.test')->setArchived(false)->addRole(Role::COACH)->addEcole($school);
        $oldHash=password_hash('old-password',PASSWORD_BCRYPT,['cost'=>4]); $user->setPassword($oldHash);
        $repository=$this->createMock(UserRepository::class); $repository->method('find')->with(5)->willReturn($user);
        $repository->expects(self::once())->method('addOrUpdate')->with($user);
        $hasher=$this->createMock(UserPasswordHasherInterface::class);
        $hasher->expects(self::once())->method('hashPassword')->willReturnCallback(static fn ($target,$password) => password_hash($password,PASSWORD_BCRYPT,['cost'=>4]));
        $response=$this->controller($repository)->resetPassword($this->request(5),$hasher);
        $body=json_decode($response->getContent(),true);
        self::assertSame('ETALL',$body['data']['username']);
        self::assertMatchesRegularExpression('/^[a-f0-9]{20}$/',$body['data']['initialPassword']);
        self::assertTrue(password_verify($body['data']['initialPassword'],$user->getPassword()));
        self::assertFalse(password_verify('old-password',$user->getPassword()));
        self::assertSame([Role::COACH->value],$user->getRoles());
        self::assertTrue($user->getEcoles()->contains($school)); self::assertFalse($user->isArchived());
        self::assertSame('tall@example.test',$user->getEmail());
        self::assertStringContainsString('no-store',$response->headers->get('Cache-Control'));
    }
    public function testArchivedAccountIsNotResetOrReactivated(): void
    {
        $user=(new User())->setArchived(true)->setPassword('old-hash');
        $repository=$this->createMock(UserRepository::class); $repository->method('find')->willReturn($user);
        $repository->expects(self::never())->method('addOrUpdate');
        $hasher=$this->createMock(UserPasswordHasherInterface::class); $hasher->expects(self::never())->method('hashPassword');
        $this->expectException(\InvalidArgumentException::class);
        $this->controller($repository)->resetPassword($this->request(5),$hasher);
    }
    public function testMissingAccountCannotBeReset(): void
    {
        $repository=$this->createMock(UserRepository::class); $repository->method('find')->willReturn(null);
        $repository->expects(self::never())->method('addOrUpdate');
        $hasher=$this->createMock(UserPasswordHasherInterface::class); $hasher->expects(self::never())->method('hashPassword');
        $this->expectException(NotFoundHttpException::class);
        $this->controller($repository)->resetPassword($this->request(999),$hasher);
    }
}
