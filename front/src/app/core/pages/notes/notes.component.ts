import { Component, HostListener, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin, map } from 'rxjs';
import { NotifyService } from '../../services/notify.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { ProjetNavService } from '../../services/projet-nav.service';
import { GroupeModel } from '../../models/groupe.model';
import { ListeModel } from '../../models/liste.model';
import { JourModel } from '../../models/jour.model';
import { LogUser } from '../../models/user.model';
import { DialogComponent } from '../../ui/dialog/dialog.component';

const normaliser = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Note saisie : nombre entre 0 et 20 ; « 14,5 » est accepté. null = champ vide. */
export function lireNote(saisie: string | number | null | undefined): number | null {
  if (saisie === null || saisie === undefined || String(saisie).trim() === '') return null;
  return Number(String(saisie).replace(',', '.'));
}
export function noteValide(n: number | null): boolean {
  return n !== null && Number.isFinite(n) && n >= 0 && n <= 20;
}

/** Clé de la session de connexion : la fenêtre d'avertissement ne s'affiche qu'une fois par connexion. */
function cleSession(): string {
  const t = typeof localStorage !== 'undefined' ? localStorage.getItem('jwtToken') ?? '' : '';
  return t.slice(-24);
}

/**
 * Étape 5 — Notes (spécifications §4.12).
 */
@Component({
  selector: 'app-notes',
  imports: [FormsModule, DialogComponent],
  templateUrl: './notes.component.html',
  styleUrl: './notes.component.css',
})
export class NotesComponent implements OnInit {
  private notify = inject(NotifyService);
  private router = inject(Router);
  private auth = inject(AuthServiceImpl);
  private groupeService = inject(GroupeServiceImpl);
  private listeService = inject(ListeServiceImpl);
  private jourService = inject(JourServiceImpl);
  private projetNav = inject(ProjetNavService);

  user?: LogUser;
  liste = 0;
  projet?: ListeModel;
  groupes: GroupeModel[] = [];
  jours: JourModel[] = [];
  chargement = true;
  saving = false;

  /** Saisies en cours (texte du champ), par groupe. */
  saisies: Record<number, string> = {};

  keyword = '';
  coach = 0;
  salle = 0;
  vue: 'tous' | 'sans' = 'tous';
  parPage = 25;
  page = 0;

  avertissement = false;
  quitter = false;
  private resoudreQuitter?: (ok: boolean) => void;

  get modifiable(): boolean { return !!this.projet && !this.projet.isComplet && !this.projet.isArchived && this.auth.can('NOTES', this.user); }

  ngOnInit(): void {
    this.user = this.auth.getUser();
    if (!this.auth.can('NOTES', this.user)) { void this.router.navigate(['/app/not-found']); return; }
    this.liste = parseInt(localStorage.getItem('newListe') || '0', 10);
    // Un coach voit d'abord ses propres groupes (il peut enlever le filtre pour ceux qu'il évalue en jury).
    if (this.user?.role === 'ROLE_COACH') this.coach = this.user.id;
    forkJoin({
      projet: this.listeService.findById(this.liste).pipe(map(r => r.results)),
      groupes: this.groupeService.findParCoach(this.liste).pipe(map(r => r.results ?? [])),
      jours: this.jourService.findAllListe(this.liste).pipe(map(r => r.results ?? [])),
    }).subscribe({
      next: ({ projet, groupes, jours }) => {
        this.projet = projet;
        this.groupes = groupes;
        this.jours = jours;
        this.chargement = false;
        if (this.coach && !groupes.some(g => g.coachId === this.coach)) this.coach = 0;
        this.ouvrirAvertissement();
      },
      error: e => { this.chargement = false; this.notify.error(e, 'Impossible de charger les groupes.'); },
    });
  }

