<?php

namespace App\Controller;

use App\Controller\Dto\Response\ListeResponseDto;
use App\Controller\Dto\RestResponse as DtoRestResponse;
use App\Entity\Etudiant;
use App\Entity\Groupe;
use App\Entity\Liste;
use App\Repository\AnneeRepository;
use App\Repository\ListeRepository;
use App\Repository\ClasseRepository;
use App\Repository\CoachRepository;
use App\Repository\EcoleRepository;
use App\Repository\EtudiantRepository;
use App\Repository\FiliereRepository;
use App\Repository\GroupeRepository;
use App\Repository\NiveauRepository;
use App\Repository\SalleRepository;
use App\Repository\UserRepository;
use App\Service\ExportService;
use Doctrine\ORM\EntityManagerInterface;
use FPDF;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use RestResponse;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\ResponseHeaderBag;
use Symfony\Component\Routing\Attribute\Route;

class ListeController extends AbstractController
{
    private $listeRepository;
    private $ecoleRepository;
    private $userRepository;
    private $entityManager;
    private $exportService;

    public function __construct(EntityManagerInterface $entityManager, UserRepository $userRepository, EcoleRepository $ecoleRepository, ExportService $exportService, ListeRepository $listeRepository)
    {
        $this->listeRepository = $listeRepository;
        $this->userRepository = $userRepository;
        $this->entityManager = $entityManager;
        $this->exportService = $exportService;
        $this->ecoleRepository = $ecoleRepository;
    }

    #[Route('/api/liste-transfer', name: 'api_liste_transfer', methods: ['PATCH'])]
    public function transferListe(Request $request): JsonResponse
    {
        $ecoleId = $request->query->getInt('ecole', 0);
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        $ecole = $this->ecoleRepository->find($ecoleId);

        if ($liste && $ecole){
            $liste->setEcole($ecole);
            $ecole->addListe($liste);
            $this->ecoleRepository->addOrUpdate($ecole);
            $this->listeRepository->addOrUpdate($liste);

            return DtoRestResponse::requestResponse('liste transferer', 0, JsonResponse::HTTP_OK);
        } 
        
        return DtoRestResponse::requestResponse('Liste ou école introuvable', 1, JsonResponse::HTTP_NOT_FOUND);
    }
    
    #[Route('/api/liste-delete', name: 'api_liste_delete', methods: ['DELETE'])]
    public function deleteListe(Request $request): JsonResponse
    {
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        if (!$liste) {
            throw $this->createNotFoundException('Liste introuvable');
        }
        foreach($liste->getGroupes() as $grp){
            foreach($grp->getEtudiant() as $etd){
                foreach($etd->getAbsences() as $abs){
                    $this->entityManager->remove($abs);
                }
                $this->entityManager->remove($etd);
            }
            $this->entityManager->remove($grp);
            $this->entityManager->flush();
        }
        foreach($liste->getJours() as $jr){
            $this->entityManager->remove($jr);
        }
        foreach($liste->getJuries() as $jury){
            $this->entityManager->remove($jury);
        }
        $this->entityManager->flush();

        if($this->listeRepository->deleteById($listeId)){
            return DtoRestResponse::requestResponse('liste supprimer avec success', 0, JsonResponse::HTTP_OK);
        }

        return DtoRestResponse::requestResponse('liste non-trouve', 1, JsonResponse::HTTP_OK);
    }

    #[Route('/api/liste', name: 'api_liste', methods: ['GET'])]
    public function listerListes(Request $request, ListeRepository $listeRepository, AnneeRepository $anneeRepository): JsonResponse
    {
        $page = $request->query->getInt('page', 0);
        $limit = $request->query->getInt('limit', 10);
        $keyword = $request->query->getString('keyword', '');
        $annee = $request->query->getInt('annee', 0);
        $ecole = $request->query->getInt('ecole', 0);
        $complete = $request->query->getInt('complete', 0);
        $coach = $request->query->getInt('coach', 0);
        $archived = $request->query->getInt('archived', 0);

        $coach == 0? $user = null : $user = $this->userRepository->find($coach);
        $annee == 0? $annee = null : null;
        $ecole == 0? $ecole = null : null; 
        $listes = $listeRepository->findAllPaginated($page, $limit, $keyword, $annee, $ecole, $complete, $user, $archived);
        
        $dtos = [];
        foreach ($listes as $liste) {
            $dtos[] = (new ListeResponseDto())->toDto($liste);
        }
        $results = [];
        foreach ($dtos as $r) {
            $results[] = [
                'id' => $r->getId(),
                'libelle' => $r->getLibelle(),
                'critere' => $r->getCritere(),
                'annee' => $r->getAnnee(),
                'ecole' => $r->getEcole(),
                'ecoleId' => $r->getEcoleId(),
                'date' => $r->getDate(),
                'isComplet' => $r->isComplete(),
                'isImport' => $r->isImported()
            ];
        }

        $totalItems = $listes->count();
        $totalPages = ceil($totalItems / $limit);

        return DtoRestResponse::paginateResponse($results, $page, $totalItems, $totalPages, JsonResponse::HTTP_OK);
    }

