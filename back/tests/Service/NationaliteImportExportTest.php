<?php

namespace App\Tests\Service;

use App\Controller\ListeController;
use App\Entity\{Classe, Ecole, Etudiant, Filiere, Groupe, Liste, Niveau};
use App\Repository\{ClasseRepository, EtudiantRepository, FiliereRepository, NiveauRepository, GroupeRepository};
use App\Service\{ExportService, GroupeService};
use Doctrine\ORM\EntityManagerInterface;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PHPUnit\Framework\TestCase;

final class NationaliteImportExportTest extends TestCase
{
    private function row(): array
    {
        return ['Matricule'=>'ISM-001','Nom'=>'DOE','Prenom'=>'Jane','Sexe'=>'Féminin','Classe'=>'L3-CPD','Niveau'=>'Licence 3','Filiere'=>'CPD'];
    }

    private function service(array &$saved, ?Etudiant $existing = null): GroupeService
    {
        $service=(new \ReflectionClass(GroupeService::class))->newInstanceWithoutConstructor();
        $manager=$this->createMock(EntityManagerInterface::class);
        $manager->method('persist')->willReturnCallback(static function ($entity) use (&$saved) { if ($entity instanceof Etudiant) $saved[]=$entity; });
        $classes=$this->createMock(ClasseRepository::class);
        $classes->method('findAllByEcole')->willReturn([(new Classe())->setLibelle('L3-CPD')]);
        $students=$this->createMock(EtudiantRepository::class);
        $students->method('findByMatricule')->willReturn($existing);
        $filieres=$this->createMock(FiliereRepository::class);
        $filieres->method('findAllByEcole')->willReturn([]);
        $niveaux=$this->createMock(NiveauRepository::class);
        $niveaux->method('findAll')->willReturn([]);
        foreach (['entityManager'=>$manager,'classeRepository'=>$classes,'etudiantRepository'=>$students,'filiereRepository'=>$filieres,'niveauRepository'=>$niveaux] as $property=>$value) {
            (new \ReflectionProperty($service,$property))->setValue($service,$value);
        }
        return $service;
    }

    /** @dataProvider generationNationalities */
    public function testGenerationStoresNationalityOrKeepsKnownValue(?string $imported, ?string $known, ?string $expected): void
    {
        $saved=[];
        $existing=$known === null ? null : (new Etudiant())->setMatricule('ISM-001')->setNom('DOE')->setPrenom('Jane')->setSexe('Féminin')->setNationalite($known);
        $service=$this->service($saved,$existing);
        $row=$this->row();
        if ($imported !== null) $row['Nationalite']=$imported;
        (new \ReflectionMethod($service,'loadEtudiants'))->invoke($service,[$row],new Ecole());
        self::assertSame($expected,$saved[0]->getNationalite());
    }

    public function generationNationalities(): array
    {
        return [[' Sénégalaise ',null,'Sénégalaise'],[null,null,null],['',null,null],['','Camerounaise','Camerounaise'],[null,'Camerounaise','Camerounaise'],['Congolaise','Camerounaise','Congolaise']];
    }

    public function testGroupImportStoresNationality(): void
    {
        $saved=[]; $service=$this->service($saved);
        $student=array_change_key_case($this->row(),CASE_LOWER)+['nationalite'=>' Sénégalaise '];
        $service->manageImports([['groupName'=>'Groupe A','etudiants'=>[$student]]],new Liste(),new Ecole());
        self::assertSame('Sénégalaise',$saved[0]->getNationalite());
    }

    public function testGroupImportAssignsTheCoachAndRoomFromTheFile(): void
    {
        $saved=[]; $service=$this->service($saved);
        $coach=(new \App\Entity\User())->setNom('NDINGA')->setPrenom('Christ-Ferly');
        (new \ReflectionProperty(\App\Entity\User::class,'id'))->setValue($coach,7);
        $room=(new \App\Entity\Salle())->setLibelle('Salle 4')->setId('4');
        $resolver=$this->createMock(\App\Service\GroupImportCoachResolver::class);
        $resolver->expects(self::once())->method('resolve')->willReturn([0=>['coach'=>$coach,'room'=>$room]]);
        $coaches=$this->createMock(\App\Service\CoachService::class);
        $coaches->expects(self::once())->method('makeJury')->with(self::isInstanceOf(Liste::class),[$coach]);
        (new \ReflectionProperty($service,'coachResolver'))->setValue($service,$resolver);
        (new \ReflectionProperty($service,'coachService'))->setValue($service,$coaches);
        $student=array_change_key_case($this->row(),CASE_LOWER);
        $other=['matricule'=>'ISM-002']+$student;
        $liste=new Liste();
        $service->manageImports([
            ['groupName'=>'L2 - Groupe 31','coach'=>'NDINGA Christ-Ferly','etudiants'=>[$student]],
            ['groupName'=>'L2 - Groupe 82','etudiants'=>[$other]],
        ],$liste,new Ecole());
        $group=$saved[0]->getGroupe();
        self::assertSame($coach,$group->getCoach());
        self::assertSame($room,$group->getSalle());
        self::assertTrue($coach->getListes()->contains($liste));
        self::assertNull($saved[1]->getGroupe()->getCoach(), 'groupe sans coach dans le fichier');
    }

