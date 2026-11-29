<?php

namespace App\Service;

use App\Entity\Etudiant;
use App\Entity\Liste;
use App\Repository\GroupeRepository;
use App\Repository\JuryRepository;
use App\Repository\ListeRepository;
use App\Repository\SalleRepository;
use App\Repository\EtudiantRepository;
use App\Service\ClasseService;
use FPDF;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Worksheet\PageSetup;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class ExportService{
    // Couleurs de la charte Groopoo (sans « # », format attendu par PhpSpreadsheet).
    private const PETROL = '104547';
    private const PETROL_CLAIR = 'E7F0F0';
    private const JAUNE = 'F3B700';
    private const GRIS_CLAIR = 'F5F7F7';
    private const BORDURE = 'DFE5E5';
    private const TEXTE = '202A2B';

    private $salleRepository;
    private $groupeRepository;
    private $listeRepository;
    private $juryRepository;
    private $etudiantRepository;
    private $groupService;
    private FinalisteService $finalistes;
    public function __construct(JuryRepository $juryRepository, GroupeService $groupService, EtudiantRepository $etudiantRepository, SalleRepository $salleRepository, ListeRepository $listeRepository, GroupeRepository $groupeRepository, ?FinalisteService $finalistes = null)
    {
        // Repli (tests, construction manuelle) : le classement n'a besoin que du dépôt des groupes.
        $this->finalistes = $finalistes ?? new FinalisteService($groupeRepository);
        $this->salleRepository = $salleRepository;
        $this->groupeRepository = $groupeRepository;
        $this->listeRepository = $listeRepository;
        $this->juryRepository = $juryRepository;
        $this->etudiantRepository = $etudiantRepository;
        $this->groupService = $groupService;
    }

    public function extractNumberFromGroupName(string $groupName): ?int
    {
        if (preg_match('/\d+/', $groupName, $matches)) {
            return (int)$matches[0];
        }

        return null;
    }

    public function makePdf($liste): string
    {
        $listeT = $this->listeRepository->find($liste);
        $groupes = $listeT->getGroupes();
        
        $pdf = new FPDF('L');
        $pdf->AddPage();
        $pdf->SetFont('Arial', 'B', 14);
        $pdf->Cell(0, 10, $listeT->getLibelle(), 0, 1, 'C');

        foreach ($groupes as $g) {
            $pdf->Ln(10);
            $pdf->SetFont('Arial', 'B', 12);
            $pdf->Cell(0, 10, $g->getLibelle(), 0, 1);

            $pdf->SetFont('Arial', '', 10);
            $pdf->Cell(40, 10, 'Nom', 1);
            $pdf->Cell(50, 10, 'Prenom', 1); 
            $pdf->Cell(50, 10, 'Classe', 1);
            $pdf->Cell(30, 10, 'Emargement 1', 1);
            $pdf->Cell(30, 10, 'Emargement 2', 1);
            $pdf->Ln(); 

            foreach ($g->getEtudiant() as $etudiant) {
                $pdf->Cell(40, 10, $etudiant->getNom(), 1); 
                $pdf->Cell(50, 10, $etudiant->getPrenom(), 1);
                $pdf->Cell(50, 10, $etudiant->getClasse()->getLibelle(), 1);  
                $pdf->Cell(30, 10, '', 1);  
                $pdf->Cell(30, 10, '', 1);    
                $pdf->Ln();
            }
        }

        return $pdf->Output('S');
    }

    /** Émargements manqués de l'étudiant sur les journées de cette liste (ceux qui comptent dans la note). */
    public static function absencesDansListe(\App\Entity\Etudiant $etd, Liste $liste): int
    {
        $n = 0;
        foreach ($etd->getAbsences() as $absence) {
            if (!$absence->isArchived() && $absence->getJour()?->getListe() === $liste) $n++;
        }
        return $n;
    }

    /** @param ?int $coachId seulement les groupes de ce coach (« Exporter ses groupes ») */
    public function makeSheet(Liste $liste, $motif, ?int $coachId = null)
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $groupes = $this->groupeRepository->findAllByListe($liste);
        if ($coachId) {
            $groupes = array_values(array_filter($groupes, static fn ($g) => $g->getCoach()?->getId() === $coachId));
        }
                
        $resultats = $motif == 'results';
        $derniere = $resultats ? 'K' : 'E';
        $row = 1;
        foreach ($groupes as $group) {
            $sheet->setCellValue('A'.$row, $group->getLibelle());
            if($resultats){
                $sheet->setCellValue('B'.$row, $group->getNote());
            }
            $this->styleLigneGroupe($sheet, "A{$row}:{$derniere}{$row}");
            if ($resultats) {
                // Note du groupe mise en avant en jaune.
                $sheet->getStyle('B'.$row)->applyFromArray([
                    'font' => ['color' => ['rgb' => self::TEXTE]],
                    'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => self::JAUNE]],
                    'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER],
                ]);
                $sheet->getStyle('B'.$row)->getNumberFormat()->setFormatCode('0.00');
            }
            $row++;
            $sheet->setCellValue('A'.$row, 'Nom');
            $sheet->setCellValue('B'.$row, 'Prenom');
            $sheet->setCellValue('C'.$row, 'Classe');

            if($motif == 'results'){
                $sheet->setCellValue('D'.$row, 'Sexe');
                $sheet->setCellValue('E'.$row, 'Niveau');
                $sheet->setCellValue('F'.$row, 'Filiere');
                $sheet->setCellValue('G'.$row, 'Matricule');
                $sheet->setCellValue('H'.$row, 'Note individuelle');
                $sheet->setCellValue('I'.$row, 'Note finale');
                $sheet->setCellValue('J'.$row, 'Absences');
                $sheet->setCellValue('K'.$row, 'Nationalité');
            }else{
                $sheet->setCellValue('D'.$row, 'Emargement 1');
                $sheet->setCellValue('E'.$row, 'Emargement 2');
            }
            $this->styleEntete($sheet, "A{$row}:{$derniere}{$row}");
            $debut = $row + 1;

            foreach ($group->getEtudiant() as $etd) {
                $row++;
                $sheet->setCellValue('A'.$row, $etd->getNom());
                $sheet->setCellValue('B'.$row, $etd->getPrenom());
                $sheet->setCellValue('C'.$row, $etd->getClasse()->getLibelle());
                if($motif == 'results'){
                    $sheet->setCellValue('D'.$row, $etd->getSexe());
                    $sheet->setCellValue('E'.$row, $etd->getClasse()->getNiveau()->getLibelle());
                    $sheet->setCellValue('F'.$row, $etd->getClasse()->getFiliere()->getLibelle());
                    $sheet->setCellValue('G'.$row, $etd->getMatricule());
                    $sheet->setCellValue('H'.$row, $etd->getNoteEtd());
                    $sheet->setCellValue('I'.$row, $etd->getNoteFinal());
                    $sheet->setCellValue('J'.$row, self::absencesDansListe($etd, $liste));
                    $sheet->setCellValue('K'.$row, $etd->getNationalite());
                }
            }
            if ($row >= $debut) {
                $this->styleLignes($sheet, $debut, $row, $derniere);
                if ($resultats) {
                    $sheet->getStyle("H{$debut}:I{$row}")->getNumberFormat()->setFormatCode('0.00');
                    $sheet->getStyle("D{$debut}:K{$row}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
                    $sheet->getStyle("F{$debut}:F{$row}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_LEFT);
                    $sheet->getStyle("K{$debut}:K{$row}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_LEFT);
                } else {
                    // Place pour signer.
                    for ($r = $debut; $r <= $row; $r++) $sheet->getRowDimension($r)->setRowHeight(26);
                }
            }
            $row+=2;
        }

        $largeurs = $resultats
            ? ['A' => 22, 'B' => 26, 'C' => 14, 'D' => 8, 'E' => 12, 'F' => 26, 'G' => 16, 'H' => 17, 'I' => 13, 'J' => 11, 'K' => 18]
            : ['A' => 24, 'B' => 28, 'C' => 16, 'D' => 22, 'E' => 22];
        $this->mettreEnPage($sheet, $resultats ? 'Résultats' : 'Groupes', $largeurs, $resultats);

        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), $liste->getLibelle().'.xlsx');
        $writer->save($temp_file);

        return $temp_file;
    }

    /** Bandeau du groupe : fond Petrol, texte blanc gras. */
    private function styleLigneGroupe(Worksheet $sheet, string $plage): void
    {
        $sheet->getStyle($plage)->applyFromArray([
            'font' => ['bold' => true, 'size' => 12, 'color' => ['rgb' => 'FFFFFF']],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => self::PETROL]],
            'alignment' => ['vertical' => Alignment::VERTICAL_CENTER],
        ]);
        $sheet->getRowDimension((int) preg_replace('/\D/', '', explode(':', $plage)[0]))->setRowHeight(22);
    }

    /** En-tête des colonnes : fond Petrol clair, texte Petrol gras, filet Petrol dessous. */
    private function styleEntete(Worksheet $sheet, string $plage): void
    {
        $sheet->getStyle($plage)->applyFromArray([
            'font' => ['bold' => true, 'color' => ['rgb' => self::PETROL]],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => self::PETROL_CLAIR]],
            'alignment' => ['vertical' => Alignment::VERTICAL_CENTER, 'wrapText' => true],
            'borders' => ['bottom' => ['borderStyle' => Border::BORDER_MEDIUM, 'color' => ['rgb' => self::PETROL]]],
        ]);
    }

    /** Lignes étudiants : bordures fines grises, une ligne sur deux en gris clair. */
    private function styleLignes(Worksheet $sheet, int $debut, int $fin, string $derniere): void
    {
        $sheet->getStyle("A{$debut}:{$derniere}{$fin}")->applyFromArray([
            'font' => ['color' => ['rgb' => self::TEXTE]],
            'alignment' => ['vertical' => Alignment::VERTICAL_CENTER],
            'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['rgb' => self::BORDURE]]],
        ]);
        for ($r = $debut + 1; $r <= $fin; $r += 2) {
            $sheet->getStyle("A{$r}:{$derniere}{$r}")->getFill()
                ->setFillType(Fill::FILL_SOLID)->getStartColor()->setRGB(self::GRIS_CLAIR);
        }
    }

    /** Largeurs, police, impression (une page en largeur, paysage pour les résultats). */
    private function mettreEnPage(Worksheet $sheet, string $titre, array $largeurs, bool $paysage): void
    {
        $sheet->setTitle($titre);
        $sheet->getParent()->getDefaultStyle()->getFont()->setName('Calibri')->setSize(11);
        foreach ($largeurs as $col => $l) $sheet->getColumnDimension($col)->setWidth($l);
        $sheet->setShowGridlines(false);
        $setup = $sheet->getPageSetup();
        $setup->setOrientation($paysage ? PageSetup::ORIENTATION_LANDSCAPE : PageSetup::ORIENTATION_PORTRAIT);
        $setup->setPaperSize(PageSetup::PAPERSIZE_A4);
        $setup->setFitToWidth(1)->setFitToHeight(0);
        $sheet->getPageMargins()->setTop(0.5)->setBottom(0.5)->setLeft(0.4)->setRight(0.4);
        $sheet->getHeaderFooter()->setOddFooter('&L&8Groopoo&R&8Page &P / &N');
    }

    public function makeSheetPerClasse(Liste $liste)
    {
        $etudiants = [];
        foreach($liste->getGroupes() as $g){
            $etudiants = array_merge($etudiants, $g->getEtudiant()->toArray());
        }
        $existingClasses = [];
        foreach($etudiants as $e){
            in_array($e->getClasse(), $existingClasses, false) ? null : $existingClasses[] = $e->getClasse();
        }

        $spreadsheet = new Spreadsheet();
        $sheetIndex = 0;
        foreach($existingClasses as $classe){
            $filteredEtds = array_filter($etudiants, function (Etudiant $etudiant) use ($classe) {
                return $etudiant->getClasse() === $classe;});

            $sheetIndex>0 ? $spreadsheet->createSheet():null;
            $spreadsheet->setActiveSheetIndex($sheetIndex);
            $sheet = $spreadsheet->getActiveSheet();
            $sheet->setTitle($classe->getLibelle());

            $row = 3;
            $sheet->setCellValue('A1', $classe->getLibelle());
            $sheet->setCellValue('A2', 'Nom');
            $sheet->setCellValue('B2', 'Prenom');
            $sheet->setCellValue('C2', 'Classe');
            $sheet->setCellValue('D2', 'Sexe');
            $sheet->setCellValue('E2', 'Niveau');
            $sheet->setCellValue('F2', 'Filiere');
            $sheet->setCellValue('G2', 'Matricule');
            $sheet->setCellValue('H2', 'Note individuelle');
            $sheet->setCellValue('I2', 'Note finale');
            $sheet->setCellValue('J2', 'Absences');
            $sheet->setCellValue('K2', 'Nationalité');

            foreach($filteredEtds as $etd){
                $sheet->setCellValue('A'.$row, $etd->getNom());
                $sheet->setCellValue('B'.$row, $etd->getPrenom());
                $sheet->setCellValue('C'.$row, $etd->getClasse()->getLibelle());
                $sheet->setCellValue('D'.$row, $etd->getSexe());
                $sheet->setCellValue('E'.$row, $etd->getClasse()->getNiveau()->getLibelle());
                $sheet->setCellValue('F'.$row, $etd->getClasse()->getFiliere()->getLibelle());
                $sheet->setCellValue('G'.$row, $etd->getMatricule());
                $sheet->setCellValue('H'.$row, $etd->getNoteEtd());
                $sheet->setCellValue('I'.$row, $etd->getNoteFinal());
                $sheet->setCellValue('J'.$row, self::absencesDansListe($etd, $liste));
                $sheet->setCellValue('K'.$row, $etd->getNationalite());
                $row++;
            }
            $sheetIndex++;
        }
        
        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), $liste->getLibelle().'.xlsx');
        $writer->save($temp_file);

        return $temp_file;
    }

    public function makeSheetGrpsPerClasse(Liste $liste)
    {
        $etudiants = [];
        foreach($liste->getGroupes() as $g){
            $etudiants = array_merge($etudiants, $g->getEtudiant()->toArray());
        }
        $existingClasses = [];
        foreach($etudiants as $e){
            in_array($e->getClasse(), $existingClasses, false) ? null : $existingClasses[] = $e->getClasse();
        }

        $spreadsheet = new Spreadsheet();
        $sheetIndex = 0;
        foreach($existingClasses as $classe){
            $filteredEtds = array_filter($etudiants, function (Etudiant $etudiant) use ($classe) {
                return $etudiant->getClasse() === $classe;});

            $sheetIndex>0 ? $spreadsheet->createSheet():null;
            $spreadsheet->setActiveSheetIndex($sheetIndex);
            $sheet = $spreadsheet->getActiveSheet();
            $sheet->setTitle($classe->getLibelle());

            $row = 3;
            $sheet->setCellValue('A1', $classe->getLibelle());
            $sheet->setCellValue('A2', 'Matricule');
            $sheet->setCellValue('B2', 'Nom');
            $sheet->setCellValue('C2', 'Prenom');
            $sheet->setCellValue('D2', 'Groupe');
            $sheet->setCellValue('E2', 'Salle');

            foreach($filteredEtds as $etd){
                $sheet->setCellValue('A'.$row, $etd->getMatricule());
                $sheet->setCellValue('B'.$row, $etd->getNom());
                $sheet->setCellValue('C'.$row, $etd->getPrenom());
                $sheet->setCellValue('D'.$row, $etd->getGroupe()->getLibelle());
                $sheet->setCellValue('E'.$row, $etd->getGroupe()->getSalle()->getLibelle());
                $row++;
            }
            $sheetIndex++;
        }
        
        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), $liste->getLibelle().'Repartition par Classe.xlsx');
        $writer->save($temp_file);

        return $temp_file;
    }

    public function makeSheetPerSalle(Liste $liste)
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $salles = $this->salleRepository->findAllByEcoleUnarchived($liste->getEcole());
        $wrtcnt = false;
                
        $row = 1;
        foreach ($salles as $salle) {
            $groupes = $this->groupeRepository->findAllByListeGroupeSalleUnArchived($liste, $salle);
            if(count($groupes) >0){
                $sheet->setCellValue('A'.$row, $salle->getLibelle());
                $row++;
                $wrtcnt = true;
                
                $coachGrp = $groupes[0]->getCoach() ? 
                            $groupes[0]->getCoach()->getNom().''.$groupes[0]->getCoach()->getPrenom() : '';
                $sheet->setCellValue('A'.$row, 'Coach:');
                $sheet->setCellValue('B'.$row, $coachGrp);
                $row++;
                
                $sheet->mergeCells("A{$row}:E{$row}");
                $groupNames = '';
                foreach ($groupes as $group) {
                    $groupNames .= $this->extractNumberFromGroupName($group->getLibelle()) . ' - ';
                }
                $groupNames = rtrim($groupNames, ' - ');
                $sheet->setCellValue('A'.$row, $groupNames);
                $row+=2;
            }
        }
        if(!$wrtcnt){$sheet->setCellValue('A1', "Aucune salle n'a encore été attribuée. Cette attribution se fait en même temps que celle des coachs.");}

        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), $liste->getLibelle().'- Repartition des Coachs.xlsx');
        $writer->save($temp_file);

        return $temp_file;
    }

    public function makeSheetPerJury(Liste $liste)
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $jurys = $this->juryRepository->findAllNotFinalByListeUnarchived($liste);
                
        $row = 1;
        foreach ($jurys as $jury) {
            $sheet->mergeCells("A{$row}:A".($row+1));
            $sheet->setCellValue('A'.$row, $jury->getLibelle());
            $row2=$row;
            foreach($jury->getCoaches() as $coach){
                $sheet->setCellValue('B'.$row2, $coach->getNom().' '.$coach->getPrenom());
                $row2++;
            }
            $row+=2;
            
            $sheet->mergeCells("A{$row}:E{$row}");
            $groupNames = '';
            foreach ($jury->getGroupes() as $group) {
                $groupNames .= $this->extractNumberFromGroupName($group->getLibelle()) . ' - ';
            }
            $groupNames = rtrim($groupNames, ' - ');
            $sheet->setCellValue('A'.$row, $groupNames);
            $row+=2;
        }

        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), $liste->getLibelle().'- Repartition des Jury.xlsx');
        $writer->save($temp_file);

        return $temp_file;
    }

    public function makeFinalJurySheet(Liste $liste, string $mode = '100')
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $jury = $this->juryRepository->findFinalistJuryByList($liste);
        if (!$jury) {
            throw new \InvalidArgumentException('Aucun jury finaliste disponible pour cette liste');
        }
                
        $row = 1;
        $sheet->mergeCells("A{$row}:A".($row+1));
        $sheet->setCellValue('A'.$row, $jury->getLibelle());
        $row+=2;
        foreach($jury->getCoaches() as $coach){
            $sheet->setCellValue('A'.$row, $coach->getNom().' '.$coach->getPrenom());
            $row++;
        }
            
        $sheet->mergeCells("B1:E1");
        $groupNames = '';
        // « final » : les finalistes retenus (étape 6) ; « 100 » et « 2 » gardent leur comportement d'origine.
        $ranked = match ($mode) {
            'final' => array_map(static fn (array $i) => $i['groupe'], $this->finalistes->classement($liste, 'final', 0)),
            '2' => $this->groupService->getArrayTopNPerCoach($liste, 2),
            default => $this->groupService->getTop100GroupesByNote($this->groupeRepository->findAllByListe($liste)),
        };
        foreach ($ranked as $group) {
            $groupNames .= $group->getLibelle().' - ';
        }
        $groupNames = rtrim($groupNames, ' - ');
        $sheet->setCellValue('B1', $groupNames !== '' ? $groupNames : ($mode === 'final' ? 'Aucun finaliste retenu' : ''));

        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), $liste->getLibelle().'- Jury Finalistes.xlsx');
        $writer->save($temp_file);

        return $temp_file;
    }
    
    public function makeSheetEtudiantListe(array $etudiants)
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setCellValue('A1', 'Nom')
            ->setCellValue('B1', 'Prenom')
            ->setCellValue('C1', 'Classe')
            ->setCellValue('D1', 'Sexe')
            ->setCellValue('E1', 'Niveau')
            ->setCellValue('F1', 'Filiere')
            ->setCellValue('G1', 'Matricule')
            ->setCellValue('H1', 'Nationalité');

        $row = 2;
        foreach($etudiants as $etd){
            $sheet->setCellValue('A'.$row, $etd['Nom'])
                    ->setCellValue('B'.$row, $etd['Prenom'])
                    ->setCellValue('C'.$row, $etd['Classe'])
                    ->setCellValue('D'.$row, $etd['Sexe'])
                    ->setCellValue('E'.$row, $etd['Niveau'])
                    ->setCellValue('F'.$row, $etd['Filiere'])
                    ->setCellValue('G'.$row, $etd['Matricule'])
                    ->setCellValue('H'.$row, $etd['Nationalite'] ?? '');

            $row++;
        }
        
        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), 'etdListe.xlsx');
        $writer->save($temp_file);

        return $temp_file;
    }

    public function makeFinalistesSheet(Liste $liste, string $mode, int $n)
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setCellValue('A1', 'Groupe')
            ->setCellValue('B1', 'Note')
            ->setCellValue('C1', 'Coach')
            ->setCellValue('D1', 'Theme')
            ->setCellValue('E1', 'Jury')
            ->setCellValue('F1', 'Rubrique')
            ->setCellValue('G1', 'Finaliste');
        $row = 2;

        // Nouvelles rubriques (classement au choix) ; « 100 » et « 2 » gardent leur comportement d'origine.
        if (in_array($mode, \App\Service\FinalisteService::RUBRIQUES, true)) {
            $items = $this->finalistes->classement($liste, $mode, $n);
        } else {
            $groupes = $mode == '100'
                ? $this->groupService->getTop100GroupesByNote($this->groupeRepository->findAllByListe($liste))
                : $this->groupService->getArrayTopNPerCoach($liste, $n);
            $items = array_map(static fn ($g) => ['groupe' => $g, 'rubrique' => null], $groupes);
        }

        foreach (array_map([\App\Service\FinalisteService::class, 'row'], $items) as $grp) {
            $sheet->setCellValue('A'.$row, $grp['libelle'])
                    ->setCellValue('B'.$row, $grp['note'])
                    ->setCellValue('C'.$row, $grp['coach'] ?? 'Non affecté')
                    ->setCellValue('D'.$row, $grp['theme'] ?? 'Non affecté')
                    ->setCellValue('E'.$row, $grp['jury'] ?? '')
                    ->setCellValue('F'.$row, $grp['rubrique'] ?? '')
                    ->setCellValue('G'.$row, $grp['final'] ? 'Oui' : '');
            $row++;
        }

        $writer = new Xlsx($spreadsheet);
        $temp_file = tempnam(sys_get_temp_dir(), 'Finalistes.xlsx');
        $writer->save($temp_file);

        return $temp_file;
    }
}
