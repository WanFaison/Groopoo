<?php

namespace App\Controller;

use App\Controller\Dto\Response\JourResponseDto;
use App\Controller\Dto\RestResponse;
use App\Entity\Jour;
use App\Repository\AbsenceRepository;
use App\Repository\JourRepository;
use App\Repository\ListeRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

class JourController extends AbstractController
{
    private $jourRepository;
    private $listeRepository;
    private $absenceRepository;
    private $entityManager;

    public function __construct(EntityManagerInterface $entityManager, JourRepository $jourRepository, ListeRepository $listeRepository, AbsenceRepository $absenceRepository)
    {
        $this->jourRepository = $jourRepository;
        $this->listeRepository = $listeRepository;
        $this->absenceRepository = $absenceRepository;
        $this->entityManager = $entityManager;
    }

    #[Route('/api/find-jour', name: 'app_find_jour', methods: ['GET'])]
    public function findJour(Request $request, \App\Service\JourPointageService $pointage): JsonResponse
    {
        $jourId = $request->query->getInt('jour', 0);
        $jour = $this->jourRepository->find($jourId);
        $dto = (new JourResponseDto())->toDto($jour);
        $result = [
            'id' => $dto->getId(),
            'libelle' => $dto->getLibelle(),
            'date' => $dto->getDate(),
            'pointage' => $pointage->describe($jour, $this->currentUser()),
        ];

        return RestResponse::findRequestResponse('Journee found', $result, JsonResponse::HTTP_OK);
    }

    #[Route('/api/lister-jour', name: 'app_lister_jour', methods: ['GET'])]
    public function listerJours(Request $request, \App\Service\JourPointageService $pointage): JsonResponse
    {
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);

        $dtos=[];
        $jours = $this->jourRepository->findAllByListeAndUnarchived($liste);
        $moi = $this->currentUser();
        $attendus = $jours ? $pointage->coachsAttendus($jours[0]) : [];
        $results = [];
        foreach($jours as $j){
            $r = (new JourResponseDto())->toDto($j);
            $results[] = [
                'id' => $r->getId(),
                'libelle' => $r->getLibelle(),
                'date' => $r->getDate(),
                'pointage' => $pointage->describe($j, $moi, $attendus),
            ];
        }
        $totalItems = $liste->getJours()->count();

