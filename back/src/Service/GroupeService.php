<?php

namespace App\Service;

use App\Entity\Groupe;
use App\Entity\Liste;
use App\Entity\Etudiant;
use App\Entity\Filiere;
use App\Entity\Classe;
use App\Entity\Niveau;
use App\Entity\Ecole;
use App\Repository\GroupeRepository;
use App\Repository\FiliereRepository;
use App\Repository\NiveauRepository;
use App\Repository\ClasseRepository;
use App\Repository\EcoleRepository;
use App\Repository\AnneeRepository;
use App\Repository\ListeRepository;
use App\Repository\EtudiantRepository;
use App\Repository\AbsenceRepository;
use App\Controller\Dto\Response\EtudiantResponseDto;
use App\Controller\Dto\Request\EtudiantRequestDto;
use App\Controller\Dto\Response\GroupeResponseDto;
use Doctrine\ORM\EntityManagerInterface;

class GroupeService{
    private $entityManager;
    private $groupeRepository;
    private $filiereRepository;
    private $niveauRepository;
    private $classeRepository;
    private $ecoleRepository;
    private $anneeRepository;
    private $listeRepository;
    private $etudiantRepository;
    private $absenceRepository;
    private $coachService;
    private ?GroupImportCoachResolver $coachResolver = null;
    /** 2 émargements par journée : de quoi couvrir 100 journées. */
    private const MAX_IMPORTED_ABSENCES = 200;
    public function __construct(EntityManagerInterface $entityManager, CoachService $coachService, AbsenceRepository $absenceRepository, EtudiantRepository $etudiantRepository, ListeRepository $listeRepository, AnneeRepository $anneeRepository, EcoleRepository $ecoleRepository, ClasseRepository $classeRepository, NiveauRepository $niveauRepository, FiliereRepository $filiereRepository, GroupeRepository $groupeRepository, ?GroupImportCoachResolver $coachResolver = null)
    {
        $this->coachResolver = $coachResolver;
        $this->entityManager = $entityManager;
        $this->groupeRepository = $groupeRepository;
        $this->filiereRepository = $filiereRepository;
        $this->niveauRepository = $niveauRepository;
        $this->classeRepository = $classeRepository;
        $this->ecoleRepository = $ecoleRepository;
        $this->listeRepository = $listeRepository;
        $this->etudiantRepository = $etudiantRepository;
        $this->absenceRepository = $absenceRepository;
        $this->anneeRepository = $anneeRepository;
        $this->coachService = $coachService;
    }

