<?php

namespace App\Service;

use App\Entity\RolePermission;
use App\Entity\User;
use App\Enums\Permission;
use App\Enums\Role;
use App\Repository\RolePermissionRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Droits effectifs d'un compte, dans cet ordre :
 * 1. administrateur : tout ;
 * 2. exception réglée pour l'utilisateur (onglet « Par utilisateur ») ;
 * 3. droits réglés pour son rôle (onglet « Par rôle ») ;
 * 4. droits d'origine du rôle (Permission::defaultsFor).
 */
class PermissionResolver
{
    /** Rôles réglables, du plus large au plus restreint (un compte à plusieurs rôles prend le premier). */
    public const ROLES = [Role::ECOLE_ADMIN, Role::COACH, Role::VISITEUR];

    /** @var array<string, ?RolePermission> */
    private array $cache = [];

    public function __construct(private RolePermissionRepository $repository, private ?EntityManagerInterface $em = null) {}

    /** @return list<Permission> */
    public function permissionsOf(User $user): array
    {
        if ($user->isGlobalAdmin()) {
            return Permission::cases();
        }
        $stored = $user->getStoredPermissionCodes();
        if ($stored !== null) {
            return Permission::fromCodes($stored);
        }
        $role = self::primaryRole($user->getRoles());
        return $role ? $this->roleDefaults($role) : [];
    }

    /** @return list<string> */
    public function codesOf(User $user): array
    {
        return array_map(static fn (Permission $p) => $p->value, $this->permissionsOf($user));
    }

    public function has(User $user, Permission $permission): bool
    {
        return in_array($permission, $this->permissionsOf($user), true);
    }

    /** @return list<Permission> droits appliqués à tous les comptes du rôle */
    public function roleDefaults(Role $role): array
    {
        $config = $this->config($role);
        return $config ? Permission::fromCodes($config->getPermissions()) : Permission::defaultsFor([$role->value]);
    }

    public function isRoleCustomized(Role $role): bool
    {
        return $this->config($role) !== null;
    }

    /** @param list<Permission>|null $permissions null : retour aux droits d'origine du rôle */
    public function setRoleDefaults(Role $role, ?array $permissions): void
    {
        if (!in_array($role, self::ROLES, true) || !$this->em) {
            throw new \InvalidArgumentException('Rôle non réglable.');
        }
        $config = $this->config($role);
        if ($permissions === null) {
            if ($config) $this->em->remove($config);
            $this->cache[$role->value] = null;
        } else {
            $config ??= new RolePermission($role->value);
            $config->setPermissions(array_map(static fn (Permission $p) => $p->value, Permission::fromCodes(array_map(static fn (Permission $p) => $p->value, $permissions))));
            $this->em->persist($config);
            $this->cache[$role->value] = $config;
        }
        $this->em->flush();
    }

    /** @param list<string> $roles */
    public static function primaryRole(array $roles): ?Role
    {
        foreach (self::ROLES as $role) {
            if (in_array($role->value, $roles, true)) return $role;
        }
        return null;
    }

    private function config(Role $role): ?RolePermission
    {
        if (!array_key_exists($role->value, $this->cache)) {
            try {
                $this->cache[$role->value] = $this->repository->findOneByRole($role->value);
            } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
                // Table pas encore créée (SQL de mise à jour non exécuté) : droits d'origine plutôt qu'une panne générale.
                $this->cache[$role->value] = null;
            }
        }
        return $this->cache[$role->value];
    }
}
