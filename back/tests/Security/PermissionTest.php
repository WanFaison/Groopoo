<?php

namespace App\Tests\Security;

use App\Entity\User;
use App\Enums\Permission;
use App\EventSubscriber\PermissionSubscriber;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\HttpKernelInterface;
use Symfony\Component\Security\Core\Authentication\Token\Storage\TokenStorage;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;

final class PermissionTest extends TestCase
{
    private function check(User $user, string $route, string $method = 'POST'): void
    {
        $this->checkRequest($user, Request::create('/api/x', $method), $route);
    }

    private function checkRequest(User $user, Request $request, string $route): void
    {
        $tokens = new TokenStorage();
        $tokens->setToken(new UsernamePasswordToken($user, 'api', $user->getRoles()));
        $request->attributes->set('_route', $route);
        $event = new ControllerEvent($this->createMock(HttpKernelInterface::class), static fn () => null, $request, HttpKernelInterface::MAIN_REQUEST);
        (new PermissionSubscriber($tokens))->check($event);
    }

    public function testRoleDefaultsKeepExistingAccess(): void
    {
        self::assertSame(Permission::cases(), (new User())->setRoles(['ROLE_ECOLE_ADMIN'])->getPermissions());
        self::assertSame([Permission::ABSENCES, Permission::POINTAGE, Permission::ROTATION, Permission::NOTES, Permission::FINALISTES], (new User())->setRoles(['ROLE_COACH'])->getPermissions());
        self::assertSame([], (new User())->setRoles(['ROLE_VISITEUR'])->getPermissions());
    }

    public function testAdminAlwaysHasEveryPermission(): void
    {
        $admin = (new User())->setRoles(['ROLE_ADMIN'])->setPermissions([]);
        self::assertSame(Permission::cases(), $admin->getPermissions());
        $this->check($admin, 'api_create_groupe');
        $this->addToAssertionCount(1);
    }

    public function testGrantedPermissionOpensTheRoute(): void
    {
        $coach = (new User())->setRoles(['ROLE_COACH'])->setPermissions([Permission::COACHS_AFFECTER]);
        $this->check($coach, 'api_assign_coach');
        $this->addToAssertionCount(1);
    }

    public function testRenamingNeedsItsOwnPermission(): void
    {
        $resp = (new User())->setRoles(['ROLE_ECOLE_ADMIN'])->setPermissions([Permission::LISTES_ARCHIVER]);
        $this->expectException(AccessDeniedHttpException::class);
        $this->checkRequest($resp, \Symfony\Component\HttpFoundation\Request::create('/api/liste-modif?liste=1&keyword=Autre', 'PATCH'), 'api_liste_modif');
    }

    public function testRevokedPermissionClosesTheRoute(): void
    {
        $coach = (new User())->setRoles(['ROLE_COACH'])->setPermissions([Permission::ABSENCES]);
        $this->expectException(AccessDeniedHttpException::class);
        $this->check($coach, 'app_notes');
    }

    public function testSchoolAdminCanBeRestricted(): void
    {
        $manager = (new User())->setRoles(['ROLE_ECOLE_ADMIN'])->setPermissions([Permission::NOTES]);
        $this->expectException(AccessDeniedHttpException::class);
        $this->check($manager, 'api_liste_delete', 'DELETE');
    }

    public function testResetRestoresRoleDefaults(): void
    {
        $coach = (new User())->setRoles(['ROLE_COACH'])->setPermissions([])->setPermissions(null);
        self::assertFalse($coach->hasCustomPermissions());
        self::assertTrue($coach->hasPermission(Permission::NOTES));
    }

    public function testUnmappedWritesStayReservedToManagers(): void
    {
        $coach = (new User())->setRoles(['ROLE_COACH'])->setPermissions(Permission::cases());
        $this->check($coach, 'api_modif_user');
        $this->check($coach, 'api_liste_export', 'GET');
        $this->expectException(AccessDeniedHttpException::class);
        $this->check($coach, 'api_add_salle');
    }

    public function testStoredPermissionsAreDeduplicatedInCatalogueOrder(): void
    {
        $user = (new User())->setRoles(['ROLE_COACH'])->setPermissions([Permission::NOTES, Permission::ABSENCES, Permission::NOTES]);
        self::assertSame(['ABSENCES', 'NOTES'], $user->getPermissionCodes());
    }
}