    public function reDoGrps($criteres, $etudiants, $taille, Liste $liste)
    {
        $this->validateTaille($taille);
        $this->validateCriteria($criteres ?? [], (int) $taille);
        if ($etudiants && $liste->getGroupes()->isEmpty()) {
            throw new \InvalidArgumentException('Aucun groupe à redistribuer');
        }
        $etds = $etudiants;
        $tlaEtds = count($etds);

        shuffle($etds);
        $num = 1;
        if ($tlaEtds > 0){
            foreach ($liste->getGroupes()->toArray() as $g) {
                $t = 0;
                $group = [];
                $this->clearEtds($g);

                if(!empty($criteres)){
                    foreach (($criteres['filiere'] ?? []) as $crit) {
                        if(isset($crit['choix']) && trim((string) $crit['choix']) !== ''){
                            if($crit['choix'] == -1){
                                $fnum = 0;
                                while((count($group) < $taille) && ($fnum < count($etds))){
                                    if(!$this->checkLoad($group, 'filiere', $etds[$fnum]->getClasse()->getFiliere(), 1)){
                                        $group[] = $etds[$fnum];
                                        $g->addEtudiant($group[count($group) - 1]);
                                        unset($etds[$fnum]);
                                        $etds = array_values($etds);
                                        $fnum--;
                                    }
                                    $fnum++;
                                }
                            }else{
                                $tailleLeft = $this->checkTaille($crit['taille']);
                                $filiere = $this->filiereRepository->find($crit['choix']);
                                $filteredEtds = array_filter($etds, function (Etudiant $etudiant) use ($filiere) {
                                                return $etudiant->getClasse()->getFiliere() === $filiere;
                                                });
                                if((count($crit['niveau'] ?? [])<1)){
                                    $etdToAdd = min($tailleLeft, count($filteredEtds));
                                    for ($i = 0; $i < $etdToAdd; $i++) {
                                        if((count($group) < $taille)){
                                            $group[] = array_shift($filteredEtds);
                                            $g->addEtudiant($group[count($group) - 1]);
                                            unset($etds[array_search($group[count($group) - 1], $etds)]);
                                            $etds = array_values($etds);
                                        }
                                        
                                    }
                                }else{
                                    foreach($crit['niveau'] as $niv){
                                        if(isset($niv['choix']) && trim((string) $niv['choix']) !== ''){
                                            $niveau = $this->niveauRepository->find($niv['choix']);
                                            $filteredEtds = array_filter($filteredEtds, function (Etudiant $etudiant) use ($niveau) {
                                                            return $etudiant->getClasse()->getNiveau() === $niveau;
                                                            });
                                            $miniTaille = $this->checkTaille($niv['taille']);
                                            $etdToAdd = min($miniTaille, count($filteredEtds));
                                            $tailleLeft -= $etdToAdd;
                                            for ($i = 0; $i < $etdToAdd; $i++) {
                                                if((count($group) < $taille)){
                                                    $group[] = array_shift($filteredEtds);
                                                    $g->addEtudiant($group[count($group) - 1]);
                                                    unset($etds[array_search($group[count($group) - 1], $etds)]);
                                                    $etds = array_values($etds);
                                                }
                                                
                                            }
                                        }
                                    }
                                    $filteredEtds = array_filter($etds, function (Etudiant $etudiant) use ($filiere) {
                                                    return $etudiant->getClasse()->getFiliere() === $filiere;
                                                    });
                                    $etdToAdd = min($tailleLeft, count($filteredEtds));
                                    for ($i = 0; $i < $etdToAdd; $i++) {
                                        if((count($group) < $taille)){
                                            $group[] = array_shift($filteredEtds);
                                            $g->addEtudiant($group[count($group) - 1]);
                                            unset($etds[array_search($group[count($group) - 1], $etds)]);
                                            $etds = array_values($etds);
                                        }  
                                    }
                                }
                            }
                            
                        }
                    }
        
                    foreach (($criteres['classe'] ?? []) as $crit) {
                        if(isset($crit['choix']) && trim((string) $crit['choix']) !== ''){
                            if($crit['choix'] == -1){
                                $fnum = 0;
                                while((count($group) < $taille) && ($fnum < count($etds))){
                                    if(!$this->checkLoad($group, 'classe', $etds[$fnum]->getClasse(), 1)){
                                        $group[] = $etds[$fnum];
                                        $g->addEtudiant($group[count($group) - 1]);
                                        unset($etds[$fnum]);
                                        $etds = array_values($etds);
                                        $fnum--;
                                    }
                                    $fnum++;
                                }
                            }else{
                                $tailleLeft = $this->checkTaille($crit['taille']);
                                $classe = $this->classeRepository->find($crit['choix']);
                                $filteredEtds = array_filter($etds, function (Etudiant $etudiant) use ($classe) {
                                                return $etudiant->getClasse() === $classe;
                                                });
                                $etdToAdd = min($tailleLeft, count($filteredEtds));
                                for ($i = 0; $i < $etdToAdd; $i++) {
                                    if((count($group) < $taille)){
                                        $group[] = array_shift($filteredEtds);
                                        $g->addEtudiant($group[count($group) - 1]);
                                        unset($etds[array_search($group[count($group) - 1], $etds)]);
                                        $etds = array_values($etds);
                                    }
                                    
                                }
                            }
                        
                        }
                    }
        
                    foreach (($criteres['niveau'] ?? []) as $crit) {
                        if(isset($crit['choix']) && trim((string) $crit['choix']) !== ''){
                            if($crit['choix'] == -1){
                                $fnum = 0;
                                while((count($group) < $taille) && ($fnum < count($etds))){
                                    if(!$this->checkLoad($group, 'niveau', $etds[$fnum]->getClasse()->getNiveau(), 1)){
                                        $group[] = $etds[$fnum];
                                        $g->addEtudiant($group[count($group) - 1]);
                                        unset($etds[$fnum]);
                                        $etds = array_values($etds);
                                        $fnum--;
                                    }
                                    $fnum++;
                                }
                            }else{
                                $tailleLeft = $this->checkTaille($crit['taille']);
                                $niveau = $this->niveauRepository->find($crit['choix']);
                                $filteredEtds = array_filter($etds, function (Etudiant $etudiant) use ($niveau) {
                                                return $etudiant->getClasse()->getNiveau() === $niveau;
                                                });
                                $etdToAdd = min($tailleLeft, count($filteredEtds));
                                for ($i = 0; $i < $etdToAdd; $i++) {
                                    if((count($group) < $taille)){
                                        $group[] = array_shift($filteredEtds);
                                        $g->addEtudiant($group[count($group) - 1]);
                                        unset($etds[array_search($group[count($group) - 1], $etds)]);
                                        $etds = array_values($etds);
                                    }
                                    
                                }
                            }
                            
                        }
                    }
                }
    
                while((count($group) < $taille) && ($t < count($etds))){
                    if (!$this->checkFinal($group, $etds[$t], $criteres)){
                        $group[] = $etds[$t];
                        $g->addEtudiant($etds[$t]);
                        unset($etds[$t]);
                        $etds = array_values($etds);
                        $t = -1;
                    }
                    $t++;
                }
                
                if (!$group && $etds) {
                    throw new \InvalidArgumentException('Les critères empêchent la répartition');
                }
                $g->setTaille(count($g->getEtudiant()));
                $this->entityManager->persist($g);
                $tlaEtds -= count($g->getEtudiant());

                if($num % 10 === 0){
                    $this->entityManager->flush();
                }
                $num++; 
            }
            if ($etds) {
                throw new \InvalidArgumentException('Les critères dépassent la capacité des groupes existants');
            }
            (new SexeGroupBalancer())->balance($liste->getGroupes()->toArray(), $criteres ?? [], (int) $taille);
            $this->entityManager->flush();
        }
    }

    private function clearEtds(Groupe $groupe): void
    {
        $etudiants = $groupe->getEtudiant();

        foreach ($etudiants as $etudiant) {
            $groupe->removeEtudiant($etudiant); 
        }
        $this->entityManager->flush();
    }

    private function checkLoad($group, $property, $propertyElt, $propertyMax): bool
    {   
        $i = 0;
        switch ($property) {
            case 'niveau':
                foreach($group as $etd){
                    if($etd->getClasse()->getNiveau() == $propertyElt){
                        $i++;
                    }
                    if($i === $propertyMax){
                        return true;
                    }
                }
                break;
            
            case 'filiere':
                foreach($group as $etd){
                    if($etd->getClasse()->getFiliere() == $propertyElt){
                        $i++;
                    }
                    if($i === $propertyMax){
                        return true;
                    }
                }
                break;
            
            case 'classe':
                foreach($group as $etd){
                    if($etd->getClasse() == $propertyElt){
                        $i++;
                    }
                    if($i === $propertyMax){
                        return true;
                    }
                }
                break;
            
            default:
                return false;
                break;
        }

        return false;
    }

