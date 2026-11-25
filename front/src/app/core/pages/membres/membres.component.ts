import { NotifyService } from '../../services/notify.service';
import { Component, OnInit, inject } from '@angular/core';
import { FootComponent } from "../../components/foot/foot.component";
import * as XLSX from 'xlsx';
import { EtudiantCreate, EtudiantCreateXlsx, EtudiantModel } from '../../models/etudiant.model';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { EcoleModel } from '../../models/ecole.model';
import { RestResponse } from '../../models/rest.response';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { NiveauModel } from '../../models/niveau.model';
import { ClasseModel } from '../../models/classe.model';
import { FiliereModel } from '../../models/filiere.model';
import { ApiService } from '../../services/api.service';
import { ReturnResponse } from '../../models/return.model';
import { AnneeModel } from '../../models/annee.model';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { LogUser } from '../../models/user.model';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { normalizeStudentDraft, parseGroupWorkbook, studentDraftProblems } from '../../import/group-import';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { PaginatorService } from '../../services/pagination.service';
import { EtudiantServiceImpl } from '../../services/impl/etudiant.service.impl';
import { CreationProjetService } from '../../services/creation-projet.service';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { ModeRapideComponent } from '../form-critere/mode-rapide/mode-rapide.component';


@Component({
    selector: 'app-membres',
    imports: [FormsModule, CommonModule, RouterLink, DialogComponent, ModeRapideComponent],
    templateUrl: './membres.component.html',
    styleUrl: './membres.component.css'
})
export class MembresComponent implements OnInit{
  private notify = inject(NotifyService);
  private creation = inject(CreationProjetService);
  ecoleResponse?: RestResponse<EcoleModel[]>;
  fileName: any = '';
  etudiants: EtudiantCreateXlsx[] = [];
  criteres: any[] = [];
  critCheck: boolean = false;
  anneeResponse?: RestResponse<AnneeModel[]>;
  annee: number = 0;
  ecole: number = 0;
  tailleGrp: number = 0;
  useGroupCount = false;
  nombreGroupes = 0;
  error: boolean = false;
  importError = '';
  creationError = '';
  returnResponse?: ReturnResponse;
  user?:LogUser
  constructor(private router:Router, private etudiantService:EtudiantServiceImpl, private paginatorService:PaginatorService, private listeService:ListeServiceImpl, private authService:AuthServiceImpl, private ecoleService:EcoleServiceImpl, private apiService: ApiService, private anneeService:AnneeServiceImpl) { }

  ngOnInit(): void {
    //this.clearData()
    this.user = this.authService.getUser()
    if(!this.authService.can('LISTES_GENERER')){
      this.router.navigate(['/app/not-found'])
    }

    this.ecoleService.findAll().subscribe(data=>this.ecoleResponse=data);
    this.anneeService.findAll().subscribe(data=>this.anneeResponse=data);
    this.loadEtudiants();
    this.loadCriteres();
    this.loadProps();
  }

  printTemplate(){
    this.listeService.getTemplate(0).subscribe((data: Blob) => {
      const downloadUrl = window.URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'Band-It template.xlsx';
      link.click();
    });
  }

  reloadPage() {
    return this.paginatorService.reloadPage();
  }

  saveEcole(value: any) {
    localStorage.setItem('ecoleListe', value);
  }
  saveTaille(value: any) {
    localStorage.setItem('tailleGrp', value);
  }
  saveGroupCountMode(value: boolean) {
    this.useGroupCount = value;
    localStorage.setItem('useGroupCount', JSON.stringify(value));
  }
  saveGroupCount(value: number) {
    this.nombreGroupes = value;
    localStorage.setItem('nombreGroupes', String(value));
  }
  get allocationValid(): boolean {
    return this.useGroupCount
      ? Number.isInteger(this.nombreGroupes) && this.nombreGroupes >= 1 && this.nombreGroupes <= this.etudiants.length
      : Number.isInteger(this.tailleGrp) && this.tailleGrp >= 2;
  }
  get canCreate(): boolean {
    return !!this.ecole && !!this.annee && !!this.fileName?.trim() && this.etudiants.length > 0 && this.allocationValid;
  }
  get groupCountSummary(): string {
    if (!this.useGroupCount || !this.allocationValid) return '';
    const total = this.etudiants.length;
    const small = Math.floor(total / this.nombreGroupes);
    const larger = total % this.nombreGroupes;
    const parts = [];
    if (larger) parts.push(`${larger} groupe(s) de ${small + 1}`);
    if (this.nombreGroupes - larger) parts.push(`${this.nombreGroupes - larger} groupe(s) de ${small}`);
    return `${total} membre(s) : ${parts.join(' et ')}. Aucun membre laissé de côté.`;
  }
  saveNom(value: any) {
    localStorage.setItem('nomGrp', value);
  }
  saveAnnee(value: any) {
    localStorage.setItem('anneeListe', value);
  }

