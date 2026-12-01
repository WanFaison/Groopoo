<?php

namespace App\Controller;

use App\Entity\User;

use App\Controller\Dto\Request\CoachRequestDto;
use App\Controller\Dto\Response\CoachResponseDto;
use App\Controller\Dto\RestResponse;
use App\Entity\Coach;
use App\Entity\Groupe;
use App\Entity\Jury;
use App\Entity\Liste;
use App\Enums\Etat;
use App\Enums\Role;
use App\Repository\CoachRepository;
use App\Repository\EcoleRepository;
use App\Repository\GroupeRepository;
use App\Repository\JuryRepository;
use App\Repository\ListeRepository;
use App\Repository\SalleRepository;
use App\Repository\UserRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use App\Service\CoachService;

class CoachController extends AbstractController
{
    private $entityManager;
    private $ecoleRepository;
    private $userRepository;
    private $salleRepository;
    private $listeRepository;
    private $groupeRepository;
    private $juryRepository;
    private $coachService;

    public function __construct(EntityManagerInterface $entityManager, CoachService $coachService, JuryRepository $juryRepository, GroupeRepository $groupeRepository, ListeRepository $listeRepository, SalleRepository $salleRepository, EcoleRepository $ecoleRepository, UserRepository $userRepository)
    {
        $this->entityManager = $entityManager;
        $this->ecoleRepository = $ecoleRepository;
        $this->userRepository = $userRepository;
        $this->salleRepository = $salleRepository;
        $this->listeRepository = $listeRepository;
        $this->groupeRepository = $groupeRepository;
        $this->juryRepository = $juryRepository;
        $this->coachService = $coachService;
    }

    #[Route('/api/coach-find', name: 'api_coach_find', methods: ['GET'])]
    public function findCoach(Request $request): JsonResponse
    {
        $coachId = $request->query->getInt('coach', 0);
        $coach = $this->userRepository->find($coachId);
        if($coach != null){ 
            $dto = (new CoachResponseDto())->toDto($coach); 
            $dto = [
                    'id' => $dto->getId(),
                    'nom' => $dto->getNom(),
                    'prenom' => $dto->getPrenom(),
                    'tel' => $dto->getTel(),
                    'email' => $dto->getEmail(),
                    'etat' => $dto->getEtat(),
                    'ecole' => $dto->getEcole(),
                    'ecoleId' => $dto->getEcoleId()
                ];
        }

        return RestResponse::linearResponse($dto, 1, JsonResponse::HTTP_OK);
    }

    #[Route('/api/coach-find-unaffected', name: 'api_coach_find_unaffected', methods: ['GET'])]
    public function findCoachNotAffected(Request $request): JsonResponse
    {
        $final = $request->query->getInt('final', 0);
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);

        $coachsListe = [];
        if($final == 0){
            foreach($liste->getJuries() as $jury){
                $coachsListe = array_merge($coachsListe, $jury->getCoaches()->toArray());
            }
        }else{
            $jury = $this->juryRepository->findFinalistJuryByList($liste);
            $coachsListe = $jury->getCoaches()->toArray();
        }

        $coachs = $this->userRepository->findAllByEcoleOrRole($liste->getEcole(), Role::COACH->value);
        $coachLeft=[];
        foreach($coachs as $coach){
            in_array($coach, $coachsListe, false) ? null : $coachLeft[] = $coach;
        }

        $dtos=[];
        foreach ($coachLeft as $coach){
            $dtos[] = (new CoachResponseDto())->toDto($coach);
        }
        $results = [];
        foreach ($dtos as $r) {
            $results[] = [
                'id' => $r->getId(),
                'nom' => $r->getNom(),
                'prenom' => $r->getPrenom(),
                'tel' => $r->getTel(),
                'email' => $r->getEmail(),
                'etat' => $r->getEtat(),
                'ecole' => $r->getEcole()
            ];
        }