    private function checkTaille($givenTaille):int
    {
        if(!isset($givenTaille) || trim($givenTaille) === ''){
            return 1;
        }
        return intval($givenTaille);
    }

    private function checkFinal($group, Etudiant $etudiant, $criteres):bool
    {
        if(!empty($criteres)){
            foreach (($criteres['niveau'] ?? []) as $crit) {
                if ((int) ($crit['choix'] ?? 0) <= 0 || (int) ($crit['taille'] ?? 0) < 1) {
                    continue;
                }
                $i=0;
                $niveau = $this->niveauRepository->find($crit['choix']);
                foreach($group as $etd){
                    if(($etd->getClasse()->getNiveau() == $etudiant->getClasse()->getNiveau()) && ($etudiant->getClasse()->getNiveau() == $niveau)){
                        $i++;
                    }
                    if($i >= (int) $crit['taille']){
                        return true;
                    }
                }
            }
            
            foreach (($criteres['filiere'] ?? []) as $crit) {
                if ((int) ($crit['choix'] ?? 0) <= 0 || (int) ($crit['taille'] ?? 0) < 1) {
                    continue;
                }
                $i=0;
                $filiere = $this->filiereRepository->find($crit['choix']);
                foreach($group as $etd){
                    if(($etd->getClasse()->getFiliere() == $etudiant->getClasse()->getFiliere()) && ($etudiant->getClasse()->getFiliere() == $filiere)){
                        $i++;
                    }
                    if($i >= (int) $crit['taille']){
                        return true;
                    }
                }
            }
    
            foreach (($criteres['classe'] ?? []) as $crit) {
                if ((int) ($crit['choix'] ?? 0) <= 0 || (int) ($crit['taille'] ?? 0) < 1) {
                    continue;
                }
                $i=0;
                $classe = $this->classeRepository->find($crit['choix']);
                foreach($group as $etd){
                    if(($etd->getClasse() == $etudiant->getClasse()) && ($etudiant->getClasse() == $classe)){
                        $i++;
                    }
                    if($i >= (int) $crit['taille']){
                        return true;
                    }
                }
            } 
        }   

        return false;
    }

    public function grpJourDto($groups, $jour):array
    {
        $results = [];
        foreach($groups as $g){
            $etds = [];
            foreach($g->getEtudiant() as $e){
                $eds = (new EtudiantRequestDto())->toDto($e, $this->absenceRepository->findAllByJourAndEtudiant($jour, $e));
                $etds[] = [
                    'id' => $eds->getId(),
                    'matricule' => $eds->getMatricule(),
                    'nom' => $eds->getNom(),
                    'prenom' => $eds->getPrenom(),
                    'classe' => $eds->getClasse(),
                    'groupe' => $eds->getGroupe(),
                    'emargement1' => $eds->getEmargement1(),
                    'emargement2' => $eds->getEmargement2()
                ];
            }

            $dto = (new GroupeResponseDto())->toDto($g, $etds);
            $results[] = [
                'id' => $dto->getId(),
                'libelle' => $dto->getLibelle(),
                'liste' => $dto->getListe(),
                'listeT' => $dto->getListeT(),
                'etudiants' => $dto->getEtudiants(),
                'note' => $dto->getNote()
            ];
        }

        return $results;
    }

    /**
     * Groupes d'une liste pour l'étape Groupes (rangée par coach), SANS les membres : deux requêtes en tout,
     * quel que soit le nombre de groupes. Les membres d'un groupe sont chargés à son ouverture (liste-groupe?groupe=).
     *
     * @return list<array<string, mixed>>
     */
    public function groupesLegers(Liste $liste, string $keyword = ''): array
    {
        $lignes = $this->groupeRepository->findLegersParListe($liste, $keyword);
        $membres = [];
        $niveaux = [];
        foreach ($this->groupeRepository->compterMembresParNiveau(array_column($lignes, 'id')) as $c) {
            $membres[(int) $c['groupe']] = ($membres[(int) $c['groupe']] ?? 0) + (int) $c['n'];
            if ($c['niveau'] !== null && $c['niveau'] !== '') $niveaux[(int) $c['groupe']][] = $c['niveau'];
        }
        // Coachs de chaque salle (salle partagée), sur tous les groupes de la liste.
        $coachsParSalle = [];
        foreach ($keyword === '' ? $lignes : $this->groupeRepository->findLegersParListe($liste) as $l) {
            if ($l['salleId'] && $l['coachId']) $coachsParSalle[$l['salleId']][$l['coachId']] = trim($l['coachNom'].' '.$l['coachPrenom']);
        }
        return array_map(static fn (array $l) => [
            'id' => $l['id'],
            'libelle' => $l['libelle'],
            'note' => $l['note'],
            'coach' => $l['coachId'] ? trim($l['coachNom'].' '.$l['coachPrenom']) : null,
            'coachId' => $l['coachId'],
            'salle' => $l['salle'],
            'salleId' => $l['salleId'],
            'theme' => $l['theme'],
            'themeId' => $l['themeId'],
            'coachsSalle' => array_values(array_diff_key($coachsParSalle[$l['salleId']] ?? [], [$l['coachId'] => true])),
            'nbMembres' => $membres[$l['id']] ?? 0,
            'niveaux' => array_values(array_unique($niveaux[$l['id']] ?? [])),
        ], $lignes);
    }

