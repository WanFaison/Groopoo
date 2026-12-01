import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { ProjetNavService } from '../../services/projet-nav.service';
import { Component, OnInit, inject } from '@angular/core';
import { NotifyService } from '../../services/notify.service';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, forkJoin, finalize } from 'rxjs';
import { readAssignmentDraft, writeAssignmentDraft, clearAssignmentDraft } from '../../services/drafts/assignment-draft';
import { SalleServiceImpl } from '../../services/impl/salle.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { PaginatorService } from '../../services/pagination.service';
import { ListeModel } from '../../models/liste.model';
import { RestResponse } from '../../models/rest.response';
import { CoachModel } from '../../models/coach.model';
import { SalleModel } from '../../models/salle.model';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { CoachSalleActionsComponent } from './coach-salle-actions/coach-salle-actions.component';

export type VueCoachs = 'tous' | 'selectionnes' | 'sansSalle';

interface CoachSelection { id: number; add: boolean; nom: string; salleId?: number | null; }

@Component({
  selector: 'app-form-coach', imports: [CommonModule, FormsModule, RouterLink, DialogComponent, CoachSalleActionsComponent],
  templateUrl: './form-coach.component.html', styleUrl: './form-coach.component.css'
})
export class FormCoachComponent implements OnInit {
  private projetNav = inject(ProjetNavService);
  private notify = inject(NotifyService);
  selectingAll = false;
  coachForm: CoachSelection[] = [];
  coachResponse?: RestResponse<CoachModel[]>;
  listeResponse?: RestResponse<ListeModel>;
  rooms: SalleModel[] = [];
  liste = 0;
  ecole = 0;
  keyword = '';
  msg = '';
  loading = false;
  saving = false;

  /** Segment Tous / Sélectionnés / Sans salle (spécifications §4.9). */
  vue: VueCoachs = 'tous';
  /** Groupes actuellement confiés à chaque coach dans ce projet. */
  groupesParCoach = new Map<number, number>();
  /** Salle enregistrée de chaque coach déjà réparti (une seule salle par coach). */
  sallesEnregistrees = new Map<number, number | null>();
  /** Ordre de répartition des groupes à la validation. */
  ordre: 'aleatoire' | 'ordre' = (typeof window !== 'undefined' && localStorage.getItem('ordreRepartition') === 'ordre') ? 'ordre' : 'aleatoire';
  confirmationOuverte = false;
  private recherche$ = new Subject<void>();

  constructor(private salleService: SalleServiceImpl, private paginatorService: PaginatorService,
    private listeService: ListeServiceImpl, private coachService: CoachServiceImpl) {}

  ngOnInit(): void {
    if (typeof window === 'undefined') return;
    this.liste = Number(localStorage.getItem('newListe') || 0);
    if (!this.liste) return;
    this.recherche$.pipe(debounceTime(300)).subscribe(() => this.filter());
    this.chargerGroupesParCoach();
    const draft = readAssignmentDraft<CoachSelection>('coachForm', this.liste);
    this.coachForm = draft ?? [];
    this.loading = true;
    this.listeService.findById(this.liste).subscribe({
      next: data => {
        this.listeResponse = data;
        this.ecole = data.results.ecoleId;
        this.refresh();
        forkJoin({ active: this.coachService.findByListe(this.liste), rooms: this.salleService.findByEcole(this.ecole) })
          .pipe(finalize(() => this.loading = false)).subscribe({
            next: response => {
              this.rooms = response.rooms.results;
              this.loadAvailability();
              // Le brouillon n'est repris que si les affectations enregistrées n'ont pas changé depuis
              // (ex. « Changer de coach » sur la page Groupes) : sinon il afficherait un état périmé.
              this.memoriserSalles(response.active.results);
              const cleBase = `coachForm:base:${this.liste}`;
              const base = JSON.stringify(response.active.results.map(c => [c.id, (c.salles ?? []).map(x => x.id).sort((a, b) => a - b)]).sort((a, b) => (a[0] as number) - (b[0] as number)));
              const perime = draft !== null && localStorage.getItem(cleBase) !== base;
              if (draft === null || perime) {
                localStorage.setItem(cleBase, base);
                if (perime) this.notify.success('Les affectations ont changé depuis vos derniers choix : la page affiche l’état enregistré.');
                this.coachForm = response.active.results.map(coach => ({id: coach.id, nom: `${coach.nom} ${coach.prenom}`.trim(), add: true,
                  salleId: coach.salles?.length === 1 ? coach.salles[0].id : null}));
              } else {
                // Upgrade an older draft without guessing room-to-coach pairs by position.
                for (const selection of this.coachForm) {
                  if (selection.salleId !== undefined) continue;
                  const rooms = response.active.results.find(coach => coach.id === selection.id)?.salles;
                  selection.salleId = rooms?.length === 1 ? rooms[0].id : null;
                }
              }
              writeAssignmentDraft('coachForm', this.liste, this.coachForm);
            },
            error: error => this.msg = error.error?.error || 'Impossible de charger les affectations et les salles disponibles.'
          });
      },
      error: () => { this.loading = false; this.msg = 'Impossible de charger cette liste.'; }
    });
  }