        $totalItems = count($coachLeft);

        return RestResponse::linearResponse($results, $totalItems, JsonResponse::HTTP_OK);
    }

    #[Route('/api/all-coach', name: 'app_coach_all', methods: ['GET'])]
    public function findAllByEcole(Request $request): JsonResponse
    {
        $ecoleId = $request->query->getInt('ecole', 0);
        $ecole = $ecoleId>0 ? $this->ecoleRepository->find($ecoleId) : null;

        $coachs = $this->userRepository->findAllByEcoleOrRole($ecole, Role::COACH->value);
        $dtos=[];
        foreach ($coachs as $coach){
            $dtos[] = (new CoachResponseDto())->toDto($coach);
        }
        $results = [];
        foreach ($dtos as $r) {
            $results[] = [
                'id' => $r->getId(),
                'nom' => $r->getNom(),
                'prenom' => $r->getPrenom(),
                'tel' => $r->getTel(),
                'email' => $r->getEmail(),
                //'etat' => $r->getEtat(),
                'ecole' => $r->getEcole()
            ];
        }

        $totalItems = count($coachs);

        return RestResponse::linearResponse($results, $totalItems, JsonResponse::HTTP_OK);
    }

    #[Route('/api/liste-coach', name: 'app_coach_liste', methods: ['GET'])]
    public function listerCoachs(Request $request): JsonResponse
    {
        $page = $request->query->getInt('page', 0);
        $limit = $request->query->getInt('limit', 10);
        $keyword = $request->query->getString('keyword', '');
        $ecoleId = $request->query->getInt('ecole', 0);
        $listeId = $request->query->getInt('liste', 0);

        $liste = $listeId >0? $this->listeRepository->find($listeId) : null;
        $coachs = $this->userRepository->findAllPaginated($page, $limit, $keyword, Role::COACH->value, $ecoleId);
        
        $dtos = [];
        foreach ($coachs as $coach) {
            $dtos[] = (new CoachResponseDto())->toDto($coach);
        }
        $results = [];
        foreach ($dtos as $r) {
            $results[] = [
                'id' => $r->getId(),
                'nom' => $r->getNom(),
                'prenom' => $r->getPrenom(),
                'tel' => $r->getTel(),
                'email' => $r->getEmail(),
                'etat' => $r->getEtat(),
                'ecole' => $r->getEcole()
            ];
        }
        

        $totalItems = $coachs->count();
        $totalPages = ceil($totalItems / $limit);

        return RestResponse::paginateResponse($results, $page, $totalItems, $totalPages, JsonResponse::HTTP_OK);
    }

    // #[Route('/api/add-coach', name: 'api_add_coach', methods: ['POST'])]
    // public function addCoach(Request $request): JsonResponse
    // {
    //     $data = $request->toArray();
    //     $id = $data['coachId'] ?? 0;
    //     $nom = $data['coach']['nom'] ?? null;
    //     $prenom = $data['coach']['prenom'] ?? null;
    //     $tel = $data['coach']['tel'] ?? null;
    //     $email = $data['coach']['email'] ?? null;
    //     $ecoleId = $data['coach']['ecole'] ?? 0;
    //     $option1 = $data['coach']['option1'] ?? null;
    //     $option2 = $data['coach']['option2'] ?? null;
    //     $option3 = $data['coach']['option3'] ?? null;

    //     $ecole = $ecoleId > 0 ? $this->ecoleRepository->find($ecoleId) : null;
    //     if($tel){
    //         $coach = $id > 0 ? $this->coachRepository->find($id) : new Coach();
    //         $coach->setNom($nom)
    //                 ->setPrenom($prenom)
    //                 ->setTelephone($tel)
    //                 ->setEmail($email)
    //                 ->setEcole($ecole)
    //                 ->setArchived(false);
    //         if($option3){
    //             $coach->setEtat(Etat::Senior);
    //         }else if($option2){
    //             $coach->setEtat(Etat::Moyen);
    //         }else{
    //             $coach->setEtat(Etat::Debutant);
    //         }

    //         $this->coachRepository->addOrUpdate($coach);

    //         return RestResponse::requestResponse('coach created!', 0, JsonResponse::HTTP_OK);
    //     }

    //     return RestResponse::requestResponse('failed to create', $email, JsonResponse::HTTP_BAD_REQUEST);
    // }

    // #[Route('/api/coach-modif', name: 'api_coach_modif', methods: ['GET'])]
    // public function modifCoach(Request $request): JsonResponse
    // {
    //     $coachId = $request->query->getInt('coach', 0);

    //     $coach = $this->coachRepository->find($coachId);
    //     $coach->setArchived(true);
        
    //     $this->coachRepository->addOrUpdate($coach);
        
    //     return RestResponse::requestResponse('Coach has been updated', 0, JsonResponse::HTTP_OK);
    // }

    #[Route('/api/get-coach', name: 'app_coach_get', methods: ['GET'])]
    public function findByListe(Request $request): JsonResponse
    {
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        if (!$liste) throw $this->createNotFoundException('Liste introuvable.');

        $coachs = [];
        $roomsByCoach = [];
        foreach ($this->groupeRepository->findAllByListe($liste) as $grp) {
            $coach = $grp->getCoach();
            if (!$coach) continue;
            $coachs[$coach->getId()] = $coach;
            $room = $grp->getSalle();
            if ($room && !$room->isArchived()) $roomsByCoach[$coach->getId()][$room->getId()] = ['id'=>$room->getId(), 'libelle'=>$room->getLibelle()];
        }
        $dtos = [];
        foreach ($coachs as $coach) {
            $coach ? $dtos[] = (new CoachResponseDto())->toDto($coach) : null;
        }
        $results = [];
        foreach ($dtos as $r) {
            $results[] = [
                'id' => $r->getId(),
                'nom' => $r->getNom(),
                'prenom' => $r->getPrenom(),
                'tel' => $r->getTel(),
                'email' => $r->getEmail(),
                'etat' => $r->getEtat(),
                'ecole' => $r->getEcole(),
                'salles' => array_values($roomsByCoach[$r->getId()] ?? [])
            ];
        }

        $totalItems = count($coachs);

        return RestResponse::linearResponse($results, $totalItems, JsonResponse::HTTP_OK);
    }

    #[Route('/api/assign-coach', name: 'api_assign_coach', methods: ['POST'])]
    public function assignCoach(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $liste = $this->listeRepository->find($data['liste'] ?? 0);
        if (!$liste) throw $this->createNotFoundException('Liste introuvable.');
        if ($liste->isArchived() || $liste->isComplete()) {
            throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Cette liste est verrouillée ou archivée.');
        }
        $rows = $data['coachs'] ?? [];
        if (!is_array($rows) || !$rows) throw new \InvalidArgumentException('Sélectionnez au moins un coach.');
        $assignments = []; $seenCoaches = []; $seenRooms = [];
        foreach (array_values($rows) as $index => $row) {
            if (!is_array($row)) throw new \InvalidArgumentException('Affectation invalide.');
            $coachId = filter_var($row['id'] ?? null, FILTER_VALIDATE_INT);
            // Accept the previous positional payload for older clients only.
            $roomId = filter_var($row['salleId'] ?? ($data['salles'][$index]['id'] ?? null), FILTER_VALIDATE_INT);
            if (!$coachId || !$roomId || isset($seenCoaches[$coachId]) || isset($seenRooms[$roomId])) {
                throw new \InvalidArgumentException('Choisissez une salle distincte pour chaque coach, sans doublon.');
            }
            $coach = $this->userRepository->find($coachId);
            $room = $this->salleRepository->find($roomId);
            $school = $room?->getEtage()?->getEcole() ?? $room?->getEcole();
            if (!$coach || $coach->isArchived() || !$coach->getEcoles()->contains($liste->getEcole())) {
                throw new \InvalidArgumentException('Ce coach ne fait pas partie de cette organisation.');
            }
            if (!$room || $room->isArchived() || $school !== $liste->getEcole()) {
                throw new \InvalidArgumentException('Cette salle n’est pas disponible dans cette organisation.');
            }
            $seenCoaches[$coachId] = true; $seenRooms[$roomId] = true;
            $assignments[] = ['coach'=>$coach, 'room'=>$room];
        }
        if (($data['sallesSeulement'] ?? false) === true) {
            $n = $this->coachService->changerSalles($liste, $assignments);
            return RestResponse::requestResponse($n ? $n.' coach(s) changé(s) de salle. Groupes et jurys inchangés.' : 'Aucune salle à changer.', $n, JsonResponse::HTTP_OK);
        }
        $this->coachService->assignCoachRooms($liste, $assignments, ($data['aleatoire'] ?? false) === true);
        return RestResponse::requestResponse('Coachs, salles et jurys mis à jour.', 0, JsonResponse::HTTP_OK);
    }

    /** Coachs de l'école avec leur salle et leur nombre de groupes dans la liste (remplacement de coach). */
    #[Route('/api/coachs-liste', name: 'api_coachs_liste', methods: ['GET'])]
    public function coachsDeListe(Request $request): JsonResponse
    {
        $liste = $this->listeRepository->find($request->query->getInt('liste', 0)) ?? throw $this->createNotFoundException('Liste introuvable.');
        $rooms = []; $counts = []; $affectes = [];
        foreach ($this->groupeRepository->findAllByListe($liste) as $groupe) {
            $id = $groupe->getCoach()?->getId();
            if (!$id) continue;
            $affectes[$id] = $groupe->getCoach();
            $counts[$id] = ($counts[$id] ?? 0) + 1;
            if ($groupe->getSalle()) $rooms[$id][$groupe->getSalle()->getId()] = ['id' => $groupe->getSalle()->getId(), 'libelle' => $groupe->getSalle()->getLibelle()];
        }
        // Coachs de l'organisation, plus toute personne qui encadre un groupe du projet
        // (ex. un responsable d'école affecté comme coach) : sinon ses groupes seraient invisibles.
        $coachs = $this->userRepository->findAllByEcoleOrRole($liste->getEcole(), Role::COACH->value);
        foreach ($coachs as $c) unset($affectes[$c->getId()]);
        $coachs = [...$coachs, ...array_values($affectes)];
        $results = array_map(static fn (User $c) => [
            'id' => $c->getId(), 'nom' => $c->getNom(), 'prenom' => $c->getPrenom(),
            'salles' => array_values($rooms[$c->getId()] ?? []), 'nbGroupes' => $counts[$c->getId()] ?? 0,
        ], $coachs);
        usort($results, static fn ($a, $b) => strnatcasecmp($a['nom'].' '.$a['prenom'], $b['nom'].' '.$b['prenom']));
        return RestResponse::linearResponse($results, count($results), JsonResponse::HTTP_OK);
    }

    /** Ajoute un 2e coach dans une salle : il reprend les groupes cochés de cette salle. */
    #[Route('/api/ajouter-coach-salle', name: 'api_ajouter_coach_salle', methods: ['POST'])]
    public function ajouterCoachSalle(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $liste = $this->listeRepository->find(filter_var($data['liste'] ?? null, FILTER_VALIDATE_INT) ?: 0) ?? throw $this->createNotFoundException('Liste introuvable.');
        $salle = $this->salleRepository->find(filter_var($data['salle'] ?? null, FILTER_VALIDATE_INT) ?: 0) ?? throw $this->createNotFoundException('Salle introuvable.');
        $coach = $this->userRepository->find(filter_var($data['coach'] ?? null, FILTER_VALIDATE_INT) ?: 0) ?? throw $this->createNotFoundException('Coach introuvable.');
        $ids = $data['groupes'] ?? null;
        if (!is_array($ids)) throw new \InvalidArgumentException('Groupes invalides.');
        $groupes = [];
        foreach (array_unique($ids) as $id) {
            $groupes[] = $this->groupeRepository->find(filter_var($id, FILTER_VALIDATE_INT) ?: 0) ?? throw new \InvalidArgumentException('Groupe introuvable.');
        }
        $n = $this->coachService->addCoachToRoom($liste, $salle, $coach, $groupes);
        return RestResponse::requestResponse($n.' groupe(s) confiés à '.trim($coach->getNom().' '.$coach->getPrenom()).' dans la salle '.$salle->getLibelle().'.', $n, JsonResponse::HTTP_OK);
    }

    /** Remplace le coach d'une salle par un coach libre : ses groupes, sa salle et sa place dans les jurys. */
    #[Route('/api/remplacer-coach', name: 'api_remplacer_coach', methods: ['PATCH'])]
    public function remplacerCoach(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $liste = $this->listeRepository->find(filter_var($data['liste'] ?? null, FILTER_VALIDATE_INT) ?: 0) ?? throw $this->createNotFoundException('Liste introuvable.');
        $ancien = $this->userRepository->find(filter_var($data['ancien'] ?? null, FILTER_VALIDATE_INT) ?: 0) ?? throw $this->createNotFoundException('Coach introuvable.');
        $nouveau = $this->userRepository->find(filter_var($data['nouveau'] ?? null, FILTER_VALIDATE_INT) ?: 0) ?? throw $this->createNotFoundException('Coach introuvable.');
        $n = $this->coachService->replaceCoach($liste, $ancien, $nouveau);
        return RestResponse::requestResponse("$n groupe(s) confiés à ".trim($nouveau->getNom().' '.$nouveau->getPrenom()).', dans la même salle.', $n, JsonResponse::HTTP_OK);
    }

    #[Route('/api/except-one-coach', name: 'app_coach_except_one', methods: ['GET'])]
    public function findAllExceptOne(Request $request): JsonResponse
    {
        $groupeId = $request->query->getInt('groupe', 0);
        $groupe = $this->groupeRepository->find($groupeId);
        $coachs = $this->userRepository->findAllByEcoleOrRole($groupe->getListe()->getEcole(), Role::COACH->value);

        $roomsByCoach = [];
        $groupsByCoach = [];
        foreach ($this->groupeRepository->findAllByListe($groupe->getListe()) as $assigned) {
            $coachId = $assigned->getCoach()?->getId();
            if ($coachId) $groupsByCoach[$coachId] = ($groupsByCoach[$coachId] ?? 0) + 1;
            $room = $assigned->getSalle();
            if ($coachId && $room && !$room->isArchived()) {
                $roomsByCoach[$coachId][$room->getId()] = ['id' => $room->getId(), 'libelle' => $room->getLibelle()];
            }
        }
        $dtos = [];
        foreach ($coachs as $coach) {
            $coach && $coach !== $groupe->getCoach() ? $dtos[] = (new CoachRequestDto())->toDto($coach) : null;
        }

        $results = [];
        foreach ($dtos as $r) {
            $results[] = [
                'id' => $r->getId(),
                'nom' => $r->getNom(),
                'prenom' => $r->getPrenom(),
                'salles' => array_values($roomsByCoach[$r->getId()] ?? []),
                // Groupes déjà confiés à ce coach dans la liste (pour choisir à qui transférer un groupe).
                'nbGroupes' => $groupsByCoach[$r->getId()] ?? 0,
            ];
        }
        $totalItems = count($coachs);

        return RestResponse::linearResponse($results, $totalItems, JsonResponse::HTTP_OK);
    }

}