    public function grpListeDto($groups):array
    {
        // Coachs de chaque salle dans la liste : une salle peut être partagée par deux coachs.
        $coachsParSalle = [];
        $liste = null;
        foreach ($groups as $g) { $liste = $g->getListe(); break; }
        if ($liste) {
            foreach ($this->groupeRepository->findAllByListe($liste) as $autre) {
                $salleId = $autre->getSalle()?->getId();
                $coach = $autre->getCoach();
                if ($salleId && $coach) {
                    $coachsParSalle[$salleId][$coach->getId()] = trim($coach->getNom().' '.$coach->getPrenom());
                }
            }
        }
        $results = [];
        foreach($groups as $g){
            $etds = [];
            foreach($g->getEtudiant() as $e){
                $eds = (new EtudiantResponseDto())->toDto($e);
                $etds[] = [
                    'id' => $eds->getId(),
                    'matricule' => $eds->getMatricule(),
                    'nom' => $eds->getNom(),
                    'prenom' => $eds->getPrenom(),
                    'sexe' => $eds->getSexe(),
                    'classe' => $eds->getClasse(),
                    'niveau' => $eds->getNiveau(),
                    'filiere' => $eds->getFiliere(),
                    'nationalite' => $eds->getNationalite(),
                    'groupe' => $eds->getGroupe(),
                    'noteEtd' => $eds->getNoteEtd(),
                    'noteFinal' => $eds->getNoteFinal()
                ];
            }

            $dto = (new GroupeResponseDto())->toDto($g, $etds);
            $results[] = [
                'id' => $dto->getId(),
                'libelle' => $dto->getLibelle(),
                'liste' => $dto->getListe(),
                'listeT' => $dto->getListeT(),
                'etudiants' => $dto->getEtudiants(),
                'note' => $dto->getNote(),
                'coach' => $dto->getCoach(),
                'salle' => $dto->getSalle(),
                // Autres coachs de la même salle (salle partagée), hors coach du groupe.
                'coachsSalle' => array_values(array_diff_key($coachsParSalle[$g->getSalle()?->getId()] ?? [], [$g->getCoach()?->getId() => true])),
                'theme' => $dto->getTheme(),
                'themeId' => $g->getTheme()?->getId()
            ];
        }

        return $results;
    }

    public function manageData($ecoleId, $annee, $taille, $nom, $etudiants, $criteres, $state, $nombreGroupes = null): ?Liste
    {
        if ($nombreGroupes === null) {
            $this->validateTaille($taille);
            $this->validateCriteria($criteres, (int) $taille);
        } else {
            $this->balancedGroupSizes(is_array($etudiants) ? count($etudiants) : 0, $nombreGroupes);
            if ($state != 0 || !empty($criteres)) {
                throw new \InvalidArgumentException('Le nombre de groupes utilise la répartition aléatoire sans critères supplémentaires.');
            }
        }
        $this->validateStudents($etudiants);
        $ecole = $this->ecoleRepository->find($ecoleId);
        if (!$ecole || !$this->anneeRepository->find($annee)) {
            throw new \InvalidArgumentException('École ou année introuvable');
        }
        $this->setClasses($etudiants, $ecole); //fonction qui vérifie si toutes les classes de la liste existent dans la base de données (si ce n'est pas le cas, elle les crée)
        $newListe = $this->setListe($ecole, $annee, $nom, $criteres);
        $newEtds = $this->loadEtudiants($etudiants, $ecole);

        if ($nombreGroupes !== null) {
            $this->loadGroupsByCount($newEtds, $nombreGroupes, $newListe);
        }
        elseif($state == 0){$this->loadGroups($criteres, $newEtds, $taille, $newListe);}
        else{$this->loadGroupsPerClasse($newEtds, $taille, $newListe);}
        
        return $newListe;
    }

    private function balancedGroupSizes(int $students, $count): array
    {
        if ((!is_int($count) && !is_string($count)) || filter_var($count, FILTER_VALIDATE_INT) === false || (int) $count < 1 || (int) $count > $students) {
            throw new \InvalidArgumentException('Le nombre de groupes doit être un entier entre 1 et le nombre d’étudiants.');
        }
        $count = (int) $count;
        $minimum = intdiv($students, $count);
        $remainder = $students % $count;
        return array_map(static fn (int $index): int => $minimum + ($index < $remainder ? 1 : 0), range(0, $count - 1));
    }

    private function loadGroupsByCount(array $students, $count, Liste $liste): void
    {
        $sizes = $this->balancedGroupSizes(count($students), $count);
        shuffle($students);
        $offset = 0;
        foreach ($sizes as $index => $size) {
            $group = (new Groupe())->setArchived(false)->setListe($liste)->setLibelle('Groupe '.($index + 1));
            for ($member = 0; $member < $size; $member++) {
                $group->addEtudiant($students[$offset++]);
            }
            $group->setTaille($size);
            $this->entityManager->persist($group);
        }
        $this->entityManager->flush();
    }

