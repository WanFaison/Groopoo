import { Component, HostListener, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin, of, catchError } from 'rxjs';
import { NotifyService } from '../../services/notify.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { SalleServiceImpl } from '../../services/impl/salle.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { AbsenceImplService } from '../../services/impl/absence.service.impl';
import { ProjetNavService } from '../../services/projet-nav.service';
import { ListeModel } from '../../models/liste.model';
import { CoachModel } from '../../models/coach.model';
import { SalleModel } from '../../models/salle.model';
import { GroupeJourModel, GroupeModel } from '../../models/groupe.model';
import { JourModel } from '../../models/jour.model';
import { EtudiantJourModel } from '../../models/etudiant.model';
import { LogUser } from '../../models/user.model';
import { parseServerDate } from '../../models/jour-pointage';
import { lireNote, noteValide } from '../notes/notes.component';
import { DialogComponent } from '../../ui/dialog/dialog.component';

/** Journée « en cours » : celle du jour, sinon la dernière passée, sinon la prochaine. */
export function journeeEnCours(jours: JourModel[], aujourdhui = new Date()): JourModel | undefined {
  const t = `${aujourdhui.getFullYear()}-${String(aujourdhui.getMonth() + 1).padStart(2, '0')}-${String(aujourdhui.getDate()).padStart(2, '0')}`;
  const tries = [...jours].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  return tries.find(j => j.date === t) ?? [...tries].reverse().find(j => (j.date ?? '') < t) ?? tries[0];
}

/** « Salle 102 » : on n'ajoute « Salle » que si le nom ne le contient pas déjà. */
export function nomSalle(libelle?: string | null): string {
  if (!libelle) return 'Sans salle';
  return /^salle\b/i.test(libelle.trim()) ? libelle : `Salle ${libelle}`;
}

type Ligne = { id: number; emargement1: boolean; emargement2: boolean };

/**
 * Espace coach (§4.19) : uniquement ses groupes et sa salle.
 * Un administrateur peut l'ouvrir en démonstration (choix du coach, lecture seule).
 */