  get readOnly(): boolean { return !this.listeResponse || this.listeResponse.results.isArchived || this.listeResponse.results.isComplet; }
  get selectedCoaches(): CoachSelection[] { return this.coachForm.filter(coach => coach.add); }
  get selectedCoachCount(): number { return this.selectedCoaches.length; }
  get selectedRoomCount(): number { return this.selectedCoaches.filter(coach => this.isAvailable(coach.salleId) && !this.roomTaken(coach.salleId!, coach.id)).length; }
  checkAdded(id: number): boolean { return this.coachForm.find(coach => coach.id === id)?.add || false; }
  roomFor(id: number): number | null { return this.coachForm.find(coach => coach.id === id)?.salleId ?? null; }
  roomLabel(id?: number | null): string { return this.rooms.find(room => room.id === id)?.libelle || 'Salle à choisir'; }
  roomTaken(roomId: number, coachId: number): boolean { return this.selectedCoaches.some(coach => coach.id !== coachId && coach.salleId === roomId); }

  onFormChange(id: number, nom: string, event: Event): void {
    if (this.loading || this.saving || this.readOnly) return;
    const add = (event.target as HTMLInputElement).checked;
    const row = this.coachForm.find(coach => coach.id === id);
    if (row) { row.add = add; if (add && row.salleId && this.roomTaken(row.salleId, id)) row.salleId = null; }
    else this.coachForm.push({id, nom, add, salleId: null});
    this.persist();
  }
  onRoomChange(id: number, salleId: number | null): void {
    if (this.loading || this.saving || this.readOnly) return;
    const row = this.coachForm.find(coach => coach.id === id && coach.add);
    if (!row) return;
    if (salleId && (this.roomTaken(salleId, id) || !this.isAvailable(salleId))) return;
    row.salleId = salleId;
    this.persist();
  }
  private persist(): void { this.msg = ''; writeAssignmentDraft('coachForm', this.liste, this.coachForm); }

  // ---- Étape 1 : coachs ----
  /** Sélectionne tous les coachs de l'organisation (toutes les pages), en gardant leurs salles déjà choisies. */
  selectAll(): void {
    if (this.loading || this.saving || this.readOnly || this.selectingAll) return;
    this.selectingAll = true;
    this.coachService.findAllByEcole(this.ecole).pipe(finalize(() => this.selectingAll = false)).subscribe({
      next: data => {
        for (const coach of data.results) {
          const row = this.coachForm.find(c => c.id === coach.id);
          if (row) row.add = true;
          else this.coachForm.push({id: coach.id, nom: `${coach.nom} ${coach.prenom}`.trim(), add: true, salleId: null});
        }
        this.dropDuplicateRooms();
        this.persist();
        this.notify.success(`${this.selectedCoachCount} coach(s) sélectionné(s).`);
      },
      error: error => this.notify.error(error, 'Impossible de charger les coachs.')
    });
  }

  deselectAll(): void {
    if (this.loading || this.saving || this.readOnly) return;
    this.coachForm.forEach(coach => coach.add = false);
    this.persist();
  }