    private function validateCriteria(array $criteria, int $size): void
    {
        SexeGroupBalancer::quotas($criteria['sexe'] ?? [], $size);
        // « Équilibrer le sexe » (mode rapide) : part de filles au plus près de la proportion générale.
        if (array_key_exists('sexeEquilibre', $criteria)) {
            if (!is_bool($criteria['sexeEquilibre'])) {
                throw new \InvalidArgumentException('Critère « équilibrer le sexe » invalide.');
            }
            if ($criteria['sexeEquilibre'] && !empty($criteria['sexe'])) {
                throw new \InvalidArgumentException('Choisissez des effectifs par sexe ou l’équilibrage du sexe, pas les deux.');
            }
        }
        foreach (['classe', 'filiere', 'niveau'] as $field) {
            if (isset($criteria[$field]) && !is_array($criteria[$field])) {
                throw new \InvalidArgumentException('Critères invalides');
            }
            foreach ($criteria[$field] ?? [] as $criterion) {
                if (!is_array($criterion)) {
                    throw new \InvalidArgumentException('Critère invalide');
                }
                $choice = $criterion['choix'] ?? '';
                if ($choice === '' || $choice === null) {
                    continue;
                }
                if (filter_var($choice, FILTER_VALIDATE_INT) === false || (int) $choice === 0 || (int) $choice < -1) {
                    throw new \InvalidArgumentException('Choix de critère invalide');
                }
                if ((int) $choice > 0 && (filter_var($criterion['taille'] ?? null, FILTER_VALIDATE_INT) === false || (int) $criterion['taille'] < 1 || (int) $criterion['taille'] > $size)) {
                    throw new \InvalidArgumentException('Effectif de critère invalide');
                }
                if ($field === 'filiere' && !empty($criterion['niveau'])) {
                    $this->validateCriteria(['niveau' => $criterion['niveau']], $size);
                }
            }
        }
    }

    private function validateTaille($taille): void
    {
        if (filter_var($taille, FILTER_VALIDATE_INT) === false || (int) $taille < 1) {
            throw new \InvalidArgumentException('La taille des groupes doit être un entier positif');
        }
    }

    private function validateStudents($etudiants): void
    {
        if (!is_array($etudiants) || !$etudiants) {
            throw new \InvalidArgumentException('La liste doit contenir des étudiants');
        }
        foreach ($etudiants as $etudiant) {
            foreach (['Matricule', 'Nom', 'Prenom', 'Sexe', 'Classe', 'Niveau', 'Filiere'] as $field) {
                if (!is_array($etudiant) || !isset($etudiant[$field]) || !is_string($etudiant[$field]) || trim($etudiant[$field]) === '') {
                    $matricule = is_array($etudiant) && is_string($etudiant['Matricule'] ?? null) && trim($etudiant['Matricule']) !== '' ? trim($etudiant['Matricule']) : null;
                    throw new \InvalidArgumentException('Champ étudiant invalide : '.$field.($matricule ? ' (étudiant '.$matricule.')' : ''));
                }
            }
            $this->nationaliteValue($etudiant['Nationalite'] ?? null);
        }
    }

    private function nationaliteValue($value): ?string
    {
        if ($value === null) return null;
        if (!is_string($value) || mb_strlen(trim($value)) > 60) {
            throw new \InvalidArgumentException('La nationalité doit être un texte de 60 caractères maximum.');
        }
        return trim($value) ?: null;
    }

    private function setClasses($etudiants, Ecole $ecole): void
    {
        $existingClasses = $this->classeRepository->findAllByEcole($ecole);
        $existingFilieres = $this->filiereRepository->findAllByEcole($ecole);
        $existingNiveaux = $this->niveauRepository->findAll();

        $classesMap = [];
        foreach ($existingClasses as $classe) {
            $classesMap[$classe->getLibelle()] = $classe;
        }

        $niveauxMap = [];
        foreach ($existingNiveaux as $niveau) {
            $niveauxMap[$niveau->getLibelle()] = $niveau;
        }

        $filieresMap = [];
        foreach ($existingFilieres as $filiere) {
            $filieresMap[$filiere->getLibelle()] = $filiere;
        }

        foreach ($etudiants as $etd) {
            if (!isset($classesMap[trim($etd['Classe'])])) {
                $newClasse = new Classe();
                $newClasse->setArchived(false);
                $newClasse->setLibelle(trim($etd['Classe']));

                if (!isset($niveauxMap[trim($etd['Niveau'])])) {
                    $niveau = new Niveau();
                    $niveau->setArchived(false);
                    $niveau->setLibelle(trim($etd['Niveau']));
                    $this->niveauRepository->addOrUpdate($niveau);
                    $niveauxMap[trim($etd['Niveau'])] = $niveau;
                }
                $newClasse->setNiveau($niveauxMap[trim($etd['Niveau'])]);

                if (!isset($filieresMap[trim($etd['Filiere'])])) {
                    $filiere = new Filiere();
                    $filiere->setArchived(false);
                    $filiere->setLibelle(trim($etd['Filiere']));
                    $filiere->setEcole($ecole);
                    $this->filiereRepository->addOrUpdate($filiere);
                    $filieresMap[trim($etd['Filiere'])] = $filiere;
                }
                $newClasse->setFiliere($filieresMap[trim($etd['Filiere'])]);

                $newClasse->setEcole($ecole);
                $this->classeRepository->addOrUpdate($newClasse);

                $classesMap[trim($etd['Classe'])] = $newClasse;
            }
        }
    }

    public function setListe(Ecole $ecole, $annee, $nom, $criteres): Liste
    {
        if (!$this->anneeRepository->find($annee)) {
            throw new \InvalidArgumentException('Année introuvable');
        }
        $liste = new Liste();
        $liste->setEcole($ecole)
            ->setAnnee($this->anneeRepository->find($annee))
            ->setDate(\DateTime::createFromFormat('Y-m-d', date('Y-m-d')))
            ->setLibelle(trim($nom))
            ->setCritere($criteres)
            ->setArchived(false)
            ->setComplete(false)
            ->setImported(false);
        $this->listeRepository->addOrUpdate($liste);
        return $liste;
    }

