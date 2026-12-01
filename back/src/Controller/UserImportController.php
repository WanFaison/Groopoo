<?php
namespace App\Controller;

use App\Repository\EcoleRepository;
use App\Service\UserImportService;
use PhpOffice\PhpSpreadsheet\{Spreadsheet, Writer\Xlsx, Cell\DataType};
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\{Request, JsonResponse, BinaryFileResponse, ResponseHeaderBag};
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Import de comptes : administrateur (tous profils), ou Responsable d'école (coachs et visiteurs de son organisation). */
final class UserImportController extends AbstractController
{
    #[Route('/api/import-users', name: 'api_import_users', methods: ['POST'])]
    public function import(Request $request, UserImportService $service): JsonResponse
    {
        $rows = $request->toArray()['users'] ?? null;
        if (!is_array($rows)) throw new \InvalidArgumentException('Liste d’utilisateurs invalide.');
        $acteur = $this->getUser();
        \App\Service\Perimetre::exiger($acteur instanceof \App\Entity\User && (\App\Service\Perimetre::estAdmin($acteur) || \App\Service\Perimetre::estResponsable($acteur)));
        return new JsonResponse(['message'=>'Utilisateurs créés.', 'data'=>$service->import($rows, \App\Service\Perimetre::estAdmin($acteur) ? null : $acteur)], 201, ['Cache-Control'=>'no-store']);
    }

    #[Route('/api/users-import-template', name: 'api_users_import_template', methods: ['GET'])]
    #[IsGranted('ROLE_ADMIN')]
    public function template(EcoleRepository $schools): BinaryFileResponse
    {
        $book = new Spreadsheet(); $sheet = $book->getActiveSheet()->setTitle('Utilisateurs');
        $available = $schools->findAllUnarchived();
        $schoolId = $available ? (string)$available[0]->getId() : 'Mon organisation';
        $sheet->fromArray([
            ['Nom','Prénom','Email','Profil','Organisations','Téléphone (facultatif)'],
            ['Exemple','Responsable','responsable@example.test','Responsable d’école',$schoolId,''],
            ['Exemple','Coach','coach@example.test','Coach',$schoolId,''],
            ['Exemple','Visiteur','visiteur@example.test','Visiteur',$schoolId,''],
        ]);
        $sheet->getStyle('A1:F1')->getFont()->setBold(true);
        $sheet->freezePane('A2'); $sheet->setAutoFilter('A1:F4');
        foreach (range('A','F') as $column) $sheet->getColumnDimension($column)->setAutoSize(true);
        $reference = $book->createSheet()->setTitle('Organisations');
        $reference->fromArray([['ID','Organisation']]);
        foreach ($available as $index=>$school) {
            $reference->setCellValue('A'.($index+2), $school->getId());
            $reference->setCellValueExplicit('B'.($index+2), $school->getLibelle(), DataType::TYPE_STRING);
        }
        $reference->getColumnDimension('B')->setWidth(55);
        $help = $book->createSheet()->setTitle('Instructions');
        $help->fromArray([
            ['Importer les utilisateurs'],
            ['Remplacez les trois lignes d’exemple par vos utilisateurs réels. Conservez les en-têtes.'],
            ['Profils autorisés : Responsable d’école, Coach, Visiteur. Aucun administrateur global par import.'],
            ['Organisations : indiquez un nom ou un ID existant. Un nom inconnu sera créé automatiquement. Séparez plusieurs organisations par un point-virgule. Les organisations existantes restent inchangées.'],
            ['Une organisation est obligatoire pour un Responsable d’école ou un Coach, facultative pour un Visiteur.'],
            ['Le téléphone est facultatif. Maximum 200 utilisateurs par fichier.'],
            ['Chaque email doit être unique. Un compte existant ne sera pas modifié.'],
            ['Après l’import, téléchargez les identifiants générés pour les communiquer aux utilisateurs.'],
        ]);
        $help->getColumnDimension('A')->setWidth(110); $help->getStyle('A1:A8')->getAlignment()->setWrapText(true);
        foreach (range(1,8) as $row) $help->getRowDimension($row)->setRowHeight(35);
        $book->setActiveSheetIndex(0);
        $file = tempnam(sys_get_temp_dir(), 'groopoo-users-');
        (new Xlsx($book))->save($file);
        $response = new BinaryFileResponse($file);
        $response->headers->set('Cache-Control', 'private, no-store');
        $response->headers->set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $response->setContentDisposition(ResponseHeaderBag::DISPOSITION_ATTACHMENT, 'Groopoo_modele_utilisateurs.xlsx');
        return $response->deleteFileAfterSend(true);
    }
}