  // ---- Avertissement : une fois par connexion ----
  private ouvrirAvertissement(): void {
    const cle = cleSession();
    if (!cle || localStorage.getItem('notesAvertissementVu') === cle) return;
    this.avertissement = true;
  }
  fermerAvertissement(): void {
    this.avertissement = false;
    localStorage.setItem('notesAvertissementVu', cleSession());
  }
  get derniereJournee(): JourModel | undefined {
    const auj = new Date().toISOString().slice(0, 10);
    return [...this.jours].filter(j => (j.date ?? '') <= auj).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0];
  }
  voirEmargement(): void {
    this.fermerAvertissement();
    const j = this.derniereJournee;
    void this.router.navigate(j ? ['/app/projets', this.liste, 'journees', j.id] : ['/app/projets', this.liste, 'journees']);
  }

  // ---- Filtres ----
  get coachs(): { id: number; nom: string }[] {
    const m = new Map<number, string>();
    for (const g of this.groupes) if (g.coachId && g.coach) m.set(g.coachId, g.coach);
    return [...m].map(([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  }
  get salles(): { id: number; nom: string }[] {
    const m = new Map<number, string>();
    for (const g of this.groupes) if (g.salleId && g.salle) m.set(g.salleId, g.salle);
    return [...m].map(([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
  }
  sansNote(g: GroupeModel): boolean { return !(Number(g.note) > 0); }
  get nbSansNote(): number { return this.groupes.filter(g => this.sansNote(g)).length; }

  get filtres(): GroupeModel[] {
    const t = normaliser(this.keyword);
    return this.groupes.filter(g =>
      (!this.coach || g.coachId === this.coach) && (!this.salle || g.salleId === this.salle)
      && (this.vue === 'tous' || this.sansNote(g) || this.modifie(g))
      && (!t || normaliser(`${g.libelle} ${g.coach ?? ''} ${g.salle ?? ''}`).includes(t)));
  }
  get nbPages(): number { return Math.max(1, Math.ceil(this.filtres.length / this.parPage)); }
  get visibles(): GroupeModel[] { return this.filtres.slice(this.page * this.parPage, (this.page + 1) * this.parPage); }
  filtrer(): void { this.page = 0; }

  // ---- Saisie ----
  valeur(g: GroupeModel): string {
    if (Object.hasOwn(this.saisies, g.id)) return this.saisies[g.id];
    return this.sansNote(g) ? '' : String(g.note);
  }
  saisir(g: GroupeModel, texte: string): void {
    if (!this.modifiable) return;
    const avant = this.sansNote(g) ? '' : String(g.note);
    const n = lireNote(texte);
    if (texte.trim() === avant || (n !== null && n === Number(g.note) && !this.sansNote(g))) delete this.saisies[g.id];
    else this.saisies[g.id] = texte;
  }
  modifie(g: GroupeModel): boolean { return Object.hasOwn(this.saisies, g.id); }
  enErreur(g: GroupeModel): boolean { return this.modifie(g) && !noteValide(lireNote(this.saisies[g.id])); }
  get nbModifs(): number { return Object.keys(this.saisies).length; }
  get nbErreurs(): number { return this.groupes.filter(g => this.enErreur(g)).length; }

  annuler(): void { this.saisies = {}; }

  enregistrer(): Promise<boolean> {
    return new Promise(resolve => {
      if (!this.nbModifs || this.nbErreurs || this.saving) { resolve(!this.nbModifs); return; }
      const notes = Object.entries(this.saisies).map(([id, t]) => ({ id: Number(id), note: lireNote(t)! }));
      this.saving = true;
      this.listeService.setNotes({ notes }).subscribe({
        next: () => {
          for (const n of notes) { const g = this.groupes.find(x => x.id === n.id); if (g) g.note = n.note; }
          this.saisies = {};
          this.saving = false;
          this.notify.success(`${notes.length} note(s) enregistrée(s).`);
          resolve(true);
        },
        error: e => { this.saving = false; void this.notify.echecEnregistrement(e, 'Les notes n’ont pas été enregistrées. Vos saisies sont conservées.').then(r => { if (r) void this.enregistrer(); }); resolve(false); },
      });
    });
  }

  allerFinalistes(): void { void this.projetNav.allerA(4); }

  // ---- Quitter avec des modifications ----
  /** Appelé par le garde de route : fenêtre « Quitter sans enregistrer ? ». */
  peutQuitter(): Promise<boolean> | boolean {
    if (!this.nbModifs) return true;
    this.quitter = true;
    return new Promise(resolve => this.resoudreQuitter = resolve);
  }
  repondreQuitter(choix: 'rester' | 'quitter' | 'enregistrer'): void {
    if (choix === 'enregistrer') {
      if (this.nbErreurs) { this.quitter = false; this.resoudreQuitter?.(false); return; }
      void this.enregistrer().then(ok => { this.quitter = false; this.resoudreQuitter?.(ok); });
      return;
    }
    this.quitter = false;
    if (choix === 'quitter') this.saisies = {};
    this.resoudreQuitter?.(choix === 'quitter');
  }

  /** Fermeture ou rechargement de l'onglet avec des notes non enregistrées. */
  @HostListener('window:beforeunload', ['$event'])
  avantFermeture(e: BeforeUnloadEvent): void {
    if (this.nbModifs) e.preventDefault();
  }

  futur(j: JourModel): boolean { return (j.date ?? '') > new Date().toISOString().slice(0, 10); }
  /** Journée passée dont des coachs n'ont pas pointé (les journées à venir ne sont pas signalées). */
  incomplete(j: JourModel): boolean { return !this.futur(j) && !!j.pointage && j.pointage.faits < j.pointage.attendus; }

  pointageJour(j: JourModel): string {
    return j.pointage ? `${j.pointage.faits}/${j.pointage.attendus}` : '—';
  }
}