    private function loadEtudiants($etudiants, Ecole $ecole): array
    {
        $existingClasses = $this->classeRepository->findAllByEcole($ecole);
        $classesMap = [];
        foreach ($existingClasses as $classe) {
            $classesMap[$classe->getLibelle()] = $classe;
        }

        $newEtudiants = [];
        $batchSize = 250;
        $i = 1;
        foreach ($etudiants as $key => $etudiant) {
            $newEtd = new Etudiant();
            $newEtd->setArchived(false)
                    ->setClasse($classesMap[trim($etudiant['Classe'])]);

            $theEtd = $this->etudiantRepository->findByMatricule(trim($etudiant['Matricule']));
            if($theEtd){                
                $newEtd->setMatricule($theEtd->getMatricule())
                    ->setNom($theEtd->getNom())
                    ->setPrenom($theEtd->getPrenom())
                    ->setSexe($theEtd->getSexe());
            }else{
                $newEtd->setMatricule(trim($etudiant['Matricule']))
                    ->setNom($etudiant['Nom'])
                    ->setPrenom($etudiant['Prenom'])
                    ->setSexe(trim($etudiant['Sexe']));
            }
            $newEtd->setNationalite($this->nationaliteValue($etudiant['Nationalite'] ?? null) ?? $theEtd?->getNationalite());

            $this->entityManager->persist($newEtd);
            $newEtudiants[$key] = $newEtd;

            if (($i % $batchSize) === 0) {
                $this->entityManager->flush();
            }
            $i++;
        }
        $this->entityManager->flush();

        return $newEtudiants;
    }

    private function loadGroups($criteres, $etudiants, $taille, $liste): void
    {
        $this->validateTaille($taille);
        $etds = $etudiants;
        $tlaEtds = count($etds);

        shuffle($etds);
        $num = 1;
        $createdGroups = [];
        while ($tlaEtds > 0){
            $t = 0;
            $group = [];
            $newGrp = new Groupe();
            $newGrp->setArchived(false)
                    ->setListe($liste)
                    ->setLibelle('Groupe '.$num);

            if(!empty($criteres)){
                foreach (($criteres['filiere'] ?? []) as $crit) {
                    if(isset($crit['choix']) && trim((string) $crit['choix']) !== ''){
                        if($crit['choix'] == -1){
                            $fnum = 0;
                            while((count($group) < $taille) && ($fnum < count($etds))){
                                if(!$this->checkLoad($group, 'filiere', $etds[$fnum]->getClasse()->getFiliere(), 1)){
                                    $group[] = $etds[$fnum];
                                    $newGrp->addEtudiant($group[count($group) - 1]);
                                    unset($etds[$fnum]);
                                    $etds = array_values($etds);
                                    $fnum--;
                                }
                                $fnum++;
                            }
                        }else{
                            $tailleLeft = $this->checkTaille($crit['taille']);
                            $filiere = $this->filiereRepository->find($crit['choix']);
                            $filteredEtds = array_filter($etds, function (Etudiant $etudiant) use ($filiere) {
                                            return $etudiant->getClasse()->getFiliere() === $filiere;
                                            });
                            if((count($crit['niveau'] ?? [])<1)){
                                $etdToAdd = min($tailleLeft, count($filteredEtds));
                                for ($i = 0; $i < $etdToAdd; $i++) {
                                    if((count($group) < $taille)){
                                        $group[] = array_shift($filteredEtds);
                                        $newGrp->addEtudiant($group[count($group) - 1]);
                                        unset($etds[array_search($group[count($group) - 1], $etds)]);
                                        $etds = array_values($etds);
                                    }
                                    
                                }
                            }else{
                                foreach($crit['niveau'] as $niv){
                                    if(isset($niv['choix']) && trim((string) $niv['choix']) !== ''){
                                        $niveau = $this->niveauRepository->find($niv['choix']);
                                        $filteredEtds = array_filter($filteredEtds, function (Etudiant $etudiant) use ($niveau) {
                                                        return $etudiant->getClasse()->getNiveau() === $niveau;
                                                        });
                                        $miniTaille = $this->checkTaille($niv['taille']);
                                        $etdToAdd = min($miniTaille, count($filteredEtds));
                                        $tailleLeft -= $etdToAdd;
                                        for ($i = 0; $i < $etdToAdd; $i++) {
                                            if((count($group) < $taille)){
                                                $group[] = array_shift($filteredEtds);
                                                $newGrp->addEtudiant($group[count($group) - 1]);
                                                unset($etds[array_search($group[count($group) - 1], $etds)]);
                                                $etds = array_values($etds);
                                            }
                                            
                                        }
                                    }
                                }
                                $filteredEtds = array_filter($etds, function (Etudiant $etudiant) use ($filiere) {
                                                return $etudiant->getClasse()->getFiliere() === $filiere;
                                                });
                                $etdToAdd = min($tailleLeft, count($filteredEtds));
                                for ($i = 0; $i < $etdToAdd; $i++) {
                                    if((count($group) < $taille)){
                                        $group[] = array_shift($filteredEtds);
                                        $newGrp->addEtudiant($group[count($group) - 1]);
                                        unset($etds[array_search($group[count($group) - 1], $etds)]);
                                        $etds = array_values($etds);
                                    }  
                                }
                            }
                        }
                        
                    }
                }
    
                foreach (($criteres['classe'] ?? []) as $crit) {
                    if(isset($crit['choix']) && trim((string) $crit['choix']) !== ''){
                        if($crit['choix'] == -1){
                            $fnum = 0;
                            while((count($group) < $taille) && ($fnum < count($etds))){
                                if(!$this->checkLoad($group, 'classe', $etds[$fnum]->getClasse(), 1)){
                                    $group[] = $etds[$fnum];
                                    $newGrp->addEtudiant($group[count($group) - 1]);
                                    unset($etds[$fnum]);
                                    $etds = array_values($etds);
                                    $fnum--;
                                }
                                $fnum++;
                            }
                        }else{
                            $tailleLeft = $this->checkTaille($crit['taille']);
                            $classe = $this->classeRepository->find($crit['choix']);
                            $filteredEtds = array_filter($etds, function (Etudiant $etudiant) use ($classe) {
                                            return $etudiant->getClasse() === $classe;
                                            });
                            $etdToAdd = min($tailleLeft, count($filteredEtds));
                            for ($i = 0; $i < $etdToAdd; $i++) {
                                if((count($group) < $taille)){
                                    $group[] = array_shift($filteredEtds);
                                    $newGrp->addEtudiant($group[count($group) - 1]);
                                    unset($etds[array_search($group[count($group) - 1], $etds)]);
                                    $etds = array_values($etds);
                                }
                                
                            }
                        }
                    
                    }
                }
    
                foreach (($criteres['niveau'] ?? []) as $crit) {
                    if(isset($crit['choix']) && trim((string) $crit['choix']) !== ''){
                        if($crit['choix'] == -1){
                            $fnum = 0;
                            while((count($group) < $taille) && ($fnum < count($etds))){
                                if(!$this->checkLoad($group, 'niveau', $etds[$fnum]->getClasse()->getNiveau(), 1)){
                                    $group[] = $etds[$fnum];
                                    $newGrp->addEtudiant($group[count($group) - 1]);
                                    unset($etds[$fnum]);
                                    $etds = array_values($etds);
                                    $fnum--;
                                }
                                $fnum++;
                            }
                        }else{
                            $tailleLeft = $this->checkTaille($crit['taille']);
                            $niveau = $this->niveauRepository->find($crit['choix']);
                            $filteredEtds = array_filter($etds, function (Etudiant $etudiant) use ($niveau) {
                                            return $etudiant->getClasse()->getNiveau() === $niveau;
                                            });
                            $etdToAdd = min($tailleLeft, count($filteredEtds));
                            for ($i = 0; $i < $etdToAdd; $i++) {
                                if((count($group) < $taille)){
                                    $group[] = array_shift($filteredEtds);
                                    $newGrp->addEtudiant($group[count($group) - 1]);
                                    unset($etds[array_search($group[count($group) - 1], $etds)]);
                                    $etds = array_values($etds);
                                }
                                
                            }
                        }
                        
                    }
                }
            }

            while((count($group) < $taille) && ($t < count($etds))){
                if (!$this->checkFinal($group, $etds[$t], $criteres)){
                    $group[] = $etds[$t];
                    $newGrp->addEtudiant($etds[$t]);
                    unset($etds[$t]);
                    $etds = array_values($etds);
                    $t = -1;
                }
                $t++;
            }
            
            if (!$group) {
                throw new \InvalidArgumentException('Les critères empêchent la répartition des étudiants restants');
            }
            $newGrp->setTaille(count($newGrp->getEtudiant()));
            $this->entityManager->persist($newGrp);
            $createdGroups[] = $newGrp;
            $tlaEtds -= count($newGrp->getEtudiant());

            if($num % 10 === 0){
                $this->entityManager->flush();
            }
            $num++; 
        }
        (new SexeGroupBalancer())->balance($createdGroups, $criteres ?? [], (int) $taille);
        $this->entityManager->flush();
    }

