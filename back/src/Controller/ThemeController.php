<?php

namespace App\Controller;

use App\Controller\Dto\Response\ThemeResponseDto;
use App\Controller\Dto\RestResponse;
use App\Entity\Theme;
use App\Repository\ThemeRepository;
use App\Repository\ListeRepository;
use App\Repository\GroupeRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

class ThemeController extends AbstractController
{
    private $themeRepository;
    private $listeRepository;
    private $groupeRepository;
    private $entityManager;

    public function __construct(EntityManagerInterface $entityManager, ThemeRepository $themeRepository, ListeRepository $listeRepository, GroupeRepository $groupeRepository, private ?\App\Service\Perimetre $perimetreService = null)
    {
        $this->entityManager = $entityManager;
        $this->themeRepository = $themeRepository;
        $this->listeRepository = $listeRepository;
        $this->groupeRepository = $groupeRepository;
    }

    // #[Route('/api/find-theme', name: 'app_theme_find', methods: ['GET'])]
    // public function findTheme(Request $request): JsonResponse
    // {

    // }

    #[Route('/api/liste-theme', name: 'app_theme_liste', methods: ['GET'])]
    public function listerThemePg(Request $request): JsonResponse
    {
        $page = $request->query->getInt('page', 0);
        $limit = $request->query->getInt('limit', 10);
        $keyword = $request->query->getString('keyword', '');

        [$ids, $communs] = $this->perimetre();
        $themes = $this->themeRepository->findAllPaginatedUnarchived($page, $limit, $keyword, $ids, $communs);
        $dtos = [];
        foreach ($themes as $theme) {
            $dtos[] = (new ThemeResponseDto())->toDto($theme);
        }
        $results = [];
        foreach (array_values(is_array($themes) ? $themes : iterator_to_array($themes)) as $i => $t) {
            $r = $dtos[$i];
            // commune : thématique sans organisation (modifiable par l'administrateur seulement).
            $results[] = ['id' => $r->getId(), 'libelle' => $r->getLibelle(), 'commune' => $t->getEcole() === null];
        }

        $totalItems = $themes->count();
        $totalPages = ceil($totalItems / $limit);

        return RestResponse::paginateResponse($results, $page, $totalItems, $totalPages, JsonResponse::HTTP_OK);
    }

    #[Route('/api/theme-liste', name: 'app_liste_theme', methods: ['GET'])]
    public function listerTheme(Request $request): JsonResponse
    {
        [$ids, $communs] = $this->perimetre();
        $themes = $this->themeRepository->findVisibles($ids, $communs);
        $dtos = [];
        foreach ($themes as $theme) {
            $dtos[] = (new ThemeResponseDto())->toDto($theme);
        }
        $results = [];
        foreach (array_values(is_array($themes) ? $themes : iterator_to_array($themes)) as $i => $t) {
            $r = $dtos[$i];
            // commune : thématique sans organisation (modifiable par l'administrateur seulement).
            $results[] = ['id' => $r->getId(), 'libelle' => $r->getLibelle(), 'commune' => $t->getEcole() === null];
        }

        $totalItems = count($themes);
        return RestResponse::linearResponse($results, $totalItems, JsonResponse::HTTP_OK);
    }

