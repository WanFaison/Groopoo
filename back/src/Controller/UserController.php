<?php

namespace App\Controller;

use App\Controller\Dto\RestResponse;
use App\Repository\EcoleRepository;
use App\Repository\UserRepository;
use App\Controller\Dto\Response\ProfileResponseDto;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use App\Controller\Dto\Response\UserResponseDto;
use App\Entity\User;
use App\Enums\Role;
use App\Repository\ProfileRepository;
use App\Service\UserService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Security\Http\Attribute\IsGranted;

class UserController extends AbstractController
{
    private $entityManager;
    private $userService;
    private $userRepository;
    private $ecoleRepository;
    public function __construct(EntityManagerInterface $entityManager, UserService $userService, UserRepository $userRepository, EcoleRepository $ecoleRepository, private ?\App\Repository\RolePersoRepository $rolePersoRepository = null)
    {
        $this->entityManager = $entityManager;
        $this->ecoleRepository = $ecoleRepository;
        $this->userService = $userService;
        $this->userRepository = $userRepository;
    }

    #[Route('/api/lister-users', name: 'api_users', methods: ['GET'])]
    public function listerUsers(Request $request): JsonResponse
    {
        $page = $request->query->getInt('page', 0);
        $limit = $request->query->getInt('limit', 10);
        $keyword = $request->query->getString('keyword', '');
        $role = $request->query->getString('role', '');
        $ecole = $request->query->getInt('ecole', 0);
        $arch = $request->query->getBoolean('arch', false);

        $acteur = $this->getUser();
        $rolesParmi = null;
        if (!\App\Service\Perimetre::estAdmin($acteur)) {
            \App\Service\Perimetre::exiger(\App\Service\Perimetre::estResponsable($acteur));
            // Responsable : ses organisations, comptes coach et visiteur seulement.
            $siennes = \App\Service\Perimetre::ecoleIds($acteur);
            if (!in_array($ecole, $siennes, true)) $ecole = $siennes[0] ?? -1;
            $rolesParmi = array_map(static fn (Role $r) => $r->value, \App\Service\Perimetre::PROFILS_GERABLES);
        }
        $users = $this->userRepository->findAllPaginated($page, $limit, $keyword, $role, $ecole, $arch, $rolesParmi);
        $results = $this->userService->userListeDto($users);

        $totalItems = $users->count();
        $totalPages = ceil($totalItems / $limit);

        return RestResponse::paginateResponse($results, $page, $totalItems, $totalPages, JsonResponse::HTTP_OK);
    }

    #[Route('/api/add-user', name: 'api_add_user', methods: ['POST'])]
    public function addUser(Request $request): JsonResponse
    {
        $data = $request->toArray();
        foreach (['nom', 'prenom', 'email', 'profil'] as $field) {
            if (!isset($data[$field]) || !is_string($data[$field]) || trim($data[$field]) === '') {
                throw new \InvalidArgumentException('Champ requis : '.$field);
            }
        }
        $email = mb_strtolower(trim($data['email']));
        // Profil : nom d'un rôle standard (COACH, ECOLE_ADMIN…) ou code d'un rôle personnalisé.
        $perso = $this->rolePerso($data['profil']);
        $role = $perso ? null : Role::fromName($data['profil']);
        $telephone = $data['telephone'] ?? '';
        if (!is_string($telephone) || mb_strlen(trim($telephone)) > 20) {
            throw new \InvalidArgumentException('Téléphone invalide (20 caractères maximum)');
        }
        $acteur = $this->getUser();
        if (!\App\Service\Perimetre::estAdmin($acteur)) {
            // Responsable d'école : comptes coach ou visiteur, dans ses organisations seulement.
            \App\Service\Perimetre::exiger(\App\Service\Perimetre::estResponsable($acteur));
            if ($perso || !in_array($role, \App\Service\Perimetre::PROFILS_GERABLES, true)) {
                throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Vous pouvez créer des comptes coach ou visiteur.');
            }
            $demandees = is_array($data['ecole'] ?? null) && $data['ecole'] ? $data['ecole'] : [\App\Service\Perimetre::ecoleIds($acteur)[0] ?? 0];
            foreach ($demandees as $id) {
                if (!in_array((int) $id, \App\Service\Perimetre::ecoleIds($acteur), true)) {
                    throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Cette organisation n’est pas la vôtre.');
                }
            }
            $data['ecole'] = array_map('intval', $demandees);
        }
        if ($role && in_array($role, [Role::ADMIN, Role::PRE_ADMIN], true) && !$this->isGranted('ROLE_ADMIN')) {
            throw $this->createAccessDeniedException('Seul un administrateur peut créer un compte administrateur.');
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 60 || (!$role && !$perso)) {
            throw new \InvalidArgumentException('Email ou profil invalide');
        }
        if ($this->userRepository->findOneBy(['email' => $email])) {
            return new JsonResponse(['error' => 'Cet email existe déjà'], 409);
        }
        $ecoles = $data['ecole'] ?? [];
        if (!is_array($ecoles) || (($perso || in_array($role, [Role::ECOLE_ADMIN, Role::COACH], true)) && !$ecoles)) {
            throw new \InvalidArgumentException('Sélectionnez au moins une école');
        }
        $password = bin2hex(random_bytes(10));
        $user = $this->userRepository->createUser($password, $email, trim($data['nom']), trim($data['prenom']));
        $user->setArchived(false);
        $perso ? $user->setRoles([$perso]) : $user->addRole($role);
        if (trim($telephone) !== '') {
            $user->setTelephone(trim($telephone));
        }
        foreach ($ecoles as $id) {
            $ecole = $this->ecoleRepository->find($id);
            if (!$ecole) {
                throw new \InvalidArgumentException('École introuvable');
            }
            $user->addEcole($ecole);
        }
        $this->userRepository->addOrUpdate($user);
        return RestResponse::requestResponse('Utilisateur créé', [
            'username' => $user->getUsername(),
            'initialPassword' => $password,
        ], JsonResponse::HTTP_CREATED);
    }