    private function loadGroupsPerClasse($etudiants, $taille, Liste $liste): void
    {
        $this->validateTaille($taille);
        $existingClasses = [];
        foreach($etudiants as $e){
            in_array($e->getClasse(), $existingClasses, false) ? null : $existingClasses[] = $e->getClasse();
        }

        $etds = $etudiants;
        shuffle($etds);
        $num = 1;
        foreach($existingClasses as $classe){
            $filteredEtds = array_filter($etds, function (Etudiant $etudiant) use ($classe) {
                return $etudiant->getClasse() === $classe;
                });
            
            while(count($filteredEtds)>0){
                $group = [];
                $newGrp = new Groupe();
                $newGrp->setArchived(false)
                        ->setListe($liste)
                        ->setLibelle('Groupe '.$num);

                while((count($group) < $taille) && (count($filteredEtds) > 0)){
                    $etd = array_shift($filteredEtds);
                    $group[] = $etd;
                    $newGrp->addEtudiant($etd);
                }
                $newGrp->setTaille(count($newGrp->getEtudiant()));
                $this->entityManager->persist($newGrp);

                if($num % 10 === 0){
                    $this->entityManager->flush();
                }
                $num++; 
            }
            $this->entityManager->flush();
        }
    }

    public function manageImports(array $etudiantGroups, Liste $newListe, Ecole $ecole)
    {
        if (!$etudiantGroups) {
            throw new \InvalidArgumentException('Aucun groupe à importer');
        }
        $students = [];
        foreach ($etudiantGroups as $group) {
            if (!is_array($group) || !is_string($group['groupName'] ?? null) || trim($group['groupName']) === '' || !is_array($group['etudiants'] ?? null) || !$group['etudiants']) {
                throw new \InvalidArgumentException('Groupe importé invalide');
            }
            $note = $group['groupNote'] ?? 0;
            if (!is_numeric($note) || !is_finite((float) $note) || $note < 0 || $note > 20) {
                throw new \InvalidArgumentException('La note doit être comprise entre 0 et 20');
            }
            foreach ($group['etudiants'] as $student) {
                $row = [];
                foreach (['matricule', 'nom', 'prenom', 'sexe', 'classe', 'niveau', 'filiere'] as $field) {
                    $row[ucfirst($field)] = $student[$field] ?? null;
                }
                $row['Nationalite'] = $student['nationalite'] ?? null;
                $students[] = $row;
            }
        }
        $this->validateStudents($students);
        $absences = $this->importedAbsences($etudiantGroups);
        // Coachs et salles vérifiés avant toute création : un nom inconnu bloque l'import.
        $assignments = $this->coachResolver?->resolve($ecole, array_values($etudiantGroups)) ?? [];
        $this->setClasses($students, $ecole);
        $existingClasses = $this->classeRepository->findAllByEcole($ecole);
        $classesMap = [];
        foreach ($existingClasses as $classe) {
            $classesMap[$classe->getLibelle()] = $classe;
        }

        foreach(array_values($etudiantGroups) as $key => $grp){
            $cnt = 0;
            $newGrp = new Groupe();
            $newGrp->setArchived(false)
                    ->setListe($newListe)
                    ->setNote((float) ($grp['groupNote'] ?? 0))
                    ->setLibelle($grp['groupName']);
            $this->entityManager->persist($newGrp);

            foreach($grp['etudiants'] as $etd){
                $cnt++;
                $newEtd = new Etudiant();
                $newEtd->setArchived(false)
                        ->setMatricule($etd['matricule'])
                        ->setNom($etd['nom'])
                        ->setPrenom($etd['prenom'])
                        ->setSexe($etd['sexe'])
                        ->setNationalite($this->nationaliteValue($etd['nationalite'] ?? null))
                        ->setClasse($classesMap[trim($etd['classe'])]);
                $newEtd->setAbsencesImportees($absences[$etd['matricule']] ?? null);
                $newGrp->addEtudiant($newEtd);
                $this->entityManager->persist($newEtd);
            }
            $newGrp->setTaille($cnt);
            if (isset($assignments[$key])) {
                ['coach' => $coach, 'room' => $room] = $assignments[$key];
                $newGrp->setCoach($coach)->setSalle($room);
                $coach->addGroupe($newGrp)->addListe($newListe);
                $room->addGroupe($newGrp);
                $this->entityManager->persist($coach);
            }
            $this->entityManager->persist($newGrp);
            $this->entityManager->flush();
        }
        if ($assignments) {
            // Jurys créés comme dans « Coachs & Jurys », dans l'ordre d'apparition des coachs.
            $coaches = [];
            foreach ($assignments as ['coach' => $coach]) {
                if (!in_array($coach, $coaches, true)) $coaches[] = $coach;
            }
            $this->coachService->makeJury($newListe, $coaches);
        }
    }

