import { NotifyService } from '../../services/notify.service';
import { Component, OnInit, inject } from '@angular/core';
import { RestResponse } from '../../models/rest.response';
import { JuryFinalModel, JuryModel } from '../../models/jury.model';
import { CoachModel } from '../../models/coach.model';
import { LogUser } from '../../models/user.model';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { JuryServiceImpl } from '../../services/impl/jury.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { ListeModel } from '../../models/liste.model';
import { FootComponent } from "../../components/foot/foot.component";
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PaginatorService } from '../../services/pagination.service';
import { ClassementRubrique, GroupeFinalModel, GroupeReqModel } from '../../models/groupe.model';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';

@Component({
    selector: 'app-finalist',
    imports: [CommonModule, FormsModule],
    templateUrl: './finalist.component.html',
    styleUrl: './finalist.component.css'
})
export class FinalistComponent implements OnInit{
  private notify = inject(NotifyService);
  juryResponse?:RestResponse<JuryFinalModel[]>;
  coachRequest?:RestResponse<CoachModel[]>;
  listeResponse?:RestResponse<ListeModel>;
  groupResponse?:RestResponse<GroupeFinalModel[]>;
  liste:number = 0;
  user?:LogUser;
  juryName:string = '';
  /** '100' et '2' : boutons d'origine ; 'custom' : critères au choix ; 'final' : finalistes retenus. */
  mode: '100' | '2' | 'custom' | 'final' = '100';
  critereN = 3;
  critereRubrique: Exclude<ClassementRubrique, 'final'> = 'coach';
  /** Critères du classement réellement affiché (le texte ne suit pas la saisie en cours). */
  shownN = 3;
  shownRubrique: Exclude<ClassementRubrique, 'final'> = 'coach';
  readonly rubriques: {value: Exclude<ClassementRubrique, 'final'>; label: string}[] = [
    {value: 'global', label: 'de la liste (tous les groupes)'},
    {value: 'coach', label: 'par coach'},
    {value: 'theme', label: 'par thématique'},
    {value: 'jury', label: 'par jury (1er tour)'},
  ];
  /** Finalistes retenus (choix manuel), enregistrés avec « Enregistrer les finalistes ». */
  finalIds = new Set<number>();
  savedFinalIds = new Set<number>();
  savingFinal = false;
  newJury:number = 0;
  newCoach:number = 0;
  loading = false;
  exporting = false;
  errorMessage = '';
  juryError = '';
  private rankingRequest = 0;

  can(permission: string): boolean {
    return this.authService.can(permission, this.user);
  }

  constructor(private juryService:JuryServiceImpl, private groupService:GroupeServiceImpl, private paginatorService:PaginatorService, private authService:AuthServiceImpl, private listeService:ListeServiceImpl, private coachService:CoachServiceImpl){}

  ngOnInit(): void {
    this.user = this.authService.getUser();
    if (typeof window !== 'undefined' && localStorage){
      this.liste = parseInt(localStorage.getItem('newListe') || '0', 10);
      if (!this.liste) { this.errorMessage = 'Sélectionne une liste pour consulter les finalistes.'; return; }
      this.listeService.findById(this.liste).subscribe({ next: data => this.listeResponse = data, error: error => { void this.showError(error); } });
      this.juryService.finalJury(this.liste).subscribe({ next: data => this.juryResponse = data, error: () => this.juryError = 'Impossible de charger le jury finaliste.' });
      this.loadFinalists();
      this.refresh()
    }
  }

  printJuryXls() {
    if (this.exporting || !this.juryResponse?.totalItems) return;
    this.exporting = true;
    this.errorMessage = '';
    this.juryService.getFinalJurySheet(this.liste, this.mode).subscribe({
      next: (data: Blob) => this.download(data, 'Jury Finalistes'),
      error: error => { this.exporting = false; void this.showError(error); }
    });
  }

  printFinalistes() {
    if (this.exporting || !this.groupResponse?.totalItems) return;
    this.exporting = true;
    this.errorMessage = '';
    const [mode, n] = this.mode === 'custom' ? [this.shownRubrique, this.shownN] : this.mode === 'final' ? ['final', 0] : [this.mode, 2];
    this.groupService.getFinalisteSheet(this.liste, String(mode), Number(n)).subscribe({
      next: (data: Blob) => this.download(data, 'Finalistes'),
      error: error => { this.exporting = false; void this.showError(error); }
    });
  }