  // ---- Étape 2 : salles ----
  /** Une salle différente, tirée au hasard, pour chaque coach sélectionné. */
  async randomRooms(): Promise<void> {
    if (this.loading || this.saving || this.readOnly) return;
    const coaches = this.selectedCoaches;
    if (!coaches.length) { this.msg = 'Sélectionnez au moins un coach.'; return; }
    const available = this.availableRooms;
    if (available.length < coaches.length) {
      const n = this.norme;
      this.msg = `Pas assez de salles disponibles : ${available.length} salle(s) cochée(s) pour ${coaches.length} coach(s). `
        + 'Cochez d’autres salles disponibles ou désélectionnez des coachs'
        + (n.etat === 'trop' || n.etat === 'ok' ? ` (la norme permet ${n.coachsMin} à ${n.coachsMax} coachs pour ${this.groupCount} groupes).` : '.');
      return;
    }
    if (coaches.some(c => c.salleId) && !(await this.notify.confirm('Remplacer les salles déjà choisies ?',
      'Chaque coach sélectionné recevra une nouvelle salle tirée au hasard.', 'Tirer au hasard'))) return;
    const rooms = FormCoachComponent.shuffle(available.map(room => room.id));
    coaches.forEach((coach, index) => coach.salleId = rooms[index]);
    this.persist();
    this.notify.success(`${coaches.length} salle(s) attribuée(s) au hasard.`);
  }

  // ---- Salles disponibles pour cette liste (parmi toutes les salles de l'organisation) ----
  availableIds = new Set<number>();
  private get availabilityKey(): string { return `sallesDispo:${this.liste}`; }

  /** Par défaut toutes les salles ; sinon le choix mémorisé pour cette liste (salles supprimées ignorées). */
  private loadAvailability(): void {
    let stored: number[] | null = null;
    try { stored = JSON.parse(localStorage.getItem(this.availabilityKey) ?? 'null'); } catch { stored = null; }
    const ids = new Set(this.rooms.map(room => room.id));
    this.availableIds = new Set(Array.isArray(stored) ? stored.filter(id => ids.has(id)) : [...ids]);
  }

  get availableRooms(): SalleModel[] { return this.rooms.filter(room => this.availableIds.has(room.id)); }
  isAvailable(id?: number | null): boolean { return !!id && this.availableIds.has(id); }

  /** Salles regroupées par étage pour le choix des disponibilités. */
  get roomsByFloor(): { etage: string; rooms: SalleModel[] }[] {
    const floors = new Map<string, SalleModel[]>();
    for (const room of this.rooms) {
      const key = room.etage || 'Sans étage';
      floors.set(key, [...(floors.get(key) ?? []), room]);
    }
    return [...floors.entries()].map(([etage, rooms]) => ({ etage, rooms }));
  }

  setAvailable(id: number, available: boolean): void {
    available ? this.availableIds.add(id) : this.availableIds.delete(id);
    this.saveAvailability();
  }

  setAllAvailable(available: boolean, rooms: SalleModel[] = this.rooms): void {
    for (const room of rooms) available ? this.availableIds.add(room.id) : this.availableIds.delete(room.id);
    this.saveAvailability();
  }

  /** Un coach dont la salle n'est plus disponible la perd (elle sera à choisir ou à tirer de nouveau). */
  private saveAvailability(): void {
    localStorage.setItem(this.availabilityKey, JSON.stringify([...this.availableIds]));
    let freed = 0;
    for (const coach of this.selectedCoaches) {
      if (coach.salleId && !this.availableIds.has(coach.salleId)) { coach.salleId = null; freed++; }
    }
    if (freed) {
      this.persist();
      this.notify.notice(`${freed} coach(s) n’ont plus de salle : leur salle n’est plus disponible.`);
    }
  }

  /** Mélange de Fisher-Yates (chaque ordre a la même probabilité). */
  static shuffle<T>(items: T[], random: () => number = Math.random): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /** Après « Tout sélectionner », deux coachs ne peuvent pas garder la même salle. */
  private dropDuplicateRooms(): void {
    const seen = new Set<number>();
    for (const coach of this.selectedCoaches) {
      if (!coach.salleId) continue;
      if (seen.has(coach.salleId)) coach.salleId = null; else seen.add(coach.salleId);
    }
  }

