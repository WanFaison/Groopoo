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
/** Accès : administrateur, ou Responsable d'école pour ses propres étages, salles et thématiques (trouverPermis). */
final class ParametreController extends AbstractController
{
    public function __construct(private ParametreService $parametres) {}

    #[Route('/api/parametre-dependances', name: 'api_parametre_dependances', methods: ['GET'])]
    public function dependances(Request $request): JsonResponse
    {
        $e = $this->trouverPermis($request->query->getString('type'), $request->query->getInt('id'));
        $deps = $this->parametres->dependances($e);
        return $this->json(['utilise' => (bool) $deps, 'dependances' => $deps, 'status' => 200]);
    }

    #[Route('/api/parametre', name: 'api_parametre_supprimer', methods: ['DELETE'])]
    public function supprimer(Request $request): JsonResponse
    {
        $e = $this->trouverPermis($request->query->getString('type'), $request->query->getInt('id'));
        $libelle = $e->getLibelle();
        $this->parametres->supprimer($e);
        return RestResponse::requestResponse('« '.$libelle.' » supprimé.', 0, JsonResponse::HTTP_OK);
    }

    #[Route('/api/parametre-archive', name: 'api_parametre_archiver', methods: ['PATCH'])]
    public function archiver(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $e = $this->trouverPermis((string) ($data['type'] ?? ''), (int) ($data['id'] ?? 0));
        $archive = (bool) ($data['archive'] ?? true);
        $this->parametres->archiver($e, $archive);
        return RestResponse::requestResponse($archive ? 'Élément archivé.' : 'Élément rétabli.', 0, JsonResponse::HTTP_OK);
    }

    /**
     * Administrateur : tout. Responsable d'école : étages, salles et thématiques de ses organisations
     * (les organisations et les années sont communes à la plateforme).
     */
    private function trouverPermis(string $type, int $id): object
    {
        $e = $this->parametres->trouver($type, $id);
        $user = $this->getUser();
        \App\Service\Perimetre::exiger($user instanceof \App\Entity\User && \App\Service\Perimetre::parametreModifiable($user, $e),
            'Cet élément appartient à une autre organisation ou est réservé à l’administrateur.');
        return $e;
    }
}
