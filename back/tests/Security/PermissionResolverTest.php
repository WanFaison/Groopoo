<?php

namespace App\Tests\Security;

use App\Entity\{RolePermission, User};
use App\Enums\{Permission, Role};
use App\Repository\RolePermissionRepository;
use App\Service\PermissionResolver;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class PermissionResolverTest extends TestCase
{
    private function resolver(array $configs = [], ?EntityManagerInterface $em = null): PermissionResolver
    {
        $repo = $this->createMock(RolePermissionRepository::class);
        $repo->method('findOneByRole')->willReturnCallback(static fn (string $role) => $configs[$role] ?? null);
        return new PermissionResolver($repo, $em);
    }

    public function testRoleSettingsApplyToEveryAccountOfTheRole(): void
    {
        $coachConfig = (new RolePermission('ROLE_COACH'))->setPermissions(['NOTES', 'ETUDIANTS_TRANSFERER']);
        $resolver = $this->resolver(['ROLE_COACH' => $coachConfig]);
        $coach = (new User())->setRoles(['ROLE_COACH']);
        self::assertSame([Permission::ETUDIANTS_TRANSFERER, Permission::NOTES], $resolver->permissionsOf($coach));
        self::assertTrue($resolver->has($coach, Permission::ETUDIANTS_TRANSFERER));
        self::assertFalse($resolver->has($coach, Permission::ABSENCES), 'le réglage du rôle remplace les droits d’origine');
    }

    public function testUserExceptionWinsOverTheRoleAndAdminKeepsEverything(): void
    {
        $resolver = $this->resolver(['ROLE_COACH' => (new RolePermission('ROLE_COACH'))->setPermissions(['NOTES'])]);
        $exception = (new User())->setRoles(['ROLE_COACH'])->setPermissions([Permission::ABSENCES]);
        self::assertSame([Permission::ABSENCES], $resolver->permissionsOf($exception));
        self::assertSame(Permission::cases(), $resolver->permissionsOf((new User())->setRoles(['ROLE_ADMIN'])));
    }

    public function testWithoutRoleSettingsTheOriginalDefaultsApply(): void
    {
        $resolver = $this->resolver();
        self::assertSame([Permission::ABSENCES, Permission::NOTES, Permission::FINALISTES], $resolver->permissionsOf((new User())->setRoles(['ROLE_COACH'])));
        self::assertTrue($resolver->has((new User())->setRoles(['ROLE_ECOLE_ADMIN']), Permission::ETUDIANTS_TRANSFERER));
        self::assertSame([], $resolver->permissionsOf((new User())->setRoles(['ROLE_VISITEUR'])));
    }

    public function testSavingAndResettingARole(): void
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $em->expects(self::once())->method('persist')->with(self::isInstanceOf(RolePermission::class));
        $em->expects(self::exactly(2))->method('flush');
        $resolver = $this->resolver([], $em);
        $resolver->setRoleDefaults(Role::VISITEUR, [Permission::NOTES]);
        self::assertTrue($resolver->isRoleCustomized(Role::VISITEUR));
        self::assertSame([Permission::NOTES], $resolver->roleDefaults(Role::VISITEUR));
        $resolver->setRoleDefaults(Role::VISITEUR, null);
        self::assertFalse($resolver->isRoleCustomized(Role::VISITEUR));
        $this->expectException(\InvalidArgumentException::class);
        $resolver->setRoleDefaults(Role::ADMIN, []);
    }

    public function testTransferIsASeparatePermission(): void
    {
        self::assertSame(Permission::ETUDIANTS_TRANSFERER, Permission::forRoute('api_etudiant_transfer'));
        self::assertSame(Permission::GROUPES_MODIFIER, Permission::forRoute('api_etudiant_delete'));
    }
}
