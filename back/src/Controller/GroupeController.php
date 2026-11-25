<?php

namespace App\Controller;

use App\Controller\Dto\Request\GroupeRequestDto;
use App\Controller\Dto\Response\FinalGroupeResponseDto;
use App\Controller\Dto\RestResponse;
use App\Enums\Role;
use App\Repository\EcoleRepository;
use App\Repository\GroupeRepository;
use App\Repository\JourRepository;
use App\Repository\ListeRepository;
use App\Repository\CoachRepository;
use App\Repository\UserRepository;
use App\Service\CoachService;
use App\Service\ExportService;
use App\Service\NoteService;
use App\Service\GroupeService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class GroupeController extends AbstractController
{
    private $ecoleRepository;
    private $groupeRepository;
    private $listeRepository;
    private $entityManager;
    private $jourRepository;
    private $userRepository;
    private $noteService;
    private $groupeService;
    private $coachService;
    private $exportService;

    public function __construct(EntityManagerInterface $entityManager, UserRepository $userRepository, ExportService $exportService, CoachService $coachService, GroupeService $groupeService, NoteService $noteService, JourRepository $jourRepository, EcoleRepository $ecoleRepository, GroupeRepository $groupeRepository, ListeRepository $listeRepository)
    {
        $this->entityManager = $entityManager;
        $this->ecoleRepository = $ecoleRepository;
        $this->groupeRepository = $groupeRepository;
        $this->listeRepository = $listeRepository;
        $this->jourRepository = $jourRepository;
        $this->userRepository = $userRepository;
        $this->noteService = $noteService;
        $this->groupeService = $groupeService;
        $this->coachService = $coachService;
        $this->exportService = $exportService;
    }

    #[Route('/api/all-groupe', name: 'app_all_groupe', methods: ['GET'])]
    public function listerAllGroupe(Request $request): JsonResponse
    {
        $liste = $request->query->getInt('liste', 0);
        $coachId = $request->query->getInt('coach', 0);

        $coach = $this->getUser();
        if(in_array(Role::ADMIN->value, $coach->getRoles(), true) || in_array(Role::ECOLE_ADMIN->value, $coach->getRoles(), true)){
            $groupes = $this->groupeRepository->findAllByListe($this->listeRepository->find($liste));
        }else{
            $groupes = $this->groupeRepository->findAllByCoachListe($coach, $this->listeRepository->find($liste));
        }

        $results = [];
        foreach ($groupes as $g) {
            $dto = (new GroupeRequestDto())->toDto($g);
            $results[] = [
                'id' => $dto->getId(),
                'libelle' => $dto->getLibelle()
            ];
        }  
        $totalItems = count($groupes);

        return RestResponse::linearResponse($results, $totalItems, JsonResponse::HTTP_OK);
    }

    #[Route('/api/etd-groupe', name: 'api_groupe_etd', methods: ['GET'])]
    public function voirEtdGroupe(Request $request): JsonResponse
    {
        $page = $request->query->getInt('page', 0);
        $limit = $request->query->getInt('limit', 1);
        $jourId = $request->query->getInt('jour', 0);
        $groupeId = $request->query->getInt('groupe', 0);
        $coachId = $request->query->getInt('coach', 0);

        $jour = $this->jourRepository->find($jourId);
        $coach = $this->getUser();
        $responsable = in_array(Role::ADMIN->value, $coach->getRoles(), true) || in_array(Role::ECOLE_ADMIN->value, $coach->getRoles(), true);
        if ($responsable && $coachId && ($choisi = $this->userRepository->find($coachId)) && $choisi->getId() !== $coach->getId()) {
            // Émargement d'un coach précis (menu « ⋯ » d'un coach, étape Groupes).
            $groupes = $this->groupeRepository->findAllByCoachListePaginated($page, $limit, $choisi, $jour->getListe(), $this->groupeRepository->find($groupeId));
        } elseif ($responsable) {
            $groupes = $this->groupeRepository->findAllByListeGroupeSallePaginated($page, $limit, $jour->getListe(), $this->groupeRepository->find($groupeId));
        }else{
            $groupes = $this->groupeRepository->findAllByCoachListePaginated($page, $limit, $coach, $jour->getListe(), $this->groupeRepository->find($groupeId));
        }

        $results = $this->groupeService->grpJourDto($groupes, $jour);
        $totalItems = $groupes->count();
        $totalPages = ceil($totalItems / $limit);

        return RestResponse::paginateResponse($results, $page, $totalItems, $totalPages, JsonResponse::HTTP_OK);
    }


    /**
     * Étape Groupes rangée par coach : tous les groupes d'une liste, sans leurs membres (léger, deux requêtes).
     * keyword : recherche dans le groupe, le coach, la salle, la thématique et les membres.
     */
    #[Route('/api/groupes-par-coach', name: 'api_groupes_par_coach', methods: ['GET'])]
    public function groupesParCoach(Request $request): JsonResponse
    {
        $liste = $this->listeRepository->find($request->query->getInt('liste', 0)) ?? throw $this->createNotFoundException('Liste introuvable');
        $results = $this->groupeService->groupesLegers($liste, $request->query->getString('keyword', ''));
        return RestResponse::linearResponse($results, count($results), JsonResponse::HTTP_OK);
    }

    #[Route('/api/liste-groupe', name: 'api_groupe_liste', methods: ['GET'])]
    public function listeGroupe(Request $request): JsonResponse
    {
        $page = max(0, $request->query->getInt('page', 0));
        $limit = min(200, max(1, $request->query->getInt('limit', 10)));
        $liste = $request->query->getInt('liste', 0);
        $keyword = $request->query->getString('keyword', '');
        $salle = $request->query->getInt('salle', 0);
        $coach = $request->query->getInt('coach', 0);
        $groupe = $request->query->getInt('groupe', 0);
        $listeEntity = $this->listeRepository->find($liste);
        $groupes = ($keyword !== '' || $salle || $coach || $groupe) && $listeEntity
            ? $this->groupeRepository->findForListePaginated($page, $limit, $listeEntity, $keyword, $salle, $coach, $groupe)
            : $this->groupeRepository->findAllByListeGroupeSallePaginated($page, $limit, $listeEntity);

        $results = $this->groupeService->grpListeDto($groupes);
        $totalItems = $groupes->count();
        $totalPages = ceil($totalItems / $limit);

        return RestResponse::paginateResponse($results, $page, $totalItems, $totalPages, JsonResponse::HTTP_OK);
    }

    /**
     * Tous les groupes d'une liste (id, nom, coach) : destinations possibles d'un transfert d'étudiant.
     * Contrairement à « all-groupe », un coach y voit aussi les groupes des autres coachs (même école, contrôlée par ApiScopeSubscriber).
     */
    #[Route('/api/groupes-transfert', name: 'api_groupes_transfert', methods: ['GET'])]
    public function groupesTransfert(Request $request): JsonResponse
    {
        $liste = $this->listeRepository->find($request->query->getInt('liste', 0)) ?? throw $this->createNotFoundException('Liste introuvable');
        $results = array_map(static fn ($g) => [
            'id' => $g->getId(),
            'libelle' => $g->getLibelle(),
            'coach' => $g->getCoach() ? trim($g->getCoach()->getNom().' '.$g->getCoach()->getPrenom()) : null,
        ], $this->groupeRepository->findAllByListe($liste));
        usort($results, static fn ($a, $b) => strnatcasecmp((string) $a['libelle'], (string) $b['libelle']));
        return RestResponse::linearResponse($results, count($results), JsonResponse::HTTP_OK);
    }

    /** Coachs et salles des groupes d'une liste, pour les filtres (page Notes). */
    #[Route('/api/liste-groupe-filtres', name: 'api_groupe_liste_filtres', methods: ['GET'])]
    public function listeGroupeFiltres(Request $request): JsonResponse
    {
        $liste = $this->listeRepository->find($request->query->getInt('liste', 0));
        $coachs = []; $salles = [];
        foreach ($liste ? $this->groupeRepository->findAllByListe($liste) : [] as $groupe) {
            if ($c = $groupe->getCoach()) $coachs[$c->getId()] = ['id' => $c->getId(), 'libelle' => trim($c->getNom().' '.$c->getPrenom())];
            if ($s = $groupe->getSalle()) $salles[$s->getId()] = ['id' => $s->getId(), 'libelle' => $s->getLibelle()];
        }
        $sort = static fn (array $a, array $b) => strnatcasecmp((string) $a['libelle'], (string) $b['libelle']);
        usort($coachs, $sort); usort($salles, $sort);
        return new JsonResponse(['results' => ['coachs' => array_values($coachs), 'salles' => array_values($salles)], 'status' => JsonResponse::HTTP_OK]);
    }

    #[Route('/api/remove-empty-groups', name: 'app_remove_empty_groups', methods: ['DELETE'])]
    public function removeEmptyGroups(): JsonResponse
    {
        $groups = $this->groupeRepository->findGroupesWithoutEtudiants();
        foreach ($groups as $g) {
            $this->entityManager->remove($g); 
        }
        $this->entityManager->flush();

        return RestResponse::requestResponse('Empty groups have been removed', 0, JsonResponse::HTTP_OK);
    }


    #[Route('/api/notes', name: 'app_notes', methods: ['POST'])]
    public function setNotes(Request $request): JsonResponse
    {
        if (!$request->getContent()) {
            return new JsonResponse(['error' => 'No content'], 400);
        }
        $data = $request->toArray();
        $notes = $data['notes'] ?? [];

        if (!is_array($notes)) {
            return new JsonResponse(['error' => 'Invalid notes data format'], JsonResponse::HTTP_BAD_REQUEST);
        }
        $liste = $this->noteService->manageNotes($notes);
        $this->noteService->saveNotesInDB($liste);
        //$groupes = $this->noteService->setToFinal($liste->getGroupes()->toArray(), false);

        try {
            return RestResponse::requestResponse('Data received and notes accounted for', 0, JsonResponse::HTTP_OK);
        } catch (\Exception $e) {
            return new JsonResponse(['error' => $e->getMessage()], 500);
        }
    }


    #[Route('/api/recreate-groupe', name: 'api_recreate_groupe', methods: ['POST'])]
    public function reCreateGroups(Request $request): JsonResponse
    {
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        if (!$liste || $liste->getGroupes()->isEmpty()) {
            throw new \InvalidArgumentException('Aucun groupe à redistribuer');
        }
        $egGrp = $liste->getGroupes();
        $etudiants = [];
        foreach($egGrp as $g){
            $etudiants = array_merge($etudiants, $g->getEtudiant()->toArray());
        }

        $this->groupeService->reDoGrps($liste->getCritere(), 
                        $etudiants, 
                        $egGrp[0]->getTaille(), $liste);

        return RestResponse::requestResponse('List recreated', $liste->getId(), JsonResponse::HTTP_OK);
    }

    //Fonction pour répartir les étudiants dans les groupes souhaités
    #[Route('/api/create-groupe', name: 'api_create_groupe', methods: ['POST'])]
    public function createGroups(Request $request): JsonResponse 
    {
        if (!$request->getContent()) {
            return new JsonResponse(['error' => 'No content'], 400);
        }

        $data = $request->toArray();

        if (json_last_error() !== JSON_ERROR_NONE) {
            return new JsonResponse(['error' => 'Invalid JSON'], 400);
        }

        //séparation des données du JSON envoyé par le frontend
        $ecole = $data['ecole'] ?? 0;
        $annee = $data['annee'] ?? 0;
        $taille = $data['taille'] ?? 0;
        $nom = $data['nom'] ?? '*Sans nom crée';
        $etudiants = $data['etudiants'] ?? [];
        $criteres = $data['criteres'] ?? [];
        $state = $data['state'] ?? 0;
        if (!is_array($criteres) || !in_array($state, [0, 1, '0', '1'], true) || !is_string($nom) || trim($nom) === '') {
            throw new \InvalidArgumentException('Paramètres de répartition invalides');
        }
        $newListe = $this->groupeService->manageData($ecole, $annee, $taille, $nom, $etudiants, $criteres, $state, $data['nombreGroupes'] ?? null);
        return RestResponse::requestResponse('Liste créée', $newListe->getId(), JsonResponse::HTTP_CREATED);
        
    }


    #[Route('/api/create-groupe-import', name: 'api_create_groupe_import', methods: ['POST'])]
    public function createImportGroups(Request $request): JsonResponse 
    {
        if (!$request->getContent()) {
            return new JsonResponse(['error' => 'No content'], 400);
        }

        $data = $request->toArray();

        if (json_last_error() !== JSON_ERROR_NONE) {
            return new JsonResponse(['error' => 'Invalid JSON'], 400);
        }

        $ecole = $data['ecole'] ?? 0;
        $annee = $data['annee'] ?? 0;
        $fileName = $data['fileName'] ?? '*Sans nom importé';
        $etudiantGroups = $data['etudiantGroups'] ?? [];

        $nEcole = $this->ecoleRepository->find($ecole);
        if (!$nEcole || !is_array($etudiantGroups) || !$etudiantGroups || !is_string($fileName) || trim($fileName) === '') {
            throw new \InvalidArgumentException('Import invalide');
        }
        $newListe = $this->groupeService->setListe($nEcole, $annee, $fileName, []);
        $newListe->setImported(true);
        $this->listeRepository->addOrUpdate($newListe);
        
        $this->groupeService->manageImports($etudiantGroups, $newListe, $nEcole);
        return RestResponse::requestResponse('Liste importée', $newListe->getId(), JsonResponse::HTTP_CREATED);
    }

    #[Route('/api/change-groupe-coach', name: 'api_change_groupe_coach', methods: ['PATCH'])]
    public function changeCoachGroups(Request $request): JsonResponse 
    {
        $coachId = $request->query->getInt('coach', 0);
        $groupId = $request->query->getInt('groupe', 0);
        $coach = $this->userRepository->find($coachId);
        $group = $this->groupeRepository->find($groupId);

        if (!$coach || !$group) {
            throw $this->createNotFoundException('Coach ou groupe introuvable');
        }
        $room = $this->coachService->changeGroupCoach($group, $coach, $request->query->has('salle') ? $request->query->getInt('salle') : null);
        $this->entityManager->persist($group);
        $this->entityManager->persist($coach);
        $this->entityManager->flush();

        return new JsonResponse([
            'message' => 'Coach et salle mis à jour.',
            'data' => $group->getId(),
            'status' => JsonResponse::HTTP_OK,
            'group' => [
                'id' => $group->getId(),
                'coach' => trim($coach->getNom().' '.$coach->getPrenom()),
                'salle' => $room->getLibelle(),
            ],
            'roomGroups' => array_map(static fn ($assigned) => [
                'id' => $assigned->getId(), 'salle' => $assigned->getSalle()?->getLibelle(),
            ], $this->groupeRepository->findAllByCoachListe($coach, $group->getListe())),
        ]);
    }

    #[Route('/api/top-100', name: 'api_top_100', methods: ['GET'])]
    public function top100Groups(Request $request): JsonResponse 
    {
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        $groupes = $this->groupeRepository->findAllByListe($liste);
        $groupes = $this->groupeService->getTop100GroupesByNote($groupes);
        $results = [];
        foreach($groupes as $grp){
            $dto = (new FinalGroupeResponseDto())->toDto($grp);
            $results[] = [
                'id' => $dto->getId(),
                'libelle' => $dto->getLibelle(),
                'note' => $dto->getNote(),
                'coach' => $dto->getCoach()
            ];
        }

        return RestResponse::linearResponse($results, count($results), JsonResponse::HTTP_OK);
    }

    #[Route('/api/top-2', name: 'api_top_2', methods: ['GET'])]
    public function top2GroupsPerCoach(Request $request): JsonResponse
    {
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        $results = [];
        foreach($this->groupeService->getArrayTopNPerCoach($liste, 2) as $grp){
            $dto = (new FinalGroupeResponseDto())->toDto($grp);
            $results[] = [
                'id' => $dto->getId(),
                'libelle' => $dto->getLibelle(),
                'note' => $dto->getNote(),
                'coach' => $dto->getCoach()
            ];
        }

        return RestResponse::linearResponse($results, count($results), JsonResponse::HTTP_OK);
    }

    /**
     * Classement selon une rubrique : global (top N), coach, theme, jury (top N de chacun) ou final (finalistes retenus).
     */
    #[Route('/api/classement', name: 'api_classement', methods: ['GET'])]
    public function classement(Request $request, \App\Service\FinalisteService $finalistes): JsonResponse
    {
        $liste = $this->listeRepository->find($request->query->getInt('liste', 0)) ?? throw $this->createNotFoundException('Liste introuvable');
        $items = $finalistes->classement($liste, $request->query->getString('rubrique', 'global'), $request->query->getInt('n', 10));
        $results = array_map([\App\Service\FinalisteService::class, 'row'], $items);
        return RestResponse::linearResponse($results, count($results), JsonResponse::HTTP_OK);
    }

    /** Choix manuel des finalistes : la sélection envoyée remplace l'ancienne. */
    #[Route('/api/finalistes', name: 'api_finalistes', methods: ['PUT'])]
    public function definirFinalistes(Request $request, \App\Service\FinalisteService $finalistes): JsonResponse
    {
        $data = $request->toArray();
        $liste = $this->listeRepository->find(filter_var($data['liste'] ?? null, FILTER_VALIDATE_INT) ?: 0) ?? throw $this->createNotFoundException('Liste introuvable');
        if (!is_array($data['groupes'] ?? null)) {
            throw new \InvalidArgumentException('Sélection de groupes invalide.');
        }
        $count = $finalistes->definirFinalistes($liste, array_values($data['groupes']));
        return RestResponse::requestResponse($count.' finaliste(s) enregistré(s)', $count, JsonResponse::HTTP_OK);
    }

    #[Route('/api/finaliste-export', name: 'api_finaliste_export', methods: ['GET'])]
    public function exportFinalistes(Request $request): BinaryFileResponse
    {
        $mode = $request->query->getString('mode', '100');
        $number = $request->query->getInt('number', 0);
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        $excelFile = $this->exportService->makeFinalistesSheet($liste, $mode, $number);

        return new BinaryFileResponse($excelFile);
    }

}
