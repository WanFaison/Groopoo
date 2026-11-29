<?php

namespace App\Controller;

use App\Controller\Dto\RestResponse;
use App\Service\ParametreService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\{JsonResponse, Request};
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Paramètres (§4.15) : dépendances, suppression définitive et archivage réversible
 * des organisations, étages, salles, années et thématiques.
 */
#[IsGranted('ROLE_ADMIN')]
final class ParametreController extends AbstractController
{
    public function __construct(private ParametreService $parametres) {}

    #[Route('/api/parametre-dependances', name: 'api_parametre_dependances', methods: ['GET'])]
    public function dependances(Request $request): JsonResponse
    {
        $e = $this->parametres->trouver($request->query->getString('type'), $request->query->getInt('id'));
        $deps = $this->parametres->dependances($e);
        return $this->json(['utilise' => (bool) $deps, 'dependances' => $deps, 'status' => 200]);
    }

    #[Route('/api/parametre', name: 'api_parametre_supprimer', methods: ['DELETE'])]
    public function supprimer(Request $request): JsonResponse
    {
        $e = $this->parametres->trouver($request->query->getString('type'), $request->query->getInt('id'));
        $libelle = $e->getLibelle();
        $this->parametres->supprimer($e);
        return RestResponse::requestResponse('« '.$libelle.' » supprimé.', 0, JsonResponse::HTTP_OK);
    }

    #[Route('/api/parametre-archive', name: 'api_parametre_archiver', methods: ['PATCH'])]
    public function archiver(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $e = $this->parametres->trouver((string) ($data['type'] ?? ''), (int) ($data['id'] ?? 0));
        $archive = (bool) ($data['archive'] ?? true);
        $this->parametres->archiver($e, $archive);
        return RestResponse::requestResponse($archive ? 'Élément archivé.' : 'Élément rétabli.', 0, JsonResponse::HTTP_OK);
    }
}
