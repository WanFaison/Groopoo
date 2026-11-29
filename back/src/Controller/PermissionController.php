<?php

namespace App\Controller;

use App\Controller\Dto\RestResponse;
use App\Entity\User;
use App\Enums\Permission;
use App\Enums\Role;
use App\Repository\UserRepository;
use App\Service\PermissionResolver;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[IsGranted('ROLE_ADMIN')]
class PermissionController extends AbstractController
{
    public const LIBELLES = [
        'ROLE_ADMIN' => 'Administrateur', 'ROLE_ECOLE_ADMIN' => 'Responsable d’école',
        'ROLE_COACH' => 'Coach', 'ROLE_VISITEUR' => 'Visiteur',
    ];

    public function __construct(
        private UserRepository $userRepository,
        private PermissionResolver $resolver,
        private \App\Service\RolePersoService $rolesPerso,
        private \App\Repository\RolePersoRepository $rolePersoRepository,
    ) {}

    #[Route('/api/permissions-catalogue', name: 'api_permissions_catalogue', methods: ['GET'])]
    public function catalogue(): JsonResponse
    {
        $permissions = array_map(static fn (Permission $p) => [
            'code' => $p->value, 'label' => $p->label(), 'groupe' => $p->groupe(),
        ], Permission::cases());
        $defaults = [];
        foreach (PermissionResolver::ROLES as $role) {
            $defaults[$role->value] = self::codes($this->resolver->roleDefaults($role));
        }
        foreach ($this->rolePersoRepository->tous() as $perso) {
            $defaults[$perso->getCode()] = self::codes($this->resolver->persoDefaults($perso->getCode()));
        }
        return new JsonResponse(['results' => ['permissions' => $permissions, 'defaults' => $defaults], 'status' => JsonResponse::HTTP_OK]);
    }

    /** Droits de chaque rôle réglable, avec le nombre de comptes qui ont une exception. */
    #[Route('/api/role-permissions', name: 'api_role_permissions', methods: ['GET'])]
    public function roles(): JsonResponse
    {
        $exceptions = [];
        foreach ($this->userRepository->findAll() as $user) {
            $role = PermissionResolver::primaryRole($user->getRoles())?->value ?? PermissionResolver::rolePerso($user->getRoles());
            if ($role && !$user->isGlobalAdmin() && $user->getStoredPermissionCodes() !== null && !$user->isArchived()) {
                $exceptions[$role] = ($exceptions[$role] ?? 0) + 1;
            }
        }
        $results = array_map(fn (Role $role) => $this->describeRole($role, $exceptions[$role->value] ?? 0), PermissionResolver::ROLES);
        foreach ($this->rolePersoRepository->tous() as $perso) {
            $results[] = $this->describePerso($perso, $exceptions[$perso->getCode()] ?? 0);
        }
        return new JsonResponse(['results' => $results, 'status' => JsonResponse::HTTP_OK]);
    }

    /** Droits de tous les comptes d'un rôle ; permissions = null rétablit les droits d'origine. */
    #[Route('/api/role-permissions', name: 'api_role_permissions_update', methods: ['PUT'])]
    public function updateRole(Request $request): JsonResponse
    {
        $data = $request->toArray();
        if (\App\Entity\RolePerso::estCode($data['role'] ?? null)) {
            $perso = $this->rolesPerso->trouver($data['role']);
            $codes = $data['permissions'] ?? null;
            // null : retour aux droits du rôle de départ.
            $this->resolver->setPersoDefaults($perso->getCode(), $codes === null ? $this->rolesPerso->origine($perso) : self::parse($codes));
            return RestResponse::requestResponse('Droits du rôle enregistrés', $this->describePerso($perso), JsonResponse::HTTP_OK);
        }
        $role = is_string($data['role'] ?? null) ? Role::tryFrom($data['role']) : null;
        if (!$role || !in_array($role, PermissionResolver::ROLES, true)) {
            throw new \InvalidArgumentException('Rôle non réglable.');
        }
        $codes = $data['permissions'] ?? null;
        $this->resolver->setRoleDefaults($role, $codes === null ? null : self::parse($codes));
        return RestResponse::requestResponse('Droits du rôle enregistrés', $this->describeRole($role), JsonResponse::HTTP_OK);
    }

    /** « Nouveau rôle » : nom, description, rôle de départ (ROLE_ECOLE_ADMIN, ROLE_COACH, ROLE_VISITEUR ou null). */
    #[Route('/api/roles-perso', name: 'api_role_perso_creer', methods: ['POST'])]
    public function creerRole(Request $request): JsonResponse
    {
        $d = $request->toArray();
        $role = $this->rolesPerso->creer($d['libelle'] ?? null, $d['description'] ?? null, $d['modele'] ?? null);
        return RestResponse::requestResponse('Rôle « '.$role->getLibelle().' » créé', $this->describePerso($role), JsonResponse::HTTP_CREATED);
    }