        return RestResponse::linearResponse($results, $totalItems, JsonResponse::HTTP_OK);
    }

    #[Route('/api/add-jour/{liste}', name: 'app_add_jour', methods: ['POST'])]
    public function addJours(Request $request, int $liste, \App\Service\ImportedAbsenceService $importedAbsences): JsonResponse
    {
        $data = $request->toArray();
        $y = $data['year'] ?? null;
        $m = $data['month'] ?? null;
        $d = $data['day'] ?? null;
        $dateStr = $y.'-'.$m.'-'.$d;
        $liste = $this->listeRepository->find($liste);
        $date = \DateTime::createFromFormat('Y-m-d', $dateStr);

        if($date){
            foreach($liste->getJours() as $j){
                if($j->getDate()->format('Y-m-d') == $dateStr){
                    return RestResponse::requestResponse('Un jour existe déjà avec cette date et correspondant à la liste actuelle',
                                                            1, JsonResponse::HTTP_OK);
                }
            }
            $jour = new Jour();
            $jour->setDate($date);
            $jour->setArchived(false);
            $jour->setListe($liste);
            $jour->setLibelle('Journée '.(1+$liste->getJours()->count()));

            $this->jourRepository->addOrUpdate($jour);
            // Absences de l'import de liste existante : cochées « absent » sur cette nouvelle journée.
            $placed = $importedAbsences->placeOn($jour);
            return RestResponse::requestResponse($placed
                ? "Jour ajouté avec succès. $placed absence(s) issue(s) de l’import cochée(s) dans l’émargement."
                : 'Jour ajouté avec succès', 0, JsonResponse::HTTP_OK);
        }
        return RestResponse::requestResponse('Date invalide', 1, JsonResponse::HTTP_OK);
    }

    /**
     * Le compte connecté signale qu'il a fait (ou non) l'émargement de ses groupes pour cette journée.
     * Un signalement par compte : celui d'un coach n'efface pas celui des autres.
     */
    #[Route('/api/jour-pointage', name: 'api_jour_pointage', methods: ['PATCH'])]
    public function signalerPointage(Request $request, \App\Service\JourPointageService $pointage): JsonResponse
    {
        $data = $request->toArray();
        $jour = $this->jourRepository->find(filter_var($data['jour'] ?? null, FILTER_VALIDATE_INT) ?: 0)
            ?? throw $this->createNotFoundException('Journée introuvable');
        if (!is_bool($data['pointee'] ?? null)) {
            throw new \InvalidArgumentException('Indiquez si la journée est pointée.');
        }
        $liste = $jour->getListe();
        if ($liste && ($liste->isArchived() || $liste->isComplete())) {
            throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Cette liste est verrouillée ou archivée.');
        }
        $moi = $this->currentUser() ?? throw $this->createAccessDeniedException();
        $pointage->set($jour, $moi, $data['pointee']);
        return RestResponse::requestResponse($data['pointee'] ? 'Pointage enregistré' : 'Pointage annulé', $pointage->describe($jour, $moi), JsonResponse::HTTP_OK);
    }

    private function currentUser(): ?\App\Entity\User
    {
        $user = $this->getUser();
        return $user instanceof \App\Entity\User ? $user : null;
    }

    /**
     * « Modifier la date… » d'une journée. Les journées sont renumérotées dans l'ordre des dates.
     * Refusé si une autre journée du projet a déjà cette date.
     */
    #[Route('/api/jour-date', name: 'api_jour_date', methods: ['PATCH'])]
    public function changerDate(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $jour = $this->jourRepository->find((int) ($data['jour'] ?? 0)) ?? throw $this->createNotFoundException('Journée introuvable');
        $date = \DateTime::createFromFormat('!Y-m-d', (string) ($data['date'] ?? ''));
        if (!$date || $date->format('Y-m-d') !== ($data['date'] ?? null)) {
            throw new \InvalidArgumentException('Date invalide.');
        }
        $liste = $jour->getListe();
        foreach ($liste->getJours() as $j) {
            if ($j !== $jour && !$j->isArchived() && $j->getDate()?->format('Y-m-d') === $date->format('Y-m-d')) {
                throw new \InvalidArgumentException('Une autre journée du projet a déjà cette date.');
            }
        }
        $jour->setDate($date);
        $this->jourRepository->addOrUpdate($jour);
        $this->reOrderJours($this->jourRepository->findAllByListeAndUnarchived($liste));
        return RestResponse::requestResponse('Date de la journée modifiée.', 0, JsonResponse::HTTP_OK);
    }

    #[Route('/api/jour-modif', name: 'api_jour_modif', methods: ['PATCH'])]
    public function archiveJr(Request $request): JsonResponse
    {
        $jourId = $request->query->getInt('jour', 0);

        $jour = $this->jourRepository->find($jourId);
        $liste = $jour->getListe();
        foreach($jour->getAbsences() as $abs){
            $this->entityManager->remove($abs);
        }
        $this->entityManager->flush();
        $this->jourRepository->deleteById($jourId);
        $this->reOrderJours($this->jourRepository->findAllByListeAndUnarchived($liste));
        
        return RestResponse::requestResponse('Jour has been updated', 0, JsonResponse::HTTP_OK);
    }

    public function sortByDate(array $jrs): array
    {
        usort($jrs, function ($a, $b) {
            $dateA = $a->getDate(); 
            $dateB = $b->getDate();

            if ($dateA === null) return 1; // Push null dates to the end
            if ($dateB === null) return -1;
            
            return $dateA <=> $dateB;
        });

        return $jrs;
    }

    public function reOrderJours(array $jrs)
    {
        $i = 1;
        foreach($this->sortByDate($jrs) as $j){
            $j->setLibelle('Journée '.$i);
            $this->jourRepository->addOrUpdate($j);
            $i++;
        }
    }
}