    /**
     * Émargements manqués par matricule (colonne facultative « Absences »).
     * Ils ne changent aucune note : ils seront cochés « absent » dans l'émargement
     * des journées créées ensuite (voir ImportedAbsenceService).
     *
     * @return array<string, int>
     */
    private function importedAbsences(array $etudiantGroups): array
    {
        $absences = []; $errors = [];
        foreach ($etudiantGroups as $group) {
            foreach ($group['etudiants'] as $student) {
                $value = $student['absences'] ?? null;
                if ($value === null || $value === '') continue;
                $matricule = (string) ($student['matricule'] ?? '?');
                if (filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => self::MAX_IMPORTED_ABSENCES]]) === false) {
                    $errors[] = "$matricule : absences invalides (nombre entier entre 0 et ".self::MAX_IMPORTED_ABSENCES.').';
                    continue;
                }
                if ((int) $value > 0) $absences[$matricule] = (int) $value;
            }
        }
        if ($errors) {
            throw new \InvalidArgumentException("Absences invalides, rien n’a été importé :\n- ".implode("\n- ", array_slice($errors, 0, 15))
                .(count($errors) > 15 ? "\n… et ".(count($errors) - 15).' autre(s).' : ''));
        }
        return $absences;
    }

    private function cleanWhenError(Liste $liste)
    {
        foreach($liste->getGroupes() as $grp){
            foreach($grp->getEtudiant() as $etd){
                $this->entityManager->remove($etd);
            }
            $this->entityManager->remove($grp);
            $this->entityManager->flush();
        }
        $this->entityManager->remove($liste);
        $this->entityManager->flush();
    }

    public function getTop100GroupesByNote(array $groupes): array
    {
        usort($groupes, function (Groupe $a, Groupe $b) {
            $noteA = $a->getNote() ?? 0.0;
            $noteB = $b->getNote() ?? 0.0;

            return $noteB <=> $noteA; // Descending order
        });

        return array_slice($groupes, 0, 100);
    }

    public function getTopNGroupesInArray(array $array, int $n): array
    {
        usort($array, function ($a, $b) {
            return $b->getNote() <=> $a->getNote();
        });

        return array_slice($array, 0, $n);
    }

    public function getArrayTopNPerCoach(Liste $liste, int $n): array
    {
        $groupes = [];
        foreach($this->coachService->getAllCoachInListe($liste) as $coach){
            $grps = $this->groupeRepository->findAllByCoachListe($coach, $liste);
            foreach($this->getTopNGroupesInArray($grps, $n) as $grp){
                array_push($groupes, $grp);
            }
        }

        return $groupes;
    }
}
