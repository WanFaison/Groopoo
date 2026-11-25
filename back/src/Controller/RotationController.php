<?php

namespace App\Controller;

use App\Controller\Dto\RestResponse;
use App\Enums\Role;
use App\Repository\JourRepository;
use App\Repository\ListeRepository;
use App\Repository\RotationRepository;
use App\Repository\UserRepository;
use App\Service\RotationService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\Routing\Attribute\Route;

/** Rotation sans répétition (spécifications §7.1). Le projet, la journée et le coach sont contrôlés par ApiScopeSubscriber. */
class RotationController extends AbstractController
{
    public function __construct(
        private RotationService $service,
        private RotationRepository $rotations,
        private ListeRepository $listes,
        private JourRepository $jours,
        private UserRepository $users,
    ) {}

    /** Un coach ne voit et n'enregistre que ses propres rotations. */
    private function coachImpose(): ?int
    {
        $user = $this->getUser();
        $roles = $user?->getRoles() ?? [];
        $responsable = in_array(Role::ADMIN->value, $roles, true) || in_array(Role::ECOLE_ADMIN->value, $roles, true);
        return !$responsable && in_array(Role::COACH->value, $roles, true) ? $user->getId() : null;
    }

    #[Route('/api/rotations', name: 'api_rotations', methods: ['GET'])]
    public function liste(Request $request): JsonResponse
    {
        $liste = $this->listes->find($request->query->getInt('liste', 0)) ?? throw $this->createNotFoundException('Projet introuvable');
        $coachId = $this->coachImpose() ?? $request->query->getInt('coach', 0);
        $coach = $coachId ? $this->users->find($coachId) : null;
        $results = array_map(fn ($r) => $this->service->dto($r), $this->rotations->findForListe($liste, $coach));
        return RestResponse::linearResponse($results, count($results), JsonResponse::HTTP_OK);
    }

    #[Route('/api/rotation', name: 'api_rotation_enregistrer', methods: ['PUT'])]
    public function enregistrer(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $liste = $this->listes->find((int) ($data['liste'] ?? 0)) ?? throw $this->createNotFoundException('Projet introuvable');
        $jour = $this->jours->find((int) ($data['jour'] ?? 0)) ?? throw $this->createNotFoundException('Journée introuvable');
        $coach = $this->users->find((int) ($data['coach'] ?? 0)) ?? throw $this->createNotFoundException('Coach introuvable');
        $impose = $this->coachImpose();
        if ($impose !== null && $impose !== $coach->getId()) {
            throw new AccessDeniedHttpException('Vous ne pouvez enregistrer que vos propres rotations.');
        }
        $rotation = $this->service->enregistrer($liste, $coach, $jour, (array) ($data['parametres'] ?? []), (array) ($data['seances'] ?? []));
        return new JsonResponse(['message' => 'Rotation enregistrée.', 'data' => $this->service->dto($rotation)], JsonResponse::HTTP_OK);
    }

    #[Route('/api/rotation', name: 'api_rotation_supprimer', methods: ['DELETE'])]
    public function supprimer(Request $request): JsonResponse
    {
        $rotation = $this->rotations->find($request->query->getInt('rotation', 0)) ?? throw $this->createNotFoundException('Rotation introuvable');
        // L'école de la rotation est contrôlée par ApiScopeSubscriber (paramètre « rotation »).
        $impose = $this->coachImpose();
        if ($impose !== null && $impose !== $rotation->getCoach()->getId()) {
            throw new AccessDeniedHttpException('Vous ne pouvez supprimer que vos propres rotations.');
        }
        $em = $this->rotations->getEntityManager();
        $em->remove($rotation);
        $em->flush();
        return new JsonResponse(['message' => 'Rotation supprimée.', 'data' => 0], JsonResponse::HTTP_OK);
    }
}