    #[Route('/api/add-theme', name: 'api_add_theme', methods: ['POST'])]
    public function addTheme(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $libelle = is_string($data['data'] ?? null) ? trim($data['data']) : '';
        if ($libelle === '') {
            // Nom absent : réponse claire plutôt qu'une erreur 500.
            return new JsonResponse(['error' => 'Saisissez d’abord un nom.'], JsonResponse::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user = $this->getUser();
        \App\Service\Perimetre::exiger(\App\Service\Perimetre::estAdmin($user) || \App\Service\Perimetre::estResponsable($user));
        [$ids, $communs] = $this->perimetre();
        if($this->themeRepository->existeVisible($libelle, $ids, $communs)){
            return RestResponse::requestResponse('Ce theme existe deja', 1, JsonResponse::HTTP_OK);
        }
        if($libelle){
            $theme = new Theme();
            $theme->setLibelle($libelle);
            $theme->setArchived(false);
            // Responsable : thématique de son organisation. Administrateur : thématique commune.
            if (!\App\Service\Perimetre::estAdmin($user)) {
                $theme->setEcole($user->getEcoles()->first() ?: null);
            }
            $this->themeRepository->addOrUpdate($theme);

            return RestResponse::requestResponse('theme created!', 0, JsonResponse::HTTP_OK);
        }

        return RestResponse::requestResponse('failed to create', $libelle, JsonResponse::HTTP_BAD_REQUEST);
    }

    #[Route('/api/theme-modif', name: 'api_theme_modif', methods: ['PATCH'])]
    public function modifTheme(Request $request): JsonResponse
    {
        $themeId = $request->query->getInt('theme', 0);
        $keyword = $request->query->getString('keyword', '');

        $theme = $this->themeRepository->find($themeId) ?? throw $this->createNotFoundException('Thématique introuvable');
        \App\Service\Perimetre::exiger(\App\Service\Perimetre::themeModifiable($this->getUser(), $theme), 'Cette thématique est commune : seul l’administrateur peut la modifier.');
        if($keyword == ''){
            $theme->setArchived(true);
        }else{
            [$ids, $communs] = $this->perimetre();
            if($this->themeRepository->existeVisible($keyword, $ids, $communs, $theme->getId())){
                return RestResponse::requestResponse('Cette theme existe deja', 1, JsonResponse::HTTP_OK);
            }
            $theme->setLibelle($keyword);
        }
        
        $this->themeRepository->addOrUpdate($theme);
        return RestResponse::requestResponse('Theme has been updated', 0, JsonResponse::HTTP_OK);
    }

    #[Route('/api/get-theme', name: 'app_theme_get', methods: ['GET'])]
    public function findByListe(Request $request): JsonResponse
    {
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);

        $themes = [];
        foreach($liste->getGroupes() as $grp){
            $cc=$grp->getTheme();
            in_array($cc, $themes, true)? null:$themes[] = $cc;
        }
        $dtos = [];
        foreach ($themes as $theme) {
            $theme? $dtos[] = (new ThemeResponseDto())->toDto($theme) : null;
        }
        $results = [];
        foreach ($dtos as $r) {
            $results[] = [
                'id' => $r->getId(),
                'libelle' => $r->getLibelle(),
                'isArchived' => $r->isArchived()
            ];
        }

        $totalItems = count($themes);

        return RestResponse::linearResponse($results, $totalItems, JsonResponse::HTTP_OK);
    }

    #[Route('/api/group-themes', name: 'api_group_themes', methods: ['GET'])]
    public function groupThemes(Request $request): JsonResponse
    {
        $liste = $this->listeRepository->find($request->query->getInt('liste'));
        if (!$liste) {
            throw $this->createNotFoundException('Liste introuvable.');
        }
        $results = [];
        foreach ($this->groupeRepository->findAllByListe($liste) as $group) {
            $results[] = ['id' => $group->getId(), 'libelle' => $group->getLibelle(),
                'themeId' => $group->getTheme()?->getId(), 'theme' => $group->getTheme()?->getLibelle()];
        }
        return RestResponse::linearResponse($results, count($results), Response::HTTP_OK);
    }

    #[Route('/api/assign-theme', name: 'api_assign_theme', methods: ['POST'])]
    public function assignTheme(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $liste = $this->listeRepository->find($this->positiveId($data['liste'] ?? null));
        if (!$liste) {
            throw $this->createNotFoundException('Liste introuvable.');
        }
        if ($liste->isArchived() || $liste->isComplete()) {
            throw new AccessDeniedHttpException('Cette liste est archivée ou verrouillée.');
        }
        $groups = $this->groupeRepository->findAllByListe($liste);
        $byId = [];
        foreach ($groups as $group) $byId[$group->getId()] = $group;
        $plan = [];
        // Build and validate the entire plan before changing any association.
        if (array_key_exists('assignments', $data)) {
            if (!is_array($data['assignments']) || !$data['assignments']) {
                throw new UnprocessableEntityHttpException('Aucun ajustement fourni.');
            }
            $seen = [];
            foreach ($data['assignments'] as $row) {
                if (!is_array($row) || !array_key_exists('theme', $row)) {
                    throw new UnprocessableEntityHttpException('Affectation invalide.');
                }
                $id = $this->positiveId($row['groupe'] ?? null);
                if (!isset($byId[$id]) || isset($seen[$id])) {
                    throw new UnprocessableEntityHttpException('Groupe absent de cette liste ou présent plusieurs fois.');
                }
                $seen[$id] = true;
                $plan[] = [$byId[$id], $row['theme'] === null ? null : $this->activeTheme($row['theme'])];
            }
        } else {
            if (!is_array($data['themes'] ?? null) || !$data['themes'] || !$groups) {
                throw new UnprocessableEntityHttpException('Sélectionnez au moins une thématique et une liste contenant des groupes.');
            }
            $themes = [];
            foreach ($data['themes'] as $row) {
                $theme = $this->activeTheme(is_array($row) ? ($row['id'] ?? null) : $row);
                $themes[$theme->getId()] = $theme;
            }
            $themes = array_values($themes);
            shuffle($groups);
            shuffle($themes);
            foreach ($groups as $index => $group) $plan[] = [$group, $themes[$index % count($themes)]];
        }
        foreach ($plan as [$group, $theme]) {
            $group->getTheme()?->removeGroupe($group);
            $group->setTheme($theme);
            $theme?->addGroupe($group);
            $this->entityManager->persist($group);
        }
        $this->entityManager->flush();
        return RestResponse::requestResponse('Thématiques enregistrées.', 0, Response::HTTP_OK);
    }

    /** @return array{0: ?list<int>, 1: bool} organisations visibles (null = toutes) et thématiques communes visibles */
    private function perimetre(): array
    {
        $user = $this->getUser();
        if (!$user instanceof \App\Entity\User || \App\Service\Perimetre::estAdmin($user)) {
            return [null, true];
        }
        return [\App\Service\Perimetre::ecoleIds($user), ($this->perimetreService ?? new \App\Service\Perimetre())->voitThemesCommuns($user)];
    }

    private function positiveId(mixed $id): int
    {
        if (!is_scalar($id) || is_bool($id) || filter_var($id, FILTER_VALIDATE_INT) === false || (int) $id < 1) {
            throw new UnprocessableEntityHttpException('Identifiant invalide.');
        }
        return (int) $id;
    }

    private function activeTheme(mixed $id): Theme
    {
        $theme = $this->themeRepository->find($this->positiveId($id));
        if (!$theme || $theme->isArchived() || !($this->perimetreService ?? new \App\Service\Perimetre())->themeVisible($this->getUser(), $theme)) {
            throw new UnprocessableEntityHttpException('Thématique introuvable ou archivée.');
        }
        return $theme;
    }
}