    #[Route('/api/reset-user-password', name: 'api_reset_user_password', methods: ['POST'])]
    public function resetPassword(Request $request, UserPasswordHasherInterface $passwordHasher): JsonResponse
    {
        $id = filter_var($request->toArray()['user'] ?? null, FILTER_VALIDATE_INT);
        if (!$id || $id < 1) throw new \InvalidArgumentException('Identifiant utilisateur invalide.');
        $user = $this->userRepository->find($id);
        if (!$user) throw $this->createNotFoundException('Utilisateur introuvable.');
        $this->exigerGerable($user);
        if ($user->isArchived()) throw new \InvalidArgumentException('Réactivez ce compte avant de réinitialiser son mot de passe.');
        $password = bin2hex(random_bytes(10));
        $user->setPassword($passwordHasher->hashPassword($user, $password));
        $this->userRepository->addOrUpdate($user);
        $response = RestResponse::requestResponse('Mot de passe réinitialisé.', [
            'username'=>$user->getUsername(), 'email'=>$user->getEmail(), 'initialPassword'=>$password,
        ], JsonResponse::HTTP_OK);
        $response->headers->set('Cache-Control', 'private, no-store');
        return $response;
    }

    #[Route('/api/user-modif', name: 'api_user_modif', methods: ['PATCH'])]
    public function archiveUser(Request $request): JsonResponse
    {
        $userId = $request->query->getInt('user', 0);
        $motif = $request->query->getInt('motif', 0);

        $user = $this->userRepository->find($userId) ?? throw $this->createNotFoundException('Utilisateur introuvable');
        $this->exigerGerable($user);
        if ($motif != 0 && !\App\Service\Perimetre::estAdmin($this->getUser())) {
            throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Seul l’administrateur peut supprimer un compte : archivez-le.');
        }
        if($user && $motif == 0){
            $user->setArchived(!$user->isArchived());
            $this->userRepository->addOrUpdate($user);
        }else{
            $this->userRepository->deleteById($userId);
        }
        
        return RestResponse::requestResponse('User has been updated', 1, JsonResponse::HTTP_OK);
    }

    /** Fiche d'un utilisateur pour le formulaire de modification (administrateurs). */
    #[Route('/api/user-details', name: 'api_user_details', methods: ['GET'])]
    public function userDetails(Request $request): JsonResponse
    {
        $user = $this->userRepository->find($request->query->getInt('user')) ?? throw $this->createNotFoundException('Utilisateur introuvable');
        $this->exigerGerable($user);
        return new JsonResponse(['results' => [
            'id' => $user->getId(), 'username' => $user->getUsername(),
            'nom' => $user->getNom(), 'prenom' => $user->getPrenom(), 'email' => $user->getEmail(),
            'telephone' => $user->getTelephone() === 'xx-xxx-xx-xx' ? '' : $user->getTelephone(),
            'role' => $user->getRoles()[0] ?? null,
            'ecoles' => array_values(array_map(static fn ($e) => $e->getId(), $user->getEcoles()->toArray())),
        ], 'status' => JsonResponse::HTTP_OK]);
    }

