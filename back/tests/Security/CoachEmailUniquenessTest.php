<?php

namespace App\Tests\Security;

use App\Controller\UserController;
use App\Entity\User;
use App\Repository\EcoleRepository;
use App\Repository\UserRepository;
use App\Service\UserService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Request;

/** Un email = un compte : la modification d'un coach ne peut pas reprendre l'email d'un autre compte. */
final class CoachEmailUniquenessTest extends KernelTestCase
{
    private function coach(int $id, string $email): User
    {
        $user = (new User())->setUsername('u'.$id)->setNom('N')->setPrenom('P')->setEmail($email)->setArchived(false)->setRoles(['ROLE_COACH']);
        (new \ReflectionProperty(User::class, 'id'))->setValue($user, $id);
        return $user;
    }

    private function update(UserRepository $users, array $payload)
    {
        $controller = \App\Tests\Connecte::dans(new UserController($this->createMock(EntityManagerInterface::class), $this->createMock(UserService::class), $users, $this->createMock(EcoleRepository::class)));
        return $controller->updateCoach(Request::create('/api/coach-update', 'PATCH', [], [], [], ['CONTENT_TYPE' => 'application/json'], json_encode($payload)));
    }

    public function testEmailOfAnotherAccountIsRefusedAndNothingIsSaved(): void
    {
        $coach = $this->coach(1, 'coach@example.test');
        $other = $this->coach(2, 'autre@example.test');
        $users = $this->createMock(UserRepository::class);
        $users->method('find')->willReturn($coach);
        $users->method('findOneBy')->willReturn($other);
        $users->expects(self::never())->method('addOrUpdate');
        $response = $this->update($users, ['id' => 1, 'nom' => 'N', 'prenom' => 'P', 'email' => ' AUTRE@example.test ']);
        self::assertSame(409, $response->getStatusCode());
        self::assertSame('coach@example.test', $coach->getEmail(), 'compte inchangé');
    }

    public function testKeepingItsOwnEmailIsAllowedAndStoredLowercase(): void
    {
        $coach = $this->coach(1, 'coach@example.test');
        $users = $this->createMock(UserRepository::class);
        $users->method('find')->willReturn($coach);
        $users->method('findOneBy')->willReturn($coach);
        $users->expects(self::once())->method('addOrUpdate');
        $response = $this->update($users, ['id' => 1, 'nom' => 'NDINGA', 'prenom' => 'Christ', 'email' => 'Coach@Example.test', 'telephone' => '771234567']);
        self::assertSame(200, $response->getStatusCode());
        self::assertSame('coach@example.test', $coach->getEmail());
        self::assertSame('771234567', $coach->getTelephone());
    }

    private function adminUpdate(UserRepository $users, array $schools, array $payload)
    {
        $ecoles = $this->createMock(EcoleRepository::class);
        $ecoles->method('find')->willReturnCallback(static fn (int $id) => $schools[$id] ?? null);
        $controller = \App\Tests\Connecte::dans(new UserController($this->createMock(EntityManagerInterface::class), $this->createMock(UserService::class), $users, $ecoles));
        return $controller->adminUpdateUser(Request::create('/api/user-update', 'PATCH', [], [], [], ['CONTENT_TYPE' => 'application/json'], json_encode($payload)));
    }

    public function testAdminMovesAUserToOtherOrganisations(): void
    {
        $old = (new \App\Entity\Ecole())->setLibelle('Ancienne')->setId('5');
        $ism = (new \App\Entity\Ecole())->setLibelle('Groupe ISM')->setId('6');
        $online = (new \App\Entity\Ecole())->setLibelle('ISM online')->setId('7');
        $coach = $this->coach(1, 'coach@example.test')->addEcole($old);
        $users = $this->createMock(UserRepository::class);
        $users->method('find')->willReturn($coach);
        $users->method('findOneBy')->willReturn(null);
        $users->expects(self::once())->method('addOrUpdate');
        $response = $this->adminUpdate($users, [5 => $old, 6 => $ism, 7 => $online],
            ['id' => 1, 'nom' => 'N', 'prenom' => 'P', 'email' => 'coach@example.test', 'ecoles' => [6, 7, 6]]);
        self::assertSame(200, $response->getStatusCode());
        self::assertSame([$ism, $online], array_values($coach->getEcoles()->toArray()));
    }

    public function testACoachMustKeepAtLeastOneOrganisation(): void
    {
        $users = $this->createMock(UserRepository::class);
        $users->method('find')->willReturn($this->coach(1, 'coach@example.test'));
        $users->expects(self::never())->method('addOrUpdate');
        $this->expectExceptionMessage('au moins une organisation');
        $this->adminUpdate($users, [], ['id' => 1, 'nom' => 'N', 'prenom' => 'P', 'email' => 'coach@example.test', 'ecoles' => []]);
    }

    public function testAdminUpdateRefusesTheEmailOfAnotherAccount(): void
    {
        $ism = (new \App\Entity\Ecole())->setLibelle('Groupe ISM')->setId('6');
        $coach = $this->coach(1, 'coach@example.test')->addEcole($ism);
        $users = $this->createMock(UserRepository::class);
        $users->method('find')->willReturn($coach);
        $users->method('findOneBy')->willReturn($this->coach(2, 'autre@example.test'));
        $users->expects(self::never())->method('addOrUpdate');
        $response = $this->adminUpdate($users, [6 => $ism], ['id' => 1, 'nom' => 'X', 'prenom' => 'Y', 'email' => 'autre@example.test', 'ecoles' => [6]]);
        self::assertSame(409, $response->getStatusCode());
        self::assertSame('N', $coach->getNom(), 'rien n’est modifié');
    }

    /** Comptes : plus réservés à l'administrateur au pare-feu, le contrôleur vérifie le périmètre (Perimetre). */
    public function testCompteRoutesOuvertesAuxResponsablesAvecControleDuPerimetre(): void
    {
        self::bootKernel();
        foreach ([['/api/coach-update', 'PATCH'], ['/api/user-update', 'PATCH'], ['/api/user-details', 'GET'], ['/api/reset-user-password', 'POST']] as [$path, $method]) {
            [$roles] = static::getContainer()->get('security.access_map')->getPatterns(Request::create($path, $method));
            self::assertSame(['IS_AUTHENTICATED_FULLY'], $roles, $path);
        }
    }
}