  get groupCount(): number { return Number(this.listeResponse?.results?.count ?? 0); }

  // ---- Norme : nombre de groupes par coach ----
  minParCoach = FormCoachComponent.readNorm('groupesParCoachMin', 5);
  maxParCoach = FormCoachComponent.readNorm('groupesParCoachMax', 8);
  /** Unité de la norme : par coach ou par salle (identiques, un coach occupant une salle). */
  normeUnite: 'coach' | 'salle' = (typeof window !== 'undefined' && localStorage.getItem('normeUnite') === 'salle') ? 'salle' : 'coach';
  get uniteLabel(): string { return this.normeUnite === 'salle' ? 'salle' : 'coach'; }
  /** Salles disponibles insuffisantes pour le minimum requis par la norme. */
  get sallesInsuffisantes(): boolean { return this.groupCount > 0 && this.availableRooms.length < this.norme.coachsMin; }

  private static readNorm(key: string, fallback: number): number {
    const value = typeof window !== 'undefined' ? Number(localStorage.getItem(key)) : NaN;
    return Number.isInteger(value) && value > 0 ? value : fallback;
  }

  saveNorm(): void {
    if (this.minParCoach > this.maxParCoach) [this.minParCoach, this.maxParCoach] = [this.maxParCoach, this.minParCoach];
    localStorage.setItem('groupesParCoachMin', String(this.minParCoach));
    localStorage.setItem('groupesParCoachMax', String(this.maxParCoach));
    localStorage.setItem('normeUnite', this.normeUnite);
  }

  /**
   * Avec une répartition à parts égales, chaque coach reçoit ⌊G/C⌋ ou ⌈G/C⌉ groupes.
   * Coachs nécessaires pour rester entre min et max : de ⌈G/max⌉ à ⌊G/min⌋.
   */
  get norme(): { coachsMin: number; coachsMax: number; parCoachMin: number; parCoachMax: number; etat: 'ok' | 'trop' | 'pas-assez' | 'impossible' | 'vide' } {
    const g = this.groupCount, c = this.selectedCoachCount;
    const min = Math.max(1, this.minParCoach), max = Math.max(min, this.maxParCoach);
    const coachsMin = Math.ceil(g / max), coachsMax = Math.floor(g / min);
    const parCoachMin = c ? Math.floor(g / c) : 0, parCoachMax = c ? Math.ceil(g / c) : 0;
    const etat = !g || !c ? 'vide' : coachsMin > coachsMax ? 'impossible' : c > coachsMax ? 'trop' : c < coachsMin ? 'pas-assez' : 'ok';
    return { coachsMin, coachsMax, parCoachMin, parCoachMax, etat };
  }

  /** Retire au hasard les coachs en trop pour respecter le minimum de groupes par coach. */
  async adjustSelection(): Promise<void> {
    const { coachsMax, etat } = this.norme;
    if (etat !== 'trop' || this.loading || this.saving || this.readOnly) return;
    const surplus = this.selectedCoachCount - coachsMax;
    if (!(await this.notify.confirm(`Retirer ${surplus} coach(s) au hasard ?`,
      `Il restera ${coachsMax} coachs sélectionnés. Vous pourrez ensuite cocher ou décocher des coachs à la main.`, 'Retirer au hasard'))) return;
    for (const coach of FormCoachComponent.shuffle(this.selectedCoaches).slice(0, surplus)) coach.add = false;
    this.persist();
    this.notify.success(`${coachsMax} coachs sélectionnés : chacun aura ${this.norme.parCoachMin === this.norme.parCoachMax ? this.norme.parCoachMin : this.norme.parCoachMin + ' à ' + this.norme.parCoachMax} groupes.`);
  }

