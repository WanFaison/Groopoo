<?php

namespace App\Tests\Security;

use App\Enums\Permission;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/** Une faute de frappe dans un nom de route laisserait une action sans contrôle de permission. */
final class PermissionRoutesTest extends KernelTestCase
{
    public function testEveryPermissionRouteExists(): void
    {
        self::bootKernel();
        $routes = static::getContainer()->get('router')->getRouteCollection();
        foreach (Permission::cases() as $permission) {
            foreach ($permission->routes() as $name) {
                self::assertNotNull($routes->get($name), $permission->value.' : route inconnue '.$name);
            }
        }
    }

    public function testPermissionAdministrationIsReservedToGlobalAdmins(): void
    {
        self::bootKernel();
        $access = static::getContainer()->get('security.access_map');
        foreach ([['/api/permissions-catalogue', 'GET'], ['/api/user-permissions', 'GET'], ['/api/user-permissions', 'PUT']] as [$path, $method]) {
            [$roles] = $access->getPatterns(\Symfony\Component\HttpFoundation\Request::create($path, $method));
            self::assertSame(['ROLE_ADMIN'], $roles);
        }
    }
}