@Component({
  selector: 'app-espace-coach',
  imports: [FormsModule, RouterLink, DialogComponent],
  templateUrl: './espace-coach.component.html',
  styleUrl: './espace-coach.component.css',
})
export class EspaceCoachComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthServiceImpl);
  private notify = inject(NotifyService);
  private listes = inject(ListeServiceImpl);
  private coachService = inject(CoachServiceImpl);
  private salleService = inject(SalleServiceImpl);
  private groupeService = inject(GroupeServiceImpl);
  private jourService = inject(JourServiceImpl);
  private absenceService = inject(AbsenceImplService);
  private projetNav = inject(ProjetNavService);

  readonly nomSalle = nomSalle;
  user?: LogUser;
  /** Aperçu d'un administrateur ou d'un responsable : rien ne s'enregistre. */
  demo = false;

  projets: ListeModel[] = [];
  projet?: ListeModel;
  coachs: CoachModel[] = [];
  coach = 0;
  salles: SalleModel[] = [];
  groupes: GroupeModel[] = [];
  jours: JourModel[] = [];
  jour?: JourModel;
  chargement = true;

  // Appel
  appel: GroupeJourModel[] = [];
  chargeAppel = false;
  modifs: Ligne[] = [];
  savingAppel = false;
  pointageBusy = false;

  // Notes
  saisies: Record<number, string> = {};
  savingNotes = false;
  groupeOuvert?: GroupeModel;

  get coachChoisi(): CoachModel | undefined { return this.coachs.find(c => c.id === this.coach); }
  get nomCoach(): string {
    const c = this.coachChoisi;
    return c ? `${c.nom ?? ''} ${c.prenom ?? ''}`.trim() : (this.user?.username ?? '');
  }
  get maSalle(): SalleModel | undefined {
    const id = this.coachChoisi?.salles?.[0]?.id;
    return this.salles.find(s => s.id === id);
  }
  get salleLibelle(): string { return this.coachChoisi?.salles?.[0]?.libelle ?? ''; }
  get modifiable(): boolean { return !this.demo && !!this.projet && !this.projet.isArchived && !this.projet.isComplet; }
  get peutPointer(): boolean { return this.modifiable && this.auth.can('POINTAGE', this.user); }
  get peutAppel(): boolean { return this.modifiable && this.auth.can('ABSENCES', this.user); }
  get peutNoter(): boolean { return this.modifiable && this.auth.can('NOTES', this.user); }
  /** « 18-11-2026 » */
  dateJ(d?: string): string { return (d ?? '').split('-').reverse().join('-'); }
  get nbGroupesAppel(): number { return this.appel.length; }

  readonly annee = new Date().getFullYear();
  get numeroJour(): number { return this.jour ? [...this.jours].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')).indexOf(this.jour) + 1 : 0; }

  /** Pointage du coach affiché pour la journée choisie. */
  get pointe(): { ok: boolean; le: string | null } {
    const p = this.jour?.pointage;
    if (!p) return { ok: false, le: null };
    if (!this.demo) return { ok: p.moi.pointee, le: p.moi.le };
    const x = p.pointes.find(q => q.id === this.coach);
    return { ok: !!x, le: x?.le ?? null };
  }
  heure(le: string | null): string {
    const d = parseServerDate(le);
    return d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
  }

  get membresAppel(): EtudiantJourModel[] { return this.appel.flatMap(g => g.etudiants); }
  get nbAbsences(): number { return this.membresAppel.reduce((n, e) => n + (e.emargement1 ? 0 : 1) + (e.emargement2 ? 0 : 1), 0); }
  absencesGroupe(g: GroupeJourModel): number { return g.etudiants.reduce((n, e) => n + (e.emargement1 ? 0 : 1) + (e.emargement2 ? 0 : 1), 0); }
  get peutEnregistrerAppel(): boolean { return this.peutAppel && !this.savingAppel && !!this.appel.length && (this.modifs.length > 0 || !this.pointe.ok); }

  /** Garde « Quitter sans enregistrer ? » : appel et notes saisis mais pas enregistrés. */
  modifsEnAttente(): string | null {
    if (this.demo) return null;
    if (this.modifs.length && this.nbNotesModifiees) return 'L’appel et des notes modifiés ne sont pas enregistrés';
    if (this.modifs.length) return `L’appel de ${this.modifs.length} membre${this.modifs.length > 1 ? 's' : ''} n’est pas enregistré`;
    if (this.nbNotesModifiees) return `${this.nbNotesModifiees} note${this.nbNotesModifiees > 1 ? 's modifiées ne sont pas enregistrées' : ' modifiée n’est pas enregistrée'}`;
    return null;
  }
  get nbNotesModifiees(): number { return Object.keys(this.saisies).length; }
  get nbNotesErreur(): number { return Object.values(this.saisies).filter(t => !noteValide(lireNote(t))).length; }

  constructor() {
    // Barre du bas (mobile) : Appel → #appel, Notes → #notes.
    this.route.fragment.pipe(takeUntilDestroyed()).subscribe(f => {
      if (f) setTimeout(() => document.getElementById(f)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      else if (typeof window !== 'undefined') window.scrollTo?.({ top: 0 });
    });
  }

  ngOnInit(): void {
    this.user = this.auth.getUser();
    this.demo = this.user?.role !== 'ROLE_COACH';
    const coachId = this.demo ? 0 : (this.user?.id ?? 0);
    this.listes.findAll(0, '', 0, 0, 0, coachId, 0).subscribe({
      next: r => {
        this.projets = (r.results ?? []).filter(p => !p.isArchived);
        const memo = Number(localStorage.getItem('newListe'));
        const p = this.projets.find(x => x.id === memo) ?? this.projets[0];
        if (p) this.choisirProjet(p.id); else this.chargement = false;
      },
      error: e => { this.chargement = false; this.notify.error(e, 'Impossible de charger vos projets.'); },
    });
  }

  choisirProjet(id: number): void {
    this.projet = this.projets.find(p => p.id === id);
    if (!this.projet) return;
    localStorage.setItem('newListe', String(id));
    this.chargement = true;
    this.modifs = []; this.saisies = {};
    forkJoin({
      coachs: this.coachService.findCoachsListe(id).pipe(catchError(() => of({ results: [] as CoachModel[] }))),
      salles: this.salleService.findByList(id).pipe(catchError(() => of({ results: [] as SalleModel[] }))),
      jours: this.jourService.findAllListe(id).pipe(catchError(() => of({ results: [] as JourModel[] }))),
    }).subscribe(({ coachs, salles, jours }) => {
      const avec = (coachs.results ?? []).filter(c => (c.nbGroupes ?? 0) > 0);
      this.coachs = this.demo ? avec : (coachs.results ?? []).filter(c => c.id === this.user?.id);
      this.coach = this.demo ? (this.coachs.some(c => c.id === this.coach) ? this.coach : (this.coachs[0]?.id ?? 0)) : (this.user?.id ?? 0);
      this.salles = salles.results ?? [];
      this.jours = jours.results ?? [];
      this.jour = journeeEnCours(this.jours);
      this.chargerCoach();
    });
  }

  choisirCoach(id: number): void { this.coach = id; this.modifs = []; this.saisies = {}; this.chargerCoach(); }

  private chargerCoach(): void {
    if (!this.projet || !this.coach) { this.groupes = []; this.appel = []; this.chargement = false; return; }
    this.chargement = true;
    this.groupeService.findAll(this.projet.id, 0, 200, { coach: this.coach }).pipe(finalize(() => this.chargement = false)).subscribe({
      next: r => this.groupes = r.results ?? [],
      error: e => this.notify.error(e, 'Impossible de charger vos groupes.'),
    });
    this.chargerAppel();
  }

  choisirJour(id: number): void {
    this.jour = this.jours.find(j => j.id === id);
    this.modifs = [];
    this.chargerAppel();
  }

  private chargerAppel(): void {
    if (!this.jour || !this.coach) { this.appel = []; return; }
    this.chargeAppel = true;
    this.groupeService.findByJour(this.jour.id, this.coach, 0, 200, 0).pipe(finalize(() => this.chargeAppel = false)).subscribe({
      next: r => this.appel = r.results ?? [],
      error: e => this.notify.error(e, 'Impossible de charger l’appel de cette journée.'),
    });
  }

  // ---- Appel ----
  marquer(e: EtudiantJourModel, emargement: 1 | 2, present: boolean): void {
    if (!this.peutAppel || this.savingAppel) return;
    if (emargement === 1) e.emargement1 = present; else e.emargement2 = present;
    const l = this.modifs.find(x => x.id === e.id);
    if (l) { l.emargement1 = e.emargement1; l.emargement2 = e.emargement2; }
    else this.modifs.push({ id: e.id, emargement1: e.emargement1, emargement2: e.emargement2 });
  }

  tousPresents(g?: GroupeJourModel): void {
    for (const e of g ? g.etudiants : this.membresAppel) {
      if (!e.emargement1) this.marquer(e, 1, true);
      if (!e.emargement2) this.marquer(e, 2, true);
    }
  }

  modifie(e: EtudiantJourModel): boolean { return this.modifs.some(l => l.id === e.id); }

  enregistrerAppel(): void {
    if (!this.peutEnregistrerAppel || !this.jour) return;
    const lignes = this.modifs.length ? this.modifs : this.membresAppel.map(e => ({ id: e.id, emargement1: e.emargement1, emargement2: e.emargement2 }));
    const jour = this.jour;
    this.savingAppel = true;
    this.absenceService.sendAbsences({ jour: jour.id, absences: lignes.map(l => ({ ...l })) }).pipe(finalize(() => this.savingAppel = false)).subscribe({
      next: () => {
        this.modifs = [];
        this.notify.success(`Appel de la journée ${this.numeroJour} enregistré.`);
        // Enregistrer l'appel pointe le coach : on relit la journée.
        this.jourService.findJour(jour.id).subscribe(r => { if (r.result) jour.pointage = r.result.pointage; });
      },
      error: e => void this.notify.echecEnregistrement(e, 'Échec de l’enregistrement. Vos modifications sont conservées : vous pouvez réessayer.').then(r => { if (r) this.enregistrerAppel(); }),
    });
  }

  pointer(): void {
    const j = this.jour;
    if (!j || this.pointageBusy || !this.peutPointer || this.pointe.ok) return;
    this.pointageBusy = true;
    this.jourService.setPointage(j.id, true).pipe(finalize(() => this.pointageBusy = false)).subscribe({
      next: r => { j.pointage = r.data; this.notify.success('Votre présence est pointée.'); },
      error: e => this.notify.error(e, 'Impossible de pointer votre présence.'),
    });
  }

  // ---- Notes ----
  valeurNote(g: GroupeModel): string {
    return g.id in this.saisies ? this.saisies[g.id] : (Number(g.note) > 0 ? String(g.note) : '');
  }

  saisirNote(g: GroupeModel, texte: string): void {
    const avant = Number(g.note) > 0 ? String(g.note) : '';
    if (texte.trim() === avant) delete this.saisies[g.id]; else this.saisies[g.id] = texte;
  }

  enErreur(g: GroupeModel): boolean { return g.id in this.saisies && !noteValide(lireNote(this.saisies[g.id])); }

  enregistrerNotes(): void {
    if (!this.peutNoter || this.savingNotes || !this.nbNotesModifiees || this.nbNotesErreur) return;
    const notes = Object.entries(this.saisies).map(([id, t]) => ({ id: Number(id), note: lireNote(t)! }));
    this.savingNotes = true;
    this.listes.setNotes({ notes }).pipe(finalize(() => this.savingNotes = false)).subscribe({
      next: () => {
        for (const n of notes) { const g = this.groupes.find(x => x.id === n.id); if (g) g.note = n.note; }
        this.saisies = {};
        this.notify.success('Notes de vos groupes enregistrées.');
      },
      error: e => void this.notify.echecEnregistrement(e, 'Impossible d’enregistrer les notes. Vos saisies sont conservées.').then(r => { if (r) this.enregistrerNotes(); }),
    });
  }

  ouvrirProjet(): void { if (this.projet) void this.projetNav.allerA(0, this.projet.id); }

  @HostListener('window:beforeunload', ['$event'])
  avantFermeture(e: BeforeUnloadEvent): void {
    if (this.modifs.length || this.nbNotesModifiees) e.preventDefault();
  }
}