  checkValidForm(): boolean {
    const selected = this.selectedCoaches;
    return !this.loading && selected.length > 0 && selected.every(coach => this.isAvailable(coach.salleId))
      && new Set(selected.map(coach => coach.salleId)).size === selected.length;
  }
  // ---- Étape 3 : groupes ----
  /** Répartit les groupes entre les paires coach–salle : dans l'ordre des groupes, ou aléatoirement. */
  async assignCoaches(aleatoire = false): Promise<void> {
    if (this.saving || this.readOnly) return;
    if (!this.checkValidForm()) { this.msg = 'Choisissez une salle disponible pour chaque coach sélectionné.'; return; }
    const n = this.norme;
    if ((n.etat === 'trop' || n.etat === 'pas-assez' || n.etat === 'impossible') && !(await this.notify.confirm(`Hors de la norme de groupes par ${this.uniteLabel}`,
      `Chaque ${this.uniteLabel} aurait ${n.parCoachMin === n.parCoachMax ? n.parCoachMin : n.parCoachMin + ' à ' + n.parCoachMax} groupes (norme : ${this.minParCoach} à ${this.maxParCoach}). Répartir quand même ?`,
      'Répartir quand même', true))) return;
    if (aleatoire && !(await this.notify.confirm('Répartir les groupes aléatoirement ?',
      `Les groupes de la liste seront tirés au hasard et répartis à parts égales entre les ${this.selectedCoachCount} paires coach–salle. Les affectations et jurys actuels seront remplacés.`,
      'Répartir aléatoirement'))) return;
    this.enregistrer(aleatoire);
  }

  /** Enregistre les paires coach–salle et répartit les groupes (dans l'ordre ou au hasard), puis ouvre les jurys. */
  private enregistrer(aleatoire: boolean): void {
    if (this.saving || this.readOnly || !this.checkValidForm()) return;
    this.saving = true; this.msg = '';
    this.coachService.assignCoaches({liste: this.liste, coachs: this.selectedCoaches.map(coach => ({id: coach.id, salleId: coach.salleId})), ...(aleatoire ? {aleatoire: true} : {})})
      .pipe(finalize(() => this.saving = false)).subscribe({
        next: response => {
          if (response.data !== 0) this.msg = response.message || 'Impossible d’enregistrer les affectations.';
          else {
            clearAssignmentDraft(this.liste);
            this.notify.success('Répartition validée : groupes et jurys générés.');
            this.changeState(5);
          }
        },
        error: error => this.msg = error.error?.error || error.error?.message || 'Enregistrement impossible. Vos choix ont été conservés.'
      });
  }
  changeState(num: number): void { void this.projetNav.allerA(num); }

  // ---- Présentation §4.9 ----
  rechercher(): void { this.recherche$.next(); }

  chargerGroupesParCoach(): void {
    this.coachService.findCoachsListe(this.liste).subscribe({
      next: r => { this.groupesParCoach = new Map((r.results ?? []).map(c => [c.id, c.nbGroupes ?? 0])); this.memoriserSalles((r.results ?? []).filter(c => (c.nbGroupes ?? 0) > 0)); },
      error: () => { /* colonne Groupes vide : sans gravité */ },
    });
  }

  /** Après « Ajouter un coach à une salle » ou « Changer de coach ». */
  apresChangement(): void {
    this.chargerGroupesParCoach();
    this.refresh(this.liste, this.coachResponse?.currentPage ?? 0, this.keyword);
  }

  /** Coachs du segment Sélectionnés / Sans salle (sélection en cours, toutes pages), filtrés par la recherche. */
  get lignesSelection(): { id: number; nom: string }[] {
    const k = this.keyword.trim().toLowerCase();
    return this.selectedCoaches
      .filter(c => this.vue === 'selectionnes' || !this.isAvailable(c.salleId) || this.roomTaken(c.salleId!, c.id))
      .filter(c => !k || c.nom.toLowerCase().includes(k))
      .map(c => ({ id: c.id, nom: c.nom }));
  }

  get sansSalleCount(): number { return this.selectedCoachCount - this.selectedRoomCount; }

  /** « Complète » : coach sélectionné avec une salle disponible qui n'est qu'à lui. */
  affectation(id: number): 'complete' | 'sans-salle' | null {
    if (!this.checkAdded(id)) return null;
    const salle = this.roomFor(id);
    return salle && this.isAvailable(salle) && !this.roomTaken(salle, id) ? 'complete' : 'sans-salle';
  }

