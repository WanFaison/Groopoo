<?php

namespace App\Controller;

use App\Entity\User;
use App\Service\PermissionResolver;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/** Informations du compte connecté (droits à jour sans devoir se reconnecter). */
class MeController extends AbstractController
{
    #[Route('/api/mes-permissions', name: 'api_mes_permissions', methods: ['GET'])]
    public function permissions(PermissionResolver $resolver): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw $this->createAccessDeniedException();
        }
        return new JsonResponse(['results' => [
            'username' => $user->getUsername(),
            'role' => $user->getRoles()[0] ?? null,
            'permissions' => $resolver->codesOf($user),
        ], 'status' => JsonResponse::HTTP_OK]);
    }
}