  loadProps(){
    if (typeof window !== 'undefined' && localStorage){
      this.fileName = localStorage.getItem('nomGrp');
      this.tailleGrp = parseInt(localStorage.getItem('tailleGrp') || '0', 10);
      this.useGroupCount = localStorage.getItem('useGroupCount') === 'true';
      this.nombreGroupes = Number(localStorage.getItem('nombreGroupes') || '0');
      this.annee = parseInt(localStorage.getItem('anneeListe') || '0', 10);
      this.ecole = parseInt(localStorage.getItem('ecoleListe') || '0', 10);
    }
    this.critCheck = (typeof window !== 'undefined' && !!localStorage.getItem('formData') && !!localStorage.getItem('etudiants'));
  }

  loadEtudiants(){
    if (typeof window !== 'undefined' && localStorage){
      const existingData = localStorage.getItem('etudiants');
      if (existingData) {
        try {
          this.etudiants = normalizeStudentDraft(JSON.parse(existingData));
          localStorage.setItem('etudiants', JSON.stringify(this.etudiants));
          this.importError = '';
        } catch (error) {
          this.etudiants = [];
          this.importError = error instanceof Error ? error.message : 'Le brouillon est illisible. Sélectionnez à nouveau le fichier Excel.';
        }
      }
    }
    
  }

