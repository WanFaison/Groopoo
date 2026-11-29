<?php

namespace App\Tests\Security;

use App\Entity\User;
use App\Enums\Role;
use App\Repository\UserRepository;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class ApiSecurityTest extends WebTestCase
{
    public function testAnonymousClientsCannotReadOrCreateUsers(): void
    {
        $client = static::createClient();
        $client->request('GET', '/api/lister-users');
        self::assertResponseStatusCodeSame(401);
        $client->jsonRequest('POST', '/api/add-user', ['profil' => 'ADMIN']);
        self::assertResponseStatusCodeSame(401);
        $client->request('GET', '/api/users-import-template');
        self::assertResponseStatusCodeSame(401);
        $client->jsonRequest('POST', '/api/import-users', ['users'=>[]]);
        self::assertResponseStatusCodeSame(401);
        $client->jsonRequest('POST', '/api/reset-user-password', ['user'=>1]);
        self::assertResponseStatusCodeSame(401);
    }

    public function testBulkUserCreationAndTemplateAreRestrictedToGlobalAdmins(): void
    {
        static::createClient();
        $access = static::getContainer()->get('security.access_map');
        foreach ([['/api/import-users','POST'], ['/api/users-import-template','GET'], ['/api/reset-user-password','POST']] as [$path,$method]) {
            [$roles] = $access->getPatterns(\Symfony\Component\HttpFoundation\Request::create($path,$method));
            self::assertSame(['ROLE_ADMIN'],$roles);
        }
    }

    public function testDemandeDeDevisPubliqueEtSuiviReserveAuxAdministrateurs(): void
    {
        static::createClient();
        $access = static::getContainer()->get('security.access_map');
        $roles = fn (string $path, string $method) => $access->getPatterns(\Symfony\Component\HttpFoundation\Request::create($path, $method))[0];
        self::assertSame(['PUBLIC_ACCESS'], $roles('/api/public/devis', 'POST'));
        self::assertSame(['IS_AUTHENTICATED_FULLY'], $roles('/api/public/devis', 'GET'));
        self::assertSame(['PUBLIC_ACCESS'], $roles('/api/public/mot-de-passe-oublie', 'POST'));
        self::assertSame(['ROLE_ADMIN'], $roles('/api/monitoring/devis', 'GET'));
        self::assertSame(['ROLE_ADMIN'], $roles('/api/monitoring/devis-traitee', 'PATCH'));
    }

    public function testLegacyMutationGetIsRejected(): void
    {
        $client = static::createClient();
        $client->request('GET', '/api/liste-delete?liste=1');
        self::assertResponseStatusCodeSame(405);
    }

    /** @dataProvider loginProfiles */
    public function testLoginAcceptsAnEmailAndReturnsAStringRole(Role $role): void
    {
        $client = static::createClient();
        $user = (new User())->setUsername('local-admin')->setEmail('admin@example.test')->setArchived(false)->addRole($role);
        (new \ReflectionProperty(User::class, 'id'))->setValue($user, 1);
        $user->setPassword(password_hash('passer', PASSWORD_BCRYPT));
        $repository = $this->createMock(UserRepository::class);
        $repository->method('findOneBy')->willReturnCallback(static fn (array $criteria) => isset($criteria['email']) ? $user : null);
        static::getContainer()->set(UserRepository::class, $repository);
        // Pas de base en test : aucun rôle n'a de droits personnalisés.
        $roles = $this->createMock(\App\Repository\RolePermissionRepository::class);
        $roles->method('findOneByRole')->willReturn(null);
        static::getContainer()->set(\App\Repository\RolePermissionRepository::class, $roles);
        $jwt = $this->createMock(JWTTokenManagerInterface::class);
        $jwt->method('create')->willReturn('test-jwt');
        static::getContainer()->set('lexik_jwt_authentication.jwt_manager', $jwt);
        $client->jsonRequest('POST', '/api/login', ['username' => 'admin@example.test', 'password' => 'passer']);
        self::assertResponseIsSuccessful();
        $body = json_decode($client->getResponse()->getContent(), true);
        self::assertSame($role->value, $body['user']['role']);
        self::assertSame('test-jwt', $body['token']);
    }
    public function loginProfiles(): array
    {
        return [[Role::ADMIN], [Role::ECOLE_ADMIN], [Role::COACH], [Role::VISITEUR]];
    }

}