    #[Route('/api/roles-perso', name: 'api_role_perso_modifier', methods: ['PATCH'])]
    public function modifierRole(Request $request): JsonResponse
    {
        $d = $request->toArray();
        $role = $this->rolesPerso->modifier($this->rolesPerso->trouver($d['code'] ?? null), $d['libelle'] ?? null, $d['description'] ?? null);
        return RestResponse::requestResponse('Rôle renommé', $this->describePerso($role), JsonResponse::HTTP_OK);
    }

    #[Route('/api/roles-perso-dupliquer', name: 'api_role_perso_dupliquer', methods: ['POST'])]
    public function dupliquerRole(Request $request): JsonResponse
    {
        $copie = $this->rolesPerso->dupliquer($this->rolesPerso->trouver($request->toArray()['code'] ?? null));
        return RestResponse::requestResponse('Rôle « '.$copie->getLibelle().' » créé', $this->describePerso($copie), JsonResponse::HTTP_CREATED);
    }

    #[Route('/api/roles-perso', name: 'api_role_perso_supprimer', methods: ['DELETE'])]
    public function supprimerRole(Request $request): JsonResponse
    {
        $role = $this->rolesPerso->trouver($request->query->getString('code'));
        $libelle = $role->getLibelle();
        $this->rolesPerso->supprimer($role);
        return RestResponse::requestResponse('Rôle « '.$libelle.' » supprimé', 0, JsonResponse::HTTP_OK);
    }

    #[Route('/api/user-permissions', name: 'api_user_permissions', methods: ['GET'])]
    public function show(Request $request): JsonResponse
    {
        return new JsonResponse(['results' => $this->describe($this->findUser($request->query->get('user'))), 'status' => JsonResponse::HTTP_OK]);
    }

    #[Route('/api/user-permissions', name: 'api_user_permissions_update', methods: ['PUT'])]
    public function update(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $user = $this->findUser($data['user'] ?? null);
        if ($user->isGlobalAdmin()) {
            throw new \InvalidArgumentException('Un administrateur dispose déjà de toutes les permissions');
        }
        $codes = $data['permissions'] ?? null;
        $user->setPermissions($codes === null ? null : self::parse($codes));
        $this->userRepository->addOrUpdate($user);
        return RestResponse::requestResponse('Permissions enregistrées', $this->describe($user), JsonResponse::HTTP_OK);
    }

    /** @return list<Permission> */
    private static function parse(mixed $codes): array
    {
        if (!is_array($codes)) {
            throw new \InvalidArgumentException('Liste de permissions invalide');
        }
        $permissions = [];
        foreach ($codes as $code) {
            $permission = is_string($code) ? Permission::tryFrom($code) : null;
            if (!$permission) {
                throw new \InvalidArgumentException('Permission inconnue');
            }
            $permissions[] = $permission;
        }
        return $permissions;
    }

    /** @param list<Permission> $permissions */
    private static function codes(array $permissions): array
    {
        return array_map(static fn (Permission $p) => $p->value, $permissions);
    }

    private function findUser(mixed $id): User
    {
        $id = filter_var($id, FILTER_VALIDATE_INT);
        if (!$id || $id < 1) {
            throw new \InvalidArgumentException('Identifiant utilisateur invalide');
        }
        return $this->userRepository->find($id) ?? throw $this->createNotFoundException('Utilisateur introuvable');
    }

    private function describePerso(\App\Entity\RolePerso $role, int $exceptions = 0): array
    {
        $permissions = self::codes($this->resolver->persoDefaults($role->getCode()));
        $origine = self::codes($this->rolesPerso->origine($role));
        return [
            'role' => $role->getCode(),
            'libelle' => $role->getLibelle(),
            'description' => $role->getDescription(),
            'modele' => $role->getModele(),
            'perso' => true,
            'utilisateurs' => $this->rolesPerso->nbUtilisateurs($role->getCode()),
            'personnalise' => $permissions != $origine,
            'permissions' => $permissions,
            'origine' => $origine,
            'exceptions' => $exceptions,
        ];
    }

    private function describeRole(Role $role, int $exceptions = 0): array
    {
        return [
            'libelle' => self::LIBELLES[$role->value],
            'perso' => false,
            'utilisateurs' => $this->rolesPerso->nbUtilisateurs($role->value),
            'role' => $role->value,
            'personnalise' => $this->resolver->isRoleCustomized($role),
            'permissions' => self::codes($this->resolver->roleDefaults($role)),
            'origine' => self::codes(Permission::defaultsFor([$role->value])),
            'exceptions' => $exceptions,
        ];
    }

    private function describe(User $user): array
    {
        return [
            'id' => $user->getId(),
            'username' => $user->getUsername(),
            'noms' => trim(($user->getPrenom() ?? '').' '.($user->getNom() ?? '')),
            'email' => $user->getEmail(),
            'role' => $user->getRoles()[0] ?? null,
            'admin' => $user->isGlobalAdmin(),
            'personnalise' => $user->hasCustomPermissions(),
            'permissions' => $this->resolver->codesOf($user),
        ];
    }
}