  /** Raison du bouton « Valider la répartition » désactivé ; '' s'il est actif. */
  get raisonValider(): string {
    if (this.loading) return 'Chargement…';
    if (this.readOnly) return 'Projet verrouillé ou archivé : la répartition ne peut plus changer.';
    if (!this.selectedCoachCount) return 'Sélectionnez au moins un coach.';
    if (this.sansSalleCount) return `${this.sansSalleCount} coach(s) sans salle : choisissez une salle ou tirez-les au hasard.`;
    if (this.groupCount && this.selectedCoachCount > this.groupCount) {
      const g = this.groupCount, c = this.selectedCoachCount;
      return `${c} coachs cochés pour ${g} groupe${g > 1 ? 's' : ''} : chaque coach doit recevoir au moins un groupe. Décochez ${c - g} coach${c - g > 1 ? 's' : ''}.`;
    }
    if (this.saving) return 'Enregistrement…';
    return '';
  }

  private memoriserSalles(coachs: { id: number; salles?: { id: number }[] }[]): void {
    this.sallesEnregistrees = new Map(coachs.map(c => [c.id, c.salles?.length === 1 ? c.salles[0].id : null]));
  }

  /** Mêmes coachs que la répartition enregistrée, seules des salles changent : pas besoin de tout redistribuer. */
  get sallesChangees(): number {
    const coches = this.selectedCoaches;
    if (!coches.length || coches.length !== this.sallesEnregistrees.size || coches.some(c => !this.sallesEnregistrees.has(c.id))) return 0;
    return coches.filter(c => c.salleId !== this.sallesEnregistrees.get(c.id)).length;
  }

  /** Change seulement les salles : chaque coach garde ses groupes et ses jurys. */
  changerSalles(): void {
    if (this.saving || this.readOnly || !this.checkValidForm()) return;
    this.confirmationOuverte = false;
    this.saving = true; this.msg = '';
    this.coachService.assignCoaches({ liste: this.liste, sallesSeulement: true, coachs: this.selectedCoaches.map(c => ({ id: c.id, salleId: c.salleId })) })
      .pipe(finalize(() => this.saving = false)).subscribe({
        next: r => { clearAssignmentDraft(this.liste); this.notify.success(r.message || 'Salles mises à jour.'); this.apresChangement(); },
        error: e => this.msg = e.error?.error || e.error?.message || 'Enregistrement impossible. Vos choix ont été conservés.',
      });
  }

  saveOrdre(): void { localStorage.setItem('ordreRepartition', this.ordre); }

  /** « Valider la répartition » : contrôle de la norme, puis fenêtre de confirmation. */
  async valider(): Promise<void> {
    if (this.raisonValider) { this.msg = this.raisonValider; return; }
    if (this.sallesChangees) { this.confirmationOuverte = true; return; }
    const n = this.norme;
    if ((n.etat === 'trop' || n.etat === 'pas-assez' || n.etat === 'impossible') && !(await this.notify.confirm(`Hors de la norme de groupes par ${this.uniteLabel}`,
      `Chaque ${this.uniteLabel} aurait ${n.parCoachMin === n.parCoachMax ? n.parCoachMin : n.parCoachMin + ' à ' + n.parCoachMax} groupes (norme : ${this.minParCoach} à ${this.maxParCoach}). Répartir quand même ?`,
      'Répartir quand même', true))) return;
    this.confirmationOuverte = true;
  }

  confirmerRepartition(): void {
    this.confirmationOuverte = false;
    this.enregistrer(this.ordre === 'aleatoire');
  }
  refresh(liste = this.liste, page = 0, keyword = '', ecole = this.ecole): void {
    this.coachService.findAllPg(page, keyword, ecole, liste).subscribe({next: data => this.coachResponse = data,
      error: () => this.msg = 'Impossible de charger les coachs.'});
  }
  filter(): void { this.refresh(this.liste, 0, this.keyword); }
  paginate(page: number): void { if (page >= 0 && page < (this.coachResponse?.totalPages ?? 1)) this.refresh(this.liste, page, this.keyword); }
  reloadPage(): void { this.paginatorService.reloadPage(); }
}