    /**
     * Modification d'un utilisateur par un administrateur : identité et organisations.
     * Les organisations envoyées remplacent les anciennes. L'email doit rester unique.
     * Le profil (rôle) n'est pas modifié ici ; les droits se règlent dans « Rôles & permissions ».
     */
    #[Route('/api/user-update', name: 'api_user_update', methods: ['PATCH'])]
    public function adminUpdateUser(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
        $user = $id ? $this->userRepository->find($id) : null;
        if (!$user) {
            throw $this->createNotFoundException('Utilisateur introuvable');
        }
        $this->exigerGerable($user);
        $ids = $data['ecoles'] ?? null;
        if (!is_array($ids)) {
            throw new \InvalidArgumentException('Organisations invalides');
        }
        $ecoles = [];
        foreach (array_unique($ids) as $ecoleId) {
            $ecole = filter_var($ecoleId, FILTER_VALIDATE_INT) ? $this->ecoleRepository->find((int) $ecoleId) : null;
            if (!$ecole) {
                throw new \InvalidArgumentException('Organisation introuvable');
            }
            $ecoles[] = $ecole;
        }
        if (!\App\Service\Perimetre::estAdmin($this->getUser())) {
            foreach ($ecoles as $e) {
                \App\Service\Perimetre::exiger(\App\Service\Perimetre::dansSesEcoles($this->getUser(), $e), 'Cette organisation n’est pas la vôtre.');
            }
            if (isset($data['profil']) && $data['profil'] !== '' && $data['profil'] !== ($user->getRoles()[0] ?? null)) {
                throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Seul l’administrateur peut changer le profil d’un compte.');
            }
            unset($data['profil']);
        }
        if (isset($data['profil']) && $data['profil'] !== '') {
            $this->changerProfil($user, $data['profil']);
        }
        $roles = $user->getRoles();
        if (!$ecoles && (in_array(Role::ECOLE_ADMIN->value, $roles, true) || in_array(Role::COACH->value, $roles, true) || \App\Service\PermissionResolver::rolePerso($roles))) {
            throw new \InvalidArgumentException('Sélectionnez au moins une organisation pour ce profil');
        }
        if ($conflict = $this->applyIdentity($user, $data)) {
            return $conflict;
        }
        foreach ($user->getEcoles()->toArray() as $old) {
            if (!in_array($old, $ecoles, true)) $user->removeEcole($old);
        }
        foreach ($ecoles as $ecole) {
            $user->addEcole($ecole);
        }
        $this->userRepository->addOrUpdate($user);
        return RestResponse::requestResponse('Utilisateur modifié', $user->getId(), JsonResponse::HTTP_OK);
    }

    /**
     * Modification d'un coach par un administrateur (Base de données > Coachs).
     * L'organisation choisie est ajoutée au coach sans retirer ses autres organisations.
     */
    #[Route('/api/coach-update', name: 'api_coach_update', methods: ['PATCH'])]
    public function updateCoach(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
        $coach = $id ? $this->userRepository->find($id) : null;
        if (!$coach || !in_array(Role::COACH->value, $coach->getRoles(), true)) {
            throw $this->createNotFoundException('Coach introuvable');
        }
        $this->exigerGerable($coach);
        if ($conflict = $this->applyIdentity($coach, $data)) {
            return $conflict;
        }
        $ecoleId = filter_var($data['ecole'] ?? null, FILTER_VALIDATE_INT);
        if ($ecoleId) {
            $ecole = $this->ecoleRepository->find($ecoleId) ?? throw new \InvalidArgumentException('Organisation introuvable');
            \App\Service\Perimetre::exiger(\App\Service\Perimetre::estAdmin($this->getUser()) || \App\Service\Perimetre::dansSesEcoles($this->getUser(), $ecole), 'Cette organisation n’est pas la vôtre.');
            $coach->addEcole($ecole);
        }
        $this->userRepository->addOrUpdate($coach);
        return RestResponse::requestResponse('Coach modifié', $coach->getId(), JsonResponse::HTTP_OK);
    }

    /**
     * Nom, prénom, email et téléphone. Un email déjà utilisé par un autre compte est refusé (409)
     * et l'utilisateur n'est alors pas modifié.
     */
    /** Administrateur : tout compte. Responsable d'école : comptes coach et visiteur de ses organisations. */
    private function exigerGerable(User $cible): void
    {
        $acteur = $this->getUser();
        \App\Service\Perimetre::exiger($acteur instanceof User && \App\Service\Perimetre::compteGerable($acteur, $cible), 'Ce compte n’appartient pas à votre organisation, ou vous ne pouvez pas le gérer.');
    }

