<?php

namespace App\Controller;

use App\Controller\Dto\RestResponse;
use App\Repository\DemandeDevisRepository;
use App\Service\DemandeDevisService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

class DemandeDevisController extends AbstractController
{
    public function __construct(private DemandeDevisService $service, private DemandeDevisRepository $demandes) {}

    /** Page publique : « Demander un devis » (sans compte). */
    #[Route('/api/public/devis', name: 'api_demande_devis', methods: ['POST'])]
    public function demander(Request $request): JsonResponse
    {
        try {
            $data = $request->toArray();
        } catch (\Throwable) {
            $data = [];
        }
        try {
            $this->service->enregistrer($data['etablissement'] ?? null, $data['membres'] ?? null, $data['contact'] ?? null, $request->getClientIp());
        } catch (\InvalidArgumentException $e) {
            return new JsonResponse(['error' => $e->getMessage()], JsonResponse::HTTP_UNPROCESSABLE_ENTITY);
        }
        return new JsonResponse(['message' => 'Demande envoyée : nous revenons vers vous sous 48 h.', 'status' => 201], JsonResponse::HTTP_CREATED);
    }

    /** Monitoring : demandes de devis reçues. */
    #[IsGranted('ROLE_ADMIN')]
    #[Route('/api/monitoring/devis', name: 'api_monitoring_devis', methods: ['GET'])]
    public function lister(): JsonResponse
    {
        $lignes = array_map([DemandeDevisService::class, 'ligne'], $this->demandes->recentes());
        return RestResponse::paginateResponse($lignes, 0, count($lignes), 1, JsonResponse::HTTP_OK);
    }

    #[IsGranted('ROLE_ADMIN')]
    #[Route('/api/monitoring/devis-traitee', name: 'api_monitoring_devis_traitee', methods: ['PATCH'])]
    public function traiter(Request $request, EntityManagerInterface $em): JsonResponse
    {
        $data = $request->toArray();
        $demande = $this->demandes->find((int) ($data['id'] ?? 0)) ?? throw $this->createNotFoundException('Demande introuvable');
        $demande->setTraitee((bool) ($data['traitee'] ?? true));
        $em->flush();
        return new JsonResponse(['message' => 'Demande mise à jour.', 'data' => DemandeDevisService::ligne($demande), 'status' => 200]);
    }

    /** Monitoring : « Activer » — l'établissement devient une organisation cliente (offre Établissement). */
    #[IsGranted('ROLE_ADMIN')]
    #[Route('/api/monitoring/devis-activer', name: 'api_monitoring_devis_activer', methods: ['POST'])]
    public function activer(Request $request, \App\Service\ActivationDevisService $activation): JsonResponse
    {
        $data = $request->toArray();
        $demande = $this->demandes->find((int) ($data['id'] ?? 0)) ?? throw $this->createNotFoundException('Demande introuvable');
        $r = $activation->activer($demande, $data);
        $request->attributes->set('_audit_message', 'Demande d’établissement activée : '.$r['organisation']['libelle']);
        return new JsonResponse(['message' => 'Établissement activé.', 'data' => $r + ['demande' => DemandeDevisService::ligne($demande)], 'status' => 201],
            JsonResponse::HTTP_CREATED, ['Cache-Control' => 'no-store']);
    }
}