    #[Route('/api/liste-find', name: 'api_liste_find', methods: ['GET'])]
    public function findListe(Request $request): JsonResponse
    {
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        if($liste != null){
            $dto = (new ListeResponseDto())->toDto($liste); 
            $dto = [
                    'id' => $dto->getId(),
                    'libelle' => $dto->getLibelle(),
                    'critere' => $dto->getCritere(),
                    'annee' => $dto->getAnnee(),
                    'ecole' => $dto->getEcole(),
                    'ecoleId' => $dto->getEcoleId(),
                    'date' => $dto->getDate(),
                    'count' => $dto->getCount(),
                    'isComplet' => $dto->isComplete(),
                    'isArchived' => $dto->isArchived(),
                    'isImport' => $dto->isImported()
                ];
        }

        return DtoRestResponse::linearResponse($dto, 1, JsonResponse::HTTP_OK);
    }

    #[Route('/api/liste-modif', name: 'api_liste_modif', methods: ['PATCH'])]
    public function archiveList(Request $request): JsonResponse
    {
        $listeId = $request->query->getInt('liste', 0);
        $keyword = $request->query->getString('keyword', '');
        $motif = $request->query->getString('motif', '');

        $liste = $this->listeRepository->find($listeId);
        if($keyword != ''){
            if($this->listeRepository->findByLibelle($keyword)){
                return DtoRestResponse::requestResponse('Cette liste existe deja', 1, JsonResponse::HTTP_OK);
            }
            $liste->setLibelle($keyword);
        }else if($motif == 'verr'){
            $liste->setComplete(true);
        }else if($motif == 'deverr'){
            $liste->setComplete(false);
        }else{
            $liste->setArchived(!$liste->isArchived());
        }

        $this->listeRepository->addOrUpdate($liste);
        
        return DtoRestResponse::requestResponse('List has been modified', 0, JsonResponse::HTTP_OK);
    }

    #[Route('/api/template', name: 'api_template', methods: ['GET'])]
    public function makeTemplateSheet():BinaryFileResponse
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
                
        $row = 1;
        $sheet->setCellValue('A'.$row, 'Matricule')
                ->setCellValue('B'.$row, 'Nom')
                ->setCellValue('C'.$row, 'Prenom')
                ->setCellValue('D'.$row, 'Sexe')
                ->setCellValue('E'.$row, 'Classe')
                ->setCellValue('F'.$row, 'Niveau')
                ->setCellValue('G'.$row, 'Filiere')
                ->setCellValue('H'.$row, 'Nationalité (facultative)')

                ->setCellValue('A2', 'ISM2223/DK-30820')
                ->setCellValue('B2', 'LY')
                ->setCellValue('C2', 'Abdoulaye')
                ->setCellValue('D2', 'Masculin')
                ->setCellValue('E2', 'L2-CDSD')
                ->setCellValue('F2', 'LICENCE 2')
                ->setCellValue('G2', 'CDSD')
                ->setCellValue('H2', 'Sénégalaise')

                ->setCellValue('A3', 'ISM2223/DK-30805')
                ->setCellValue('B3', 'DOE')
                ->setCellValue('C3', 'John')
                ->setCellValue('D3', 'Féminin')
                ->setCellValue('E3', 'L1-MAIE')
                ->setCellValue('F3', 'LICENCE 1')
                ->setCellValue('G3', 'MAIE')
                ->setCellValue('H3', '');