    public function testImportStoresAbsencesWithoutComputingAnyNote(): void
    {
        $saved=[]; $service=$this->service($saved);
        $absent=array_change_key_case($this->row(),CASE_LOWER)+['absences'=>'3'];
        $present=['matricule'=>'ISM-002','absences'=>'']+$absent;
        $service->manageImports([['groupName'=>'Groupe A','groupNote'=>14,'etudiants'=>[$absent,$present]]],new Liste(),new Ecole());
        self::assertSame(3,$saved[0]->getAbsencesImportees());
        self::assertNull($saved[1]->getAbsencesImportees());
        self::assertSame((new \App\Entity\Etudiant())->getNoteEtd(),$saved[0]->getNoteEtd(),'aucune note calculée à l’import');
    }

    public function testInvalidAbsencesBlockTheImport(): void
    {
        $saved=[]; $service=$this->service($saved);
        $student=array_change_key_case($this->row(),CASE_LOWER)+['absences'=>'1,5'];
        $this->expectExceptionMessage('ISM-001 : absences invalides');
        $service->manageImports([['groupName'=>'Groupe A','etudiants'=>[$student]]],new Liste(),new Ecole());
    }

    public function testInvalidNationalityIsRejectedBeforeGroupImport(): void
    {
        $saved=[]; $service=$this->service($saved);
        $student=array_change_key_case($this->row(),CASE_LOWER)+['nationalite'=>str_repeat('a',61)];
        $this->expectException(\InvalidArgumentException::class);
        $service->manageImports([['groupName'=>'Groupe A','etudiants'=>[$student]]],new Liste(),new Ecole());
    }

    public function testBothExcelTemplatesContainNationality(): void
    {
        $controller=(new \ReflectionClass(ListeController::class))->newInstanceWithoutConstructor();
        foreach (['makeTemplateSheet'=>1,'makeImportTemplateSheet'=>2] as $method=>$headerRow) {
            $response=$controller->$method(); $file=$response->getFile()->getPathname();
            try {
                $sheet=IOFactory::load($file)->getActiveSheet();
                self::assertSame('Nationalité (facultative)',$sheet->getCell('H'.$headerRow)->getValue());
                self::assertEmpty($sheet->getCell('H'.($headerRow+2))->getValue());
                self::assertSame('Sénégalaise',$sheet->getCell('H'.($headerRow+1))->getValue());
            } finally { unlink($file); }
        }
    }

    public function testStudentExportKeepsNationalityAndOldFilesStillExport(): void
    {
        $service=(new \ReflectionClass(ExportService::class))->newInstanceWithoutConstructor();
        $file=$service->makeSheetEtudiantListe([$this->row()+['Nationalite'=>'Sénégalaise'],$this->row()]);
        try {
            $sheet=IOFactory::load($file)->getActiveSheet();
            self::assertSame('Nationalité',$sheet->getCell('H1')->getValue());
            self::assertSame('Sénégalaise',$sheet->getCell('H2')->getValue());
            self::assertContains($sheet->getCell('H3')->getValue(),['',null]);
        } finally { unlink($file); }
    }

    public function testClassAndGroupExportsIncludeNationality(): void
    {
        $class=(new Classe())->setLibelle('L3-CPD')->setNiveau((new Niveau())->setLibelle('Licence 3'))->setFiliere((new Filiere())->setLibelle('CPD'));
        $student=(new Etudiant())->setMatricule('ISM-001')->setNom('DOE')->setPrenom('Jane')->setSexe('Féminin')->setClasse($class)->setNationalite('Sénégalaise')->setNoteEtd(12)->setNoteFinal(13);
        $group=(new Groupe())->setLibelle('Groupe A')->addEtudiant($student);
        $liste=(new Liste())->setLibelle('Export test')->addGroupe($group);
        // 2 absences comptées sur cette liste ; une archivée et une d'une autre liste ne comptent pas.
        $jour=(new \App\Entity\Jour())->setListe($liste); $autre=(new \App\Entity\Jour())->setListe(new Liste());
        foreach ([[$jour,false],[$jour,false],[$jour,true],[$autre,false]] as [$j,$archived]) {
            $student->addAbsence((new \App\Entity\Absence())->setJour($j)->setArchived($archived));
        }
        $service=(new \ReflectionClass(ExportService::class))->newInstanceWithoutConstructor();
        $groups=$this->createMock(GroupeRepository::class);
        $groups->method('findAllByListe')->willReturn([$group]);
        (new \ReflectionProperty($service,'groupeRepository'))->setValue($service,$groups);
        foreach ([$service->makeSheetPerClasse($liste),$service->makeSheet($liste,'results')] as $file) {
            try {
                $sheet=IOFactory::load($file)->getActiveSheet();
                self::assertSame(['Note individuelle','Note finale','Absences','Nationalité'],
                    [$sheet->getCell('H2')->getValue(),$sheet->getCell('I2')->getValue(),$sheet->getCell('J2')->getValue(),$sheet->getCell('K2')->getValue()]);
                self::assertSame([12.0,13.0,2,'Sénégalaise'],
                    [$sheet->getCell('H3')->getValue(),$sheet->getCell('I3')->getValue(),$sheet->getCell('J3')->getValue(),$sheet->getCell('K3')->getValue()]);
            } finally { unlink($file); }
        }
    }
}