    /** Code d'un rôle personnalisé existant, ou null si $profil n'en est pas un. */
    private function rolePerso(mixed $profil): ?string
    {
        if (!\App\Entity\RolePerso::estCode($profil)) {
            return null;
        }
        return $this->rolePersoRepository?->findOneByCode($profil)?->getCode()
            ?? throw new \InvalidArgumentException('Rôle personnalisé introuvable');
    }

    /** Nouveau profil (rôle standard ou personnalisé). On ne change pas son propre profil. */
    private function changerProfil(User $user, mixed $profil): void
    {
        $actuel = $this->getUser();
        $perso = $this->rolePerso($profil);
        $role = $perso ? null : (is_string($profil) ? (Role::fromName($profil) ?? Role::tryFrom($profil)) : null);
        if (!$perso && (!$role || $role === Role::PRE_ADMIN)) {
            throw new \InvalidArgumentException('Profil inconnu');
        }
        if (!$this->isGranted('ROLE_ADMIN')) {
            throw $this->createAccessDeniedException('Seul un administrateur peut changer le profil d’un compte.');
        }
        $nouveau = $perso ?? $role->value;
        if (($user->getRoles()[0] ?? null) === $nouveau) {
            return;
        }
        if ($actuel instanceof User && $actuel->getId() === $user->getId()) {
            throw new \InvalidArgumentException('Vous ne pouvez pas changer votre propre profil.');
        }
        $user->setRoles([$nouveau]);
        // Les exceptions éventuelles portaient sur l'ancien profil.
        $user->setPermissions(null);
    }

    private function applyIdentity(User $user, array $data): ?JsonResponse
    {
        foreach (['nom' => 50, 'prenom' => 50, 'email' => 60] as $field => $max) {
            if (!is_string($data[$field] ?? null) || trim($data[$field]) === '' || mb_strlen(trim($data[$field])) > $max) {
                throw new \InvalidArgumentException('Champ requis ou trop long : '.$field);
            }
        }
        $email = mb_strtolower(trim($data['email']));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new \InvalidArgumentException('Email invalide');
        }
        $other = $this->userRepository->findOneBy(['email' => $email]);
        if ($other && $other->getId() !== $user->getId()) {
            return new JsonResponse(['error' => 'Cet email est déjà utilisé par un autre compte'], 409);
        }
        $telephone = $data['telephone'] ?? '';
        if (!is_string($telephone) || mb_strlen(trim($telephone)) > 20) {
            throw new \InvalidArgumentException('Téléphone invalide (20 caractères maximum)');
        }
        $user->setNom(trim($data['nom']))->setPrenom(trim($data['prenom']))->setEmail($email)
            ->setTelephone(trim($telephone) !== '' ? trim($telephone) : null);
        return null;
    }

    #[Route('/api/modif-user', name: 'api_modif_user', methods: ['POST'])]
    public function updateUser(Request $request, UserPasswordHasherInterface $passwordHasher): JsonResponse
    {
        $data = $request->toArray();
        $user = $this->getUser();
        if (!$user instanceof User || (int) ($data['id'] ?? 0) !== $user->getId()) {
            throw $this->createAccessDeniedException('Vous pouvez modifier uniquement votre compte');
        }
        $username = $data['username'] ?? '';
        $oldPassword = $data['pswd1'] ?? '';
        $newPassword = $data['pswd2'] ?? '';
        if (!is_string($username) || trim($username) === '' || strlen($username) > 100 || !is_string($oldPassword) || !is_string($newPassword)) {
            throw new \InvalidArgumentException('Données du compte invalides');
        }
        if (!$passwordHasher->isPasswordValid($user, $oldPassword)) {
            return RestResponse::requestResponse('Mot de passe incorrect', 2, JsonResponse::HTTP_BAD_REQUEST);
        }
        if ($newPassword !== '' && mb_strlen($newPassword) < 10) {
            throw new \InvalidArgumentException('Le nouveau mot de passe doit contenir au moins 10 caractères');
        }
        $existing = $this->userRepository->findOneBy(['username' => trim($username)]);
        if ($existing && $existing->getId() !== $user->getId()) {
            return RestResponse::requestResponse('Ce nom existe déjà', 1, JsonResponse::HTTP_CONFLICT);
        }
        $user->setUsername(trim($username));
        if ($newPassword !== '') {
            $user->setPassword($passwordHasher->hashPassword($user, $newPassword));
        }
        $this->userRepository->addOrUpdate($user);
        return RestResponse::requestResponse('Compte modifié', 0, JsonResponse::HTTP_OK);
    }
}