        $sheet->getColumnDimension('H')->setWidth(30);
        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), 'Band-It template.xlsx');
        $writer->save($temp_file);

        return new BinaryFileResponse($temp_file);
    }

    #[Route('/api/template-import', name: 'api_template_import', methods: ['GET'])]
    public function makeImportTemplateSheet():BinaryFileResponse
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
                
        // Ligne du groupe : nom | note | coach (NOM Prénom) | salle facultative.
        $sheet->setCellValue('A1', 'L3 - Groupe 1')
                ->setCellValue('B1', 17)
                ->setCellValue('C1', 'DIOP Awa')
                ->setCellValue('D1', 'Salle 1');
        $sheet->getStyle('A1:D1')->getFont()->setBold(true);
        $sheet->setCellValue('A2', 'Matricule')
                ->setCellValue('B2', 'Nom')
                ->setCellValue('C2', 'Prénom')
                ->setCellValue('D2', 'Sexe')
                ->setCellValue('E2', 'Classe')
                ->setCellValue('F2', 'Niveau')
                ->setCellValue('G2', 'Filière')
                ->setCellValue('H2', 'Nationalité (facultative)')
                ->setCellValue('I2', 'Absences (facultatif)');
        $sheet->setCellValue('A3', 'ISM2223/DK-00001')
                ->setCellValue('B3', 'Doe')
                ->setCellValue('C3', 'John')
                ->setCellValue('D3', 'Masculin')
                ->setCellValue('E3', 'L3-GLRS')
                ->setCellValue('F3', 'LICENCE 3')
                ->setCellValue('G3', 'GLRS')
                ->setCellValue('H3', 'Sénégalaise')
                ->setCellValue('I3', 1);
        $sheet->setCellValue('A4', 'ISM2223/DK-00002')
                ->setCellValue('B4', 'Grace')
                ->setCellValue('C4', 'Mary')
                ->setCellValue('D4', 'Féminin')
                ->setCellValue('E4', 'L2-TTL')
                ->setCellValue('F4', 'LICENCE 2')
                ->setCellValue('G4', 'TTL')
                ->setCellValue('H4', '');

        $sheet->getColumnDimension('H')->setWidth(30);
        foreach (['A' => 18, 'C' => 22, 'I' => 22] as $column => $width) {
            $sheet->getColumnDimension($column)->setWidth($width);
        }
        $sheet->setTitle('Groupes');

        // Seule la première feuille est importée : les instructions ne sont jamais lues comme des données.
        $help = $spreadsheet->createSheet()->setTitle('Instructions');
        $lines = [
            'Importer des groupes existants',
            '',
            'Pour chaque groupe, une ligne de titre puis la ligne d’en-têtes et les étudiants :',
            'Colonne A : nom du groupe (ex. « Groupe 12 » ou « L2 - Groupe 31 »).',
            'Colonne B : note du groupe sur 20 (0 si pas encore notée).',
            'Colonne C : coach du groupe, « NOM Prénom » tel qu’enregistré dans Groopoo (facultatif).',
            'Colonne D : salle du coach (facultative). Vide : une salle libre de l’école est attribuée automatiquement.',
            '',
            'Le coach doit avoir un compte Coach rattaché à l’organisation choisie lors de l’import.',
            'Majuscules, accents, tirets et ordre des mots ne comptent pas (« Christ Ferly Ndinga » = « NDINGA Christ-Ferly »).',
            'Un coach n’a qu’une salle par liste, et une salle n’a qu’un coach.',
            'Si un coach ou une salle n’est pas reconnu, rien n’est importé et la liste des problèmes s’affiche.',
            'Les jurys sont créés automatiquement à partir des coachs, comme dans « Coachs & Jurys ».',
            '',
            'Colonne « Absences (facultatif) » : nombre d’émargements manqués par l’étudiant (2 émargements par journée : matin et après-midi).',
            'À chaque journée créée ensuite (Journées > Nouvelle journée), l’étudiant est coché absent à l’émargement 1, puis à l’émargement 2, jusqu’à épuiser ce nombre.',
            'Aucune note n’est calculée à l’import : les notes s’attribuent ensuite dans Notes, en tenant compte de ces absences.',
            '',
            'Remplacez les exemples (DIOP Awa, Salle 1, étudiants) par vos données avant l’import.',
        ];
        foreach ($lines as $index => $line) {
            $help->setCellValue('A'.($index + 1), $line);
        }
        $help->getStyle('A1')->getFont()->setBold(true)->setSize(13);
        $help->getColumnDimension('A')->setWidth(110);
        $spreadsheet->setActiveSheetIndex(0);

        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), 'Band-It import template.xlsx');
        $writer->save($temp_file);

        return new BinaryFileResponse($temp_file);
    }

    #[Route('/api/liste-export', name: 'api_liste_export', methods: ['GET'])]
    public function exportExcel(Request $request): BinaryFileResponse
    {
        $motif = $request->query->getString('motif', '');
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        if($motif == 'classes'){$excelFile = $this->exportService->makeSheetPerClasse($liste);}
        else if($motif == 'alloc'){$excelFile = $this->exportService->makeSheetGrpsPerClasse($liste);}
        // coach : seulement ses groupes (menu « ⋯ » d'un coach, étape Groupes). Le coach est contrôlé par ApiScopeSubscriber.
        else{$excelFile = $this->exportService->makeSheet($liste, $motif, $request->query->getInt('coach', 0) ?: null);}

        return new BinaryFileResponse($excelFile);
    }

    #[Route('/api/coach-export', name: 'api_coach_export', methods: ['GET'])]
    public function exportExcelPerSalle(Request $request): BinaryFileResponse
    {
        $motif = $request->query->getString('motif', '');
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        $motif == 'salle' ? $excelFile = $this->exportService->makeSheetPerSalle($liste) : $excelFile = $this->exportService->makeSheetPerJury($liste);

        return new BinaryFileResponse($excelFile);
    }

    #[Route('/api/liste-export-pdf', name: 'api_liste_export_pdf', methods: ['GET'])]
    public function exportPdf(Request $request): Response
    {
        $listeId = $request->query->getInt('liste', 0);
        $liste = $this->listeRepository->find($listeId);
        $pdfContent = $this->exportService->makePdf($listeId);

        $response = new Response($pdfContent);
        $response->headers->set('Content-Type', 'application/pdf');
        $response->headers->set('Content-Disposition', 'attachment; filename="' . $liste->getLibelle() . '.pdf"');
        $response->headers->set('X-Liste-Libelle', $liste->getLibelle());

        return $response;
    }

}