  private download(data: Blob, label: string): void {
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.listeResponse?.results.libelle ?? 'Groopoo'} - ${label}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    this.exporting = false;
  }

  private async showError(error: any): Promise<void> {
    let body = error.error;
    if (body instanceof Blob) {
      try { body = JSON.parse(await body.text()); } catch { body = null; }
    }
    const message = body?.error || body?.message;
    this.errorMessage = typeof message === 'string' ? message : 'Impossible de charger ou exporter les finalistes. Réessaie dans quelques instants.';
  }

  findCoachesLeft(jury: JuryModel) {
    this.newJury = jury.id;
    this.juryName = jury.libelle;
    this.coachService.findAllNotInListe(this.liste, 1).subscribe({ next: data => this.coachRequest = data, error: error => { void this.showError(error); } });
  }

  extractNumber(input: string): string {
    const match = input.match(/\d+/);
    return match ? match[0] : ''; 
  }

  transferCoach(coachId: number|undefined, juryId: number) {
    if(coachId){
      this.coachService.transferCoach(coachId, juryId).subscribe(
        response=>{
          if(response.data == 0){ this.reloadPage(); }
        },        
        error => { void this.showError(error); });
    }
  }

  retirerCoach(coachId:number, juryId:number){
    this.juryService.removeCoach(coachId, juryId).subscribe(
      response=>{
        if(response.data == 0){ this.reloadPage(); }
      },        
      error => { void this.showError(error); });
  }

  get rubriqueLabel(): string {
    return this.rubriques.find(r => r.value === this.shownRubrique)?.label ?? '';
  }
  get description(): string {
    switch (this.mode) {
      case '2': return 'Les deux meilleurs groupes de chaque coach.';
      case 'final': return 'Groupes retenus comme finalistes.';
      case 'custom': return this.shownRubrique === 'global'
        ? `Les ${this.shownN} meilleurs groupes de la liste.`
        : `Les ${this.shownN} meilleurs groupes ${this.rubriqueLabel}.`;
      default: return 'Jusqu’à 100 groupes, classés par note.';
    }
  }
  get showRubrique(): boolean {
    return this.mode === '2' || (this.mode === 'custom' && this.shownRubrique !== 'global');
  }
  get canSelectFinal(): boolean {
    return this.can('FINALISTES') && !this.listeResponse?.results?.isComplet && !this.listeResponse?.results?.isArchived;
  }
  get finalChanged(): boolean {
    return this.finalIds.size !== this.savedFinalIds.size || [...this.finalIds].some(id => !this.savedFinalIds.has(id));
  }

  applyCriteria(): void {
    const n = Number(this.critereN);
    if (!Number.isInteger(n) || n < 1 || n > 200) { this.errorMessage = 'Indiquez un nombre de groupes entre 1 et 200.'; return; }
    this.shownN = n;
    this.shownRubrique = this.critereRubrique;
    this.refresh('custom');
  }

  /** Statut d'un groupe : enregistré comme finaliste, coché mais pas encore enregistré, ou décoché à retirer. */
  finalStatus(id: number): 'retenu' | 'ajout' | 'retrait' | null {
    const saved = this.savedFinalIds.has(id), checked = this.finalIds.has(id);
    if (saved && checked) return 'retenu';
    if (checked) return 'ajout';
    if (saved) return 'retrait';
    return null;
  }
  get pendingCount(): number {
    return [...this.finalIds].filter(id => !this.savedFinalIds.has(id)).length
      + [...this.savedFinalIds].filter(id => !this.finalIds.has(id)).length;
  }
  cancelFinalChanges(): void {
    this.finalIds = new Set(this.savedFinalIds);
  }

  loadFinalists(): void {
    this.groupService.findClassement(this.liste, 'final', 0).subscribe({
      next: data => { this.savedFinalIds = new Set(data.results.map(g => g.id)); this.finalIds = new Set(this.savedFinalIds); },
      error: error => { void this.showError(error); }
    });
  }

  toggleFinal(id: number, checked: boolean): void {
    checked ? this.finalIds.add(id) : this.finalIds.delete(id);
  }

  /** Coche tous les groupes affichés (ex. le top 3 par coach) comme finalistes. */
  selectShown(): void {
    for (const g of this.groupResponse?.results ?? []) this.finalIds.add(g.id);
  }

  saveFinalists(): void {
    if (this.savingFinal || !this.canSelectFinal) return;
    this.savingFinal = true;
    this.groupService.setFinalistes(this.liste, [...this.finalIds]).subscribe({
      next: response => {
        this.savingFinal = false;
        this.savedFinalIds = new Set(this.finalIds);
        this.notify.success(response.message || 'Finalistes enregistrés.');
        if (this.mode === 'final') this.refresh('final');
      },
      error: error => { this.savingFinal = false; this.notify.error(error, 'Impossible d’enregistrer les finalistes.'); }
    });
  }

  refresh(mode: string = this.mode, liste: number = this.liste) {
    if (!liste) return;
    this.mode = (['2', 'custom', 'final'].includes(mode) ? mode : '100') as typeof this.mode;
    const requestId = ++this.rankingRequest;
    this.loading = true;
    this.groupResponse = undefined;
    this.errorMessage = '';
    const request = this.mode === '100' ? this.groupService.findTop100(liste)
      : this.mode === '2' ? this.groupService.findTop2PerCoach(liste)
      : this.mode === 'final' ? this.groupService.findClassement(liste, 'final', 0)
      : this.groupService.findClassement(liste, this.shownRubrique, this.shownN);
    request.subscribe({
      next: data => {
        if (requestId !== this.rankingRequest) return;
        this.groupResponse = data;
        this.loading = false;
      },
      error: error => {
        if (requestId !== this.rankingRequest) return;
        this.loading = false;
        void this.showError(error);
      }
    });
  }

  reloadPage() {
    return this.paginatorService.reloadPage();
  }

}