  /** Fichier choisi avec « parcourez » ou déposé dans la zone. */
  dragOver = false;
  /** Fenêtre rapide « Définir les critères » (Mélanger / Regrouper). */
  rapideOuvert = false;
  fichierCharge = '';

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) this.lireFichier(file);
  }

  importExcel(event: any): void {
    const file = event.target.files[0];
    if (file) this.lireFichier(file, event.target);
  }

  private lireFichier(file: File, input?: HTMLInputElement): void {
    if (file) {
      this.importError = '';
      if (!/\.xlsx?$/i.test(file.name)) {
        this.importError = 'Sélectionnez un fichier Excel .xls ou .xlsx.';
        return;
      }

      const reader = new FileReader();
      reader.onload = (e: any) => {
        try {
          const workbook = XLSX.read(e.target.result, { type: 'array' });
          const parsed = parseGroupWorkbook(workbook);
          const students = normalizeStudentDraft(parsed.groups.flatMap(group => group.etudiants));
          // A new file replaces the preview, so retrying an import cannot duplicate students.
          this.etudiants = students;
          this.fichierCharge = file.name;
          this.fileName = file.name.replace(/\.xlsx?$/i, '');
          localStorage.setItem('etudiants', JSON.stringify(students));
          this.saveNom(this.fileName);
          this.importError = '';
          this.error = false;
        } catch (error) {
          this.importError = error instanceof Error ? error.message : 'Impossible de lire ce fichier Excel.';
        } finally {
          if (input) input.value = '';
        }
      };
      reader.onerror = () => { this.importError = 'Impossible de lire ce fichier Excel.'; };
      reader.readAsArrayBuffer(file);
    }
  }

  exportEtd() {
    if (typeof window !== 'undefined' && localStorage){
      const existingData = localStorage.getItem('etudiants');
      if(existingData){
        this.etudiantService.exportEtdListe(JSON.parse(existingData)).subscribe((data: Blob) => {
          const downloadUrl = window.URL.createObjectURL(data);
          const link = document.createElement('a');
          link.href = downloadUrl;
          link.download = `Etudiants Liste.xlsx`;
          link.click();
        });
      }
    }
  }

  deleteEtd(index:number){
    this.etudiants.splice(index, 1);
    localStorage.setItem('etudiants', JSON.stringify(this.etudiants));
  }

  loadCriteres(){
    if (typeof window !== 'undefined' && localStorage.getItem('formData')){
      const storedData = localStorage.getItem('formData');
    
      if (storedData) {
        const parsedData = JSON.parse(storedData);
        if (parsedData && Object.keys(parsedData).length > 0){
          this.criteres = [
            ...(parsedData.niveau ?? []).map((item: any) => ({ choix: item.choix, taille: item.taille })),
            ...(parsedData.filiere ?? []).map((item: any) => ({ choix: item.choix, taille: item.taille })),
            ...(parsedData.classe ?? []).map((item: any) => ({ choix: item.choix, taille: item.taille })),
            ...(parsedData.sexe ?? []).map((item: any) => ({ choix: item.choix, taille: item.taille }))
          ];
          
        }
      }
    }
    
  }

  /** « Pour créer les groupes, il manque : » — se coche en direct. */
  get pointsConfiguration(): { label: string; ok: boolean }[] {
    return [
      { label: 'un fichier de membres', ok: this.etudiants.length > 0 },
      { label: 'un nom de projet', ok: !!this.fileName?.trim() },
      { label: 'une organisation', ok: !!this.ecole },
      { label: 'une année', ok: !!this.annee },
      { label: 'la taille ou le nombre de groupes', ok: this.allocationValid },
    ];
  }

  get pret(): boolean {
    return this.pointsConfiguration.every(p => p.ok);
  }

  /** Raison affichée sous un mode (et en infobulle) quand il est indisponible ; '' si disponible. */
  raison(mode: 'aleatoire' | 'classe' | 'mesure'): string {
    if (mode === 'mesure') {
      if (this.useGroupCount) return 'Indisponible quand vous fixez le nombre de groupes.';
      if (!this.etudiants.length) return 'Nécessite un fichier importé.';
      if (!this.ecole || !this.annee || this.tailleGrp < 2) return 'Complétez d’abord la configuration.';
      return '';
    }
    if (mode === 'classe' && this.useGroupCount) return 'Indisponible quand vous fixez le nombre de groupes.';
    if (!this.pret) return 'Complétez d’abord la configuration.';
    if (mode === 'classe' && this.etudiants.some(e => !String(e.Classe ?? '').trim())) return 'Nécessite un fichier avec la colonne Classe renseignée.';
    if (!this.useGroupCount && this.criteres.length) return 'Des critères sur mesure sont définis : utilisez « Appliquer les critères ».';
    return '';
  }

  /** « Vider » remet l'écran à zéro (membres, réglages, critères). */
  toutVider(): void {
    this.clearData();
    this.etudiants = [];
    this.criteres = [];
    this.critCheck = false;
    this.fileName = '';
    this.fichierCharge = '';
    this.tailleGrp = 0;
    this.useGroupCount = false;
    this.nombreGroupes = 0;
    this.annee = 0;
    this.importError = '';
    this.error = false;
  }

  checkCorrect():boolean{
    return this.canCreate;
  }

  clearData(){
    if (typeof window !== 'undefined' && localStorage){
      localStorage.removeItem('formData');
      localStorage.removeItem('tailleGrp')
      localStorage.removeItem('useGroupCount');
      localStorage.removeItem('nombreGroupes');
      localStorage.removeItem('etudiants')
      localStorage.removeItem('nomGrp');
      localStorage.removeItem('anneeListe');
    }
    
  }

  clearEtd(){
    if (typeof window !== 'undefined' && localStorage){
      localStorage.removeItem('etudiants')
      this.etudiants = [];
      this.importError = '';
    }
  }

  createGroups(stateM: number = 0) {
    this.creationError = '';
    this.error = false;
    if (!this.checkCorrect() || (this.useGroupCount && stateM !== 0)) {
      this.error = true;
      return;
    }
    // Le brouillon (navigateur) contient déjà les membres, les réglages et les critères.
    this.creation.creer({ ...this.creation.lireBrouillon(), etudiants: this.etudiants, nom: this.fileName.trim(),
      ecole: this.ecole, annee: this.annee, taille: this.tailleGrp, useGroupCount: this.useGroupCount, nombreGroupes: this.nombreGroupes },
      stateM).subscribe({
      error: error => {
        this.error = true;
        this.creationError = CreationProjetService.message(error);
      },
    });
  }

}
