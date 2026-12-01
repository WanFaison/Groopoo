<?php

namespace App\Controller;

use App\Controller\Dto\RestResponse;
use App\Service\ReferentielImportService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Administrateur : tous les référentiels. Responsable d'école : étages, salles et thématiques de son organisation. */
class ReferentielImportController extends AbstractController
{
    #[Route('/api/import-referentiel', name: 'api_import_referentiel', methods: ['POST'])]
    public function import(Request $request, ReferentielImportService $service): JsonResponse
    {
        $data = $request->toArray();
        $rows = $data['rows'] ?? null;
        if (!is_string($data['type'] ?? null) || !is_array($rows)) {
            throw new \InvalidArgumentException('Import invalide.');
        }
        $acteur = $this->getUser();
        \App\Service\Perimetre::exiger($acteur instanceof \App\Entity\User && (\App\Service\Perimetre::estAdmin($acteur) || \App\Service\Perimetre::estResponsable($acteur)));
        $result = $service->import($data['type'], array_values($rows), \App\Service\Perimetre::estAdmin($acteur) ? null : $acteur);
        return RestResponse::requestResponse('Import terminé', $result, JsonResponse::HTTP_OK);
    }
}
