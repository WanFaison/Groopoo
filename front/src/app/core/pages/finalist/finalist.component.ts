import { Component, HostListener, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { NotifyService } from '../../services/notify.service';
import { ProjetNavService } from '../../services/projet-nav.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { JuryServiceImpl } from '../../services/impl/jury.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { GroupeFinalModel } from '../../models/groupe.model';
import { JuryFinalModel } from '../../models/jury.model';
import { CoachModel } from '../../models/coach.model';
import { ListeModel } from '../../models/liste.model';
import { LogUser } from '../../models/user.model';
import { RestResponse } from '../../models/rest.response';
import { DialogComponent } from '../../ui/dialog/dialog.component';

export type VueFinalistes = 'top' | 'coach' | 'retenus';

/**
 * Étape 6 — Finalistes & jury (spécifications §4.13).
 * Accessible même si des notes manquent : le classement est alors provisoire.
 */
export type RubriquePar = 'coach' | 'theme' | 'jury';

@Component({
  selector: 'app-finalist',
  imports: [FormsModule, DialogComponent],
  templateUrl: './finalist.component.html',
  styleUrl: './finalist.component.css',
})
export class FinalistComponent implements OnInit {
  private notify = inject(NotifyService);
  private projetNav = inject(ProjetNavService);
  private auth = inject(AuthServiceImpl);
  private groupeService = inject(GroupeServiceImpl);
  private juryService = inject(JuryServiceImpl);
  private coachService = inject(CoachServiceImpl);
  private listeService = inject(ListeServiceImpl);

  user?: LogUser;
  liste = 0;
  projet?: ListeModel;

  // ---- Classement ----
  vue: VueFinalistes = 'top';
  /** Saisie « Afficher les [n] meilleurs groupes par coach » ; nAffiche : valeur appliquée. */
  n = 3;
  nAffiche = 3;
  /** « Meilleurs par » : coach, thématique ou jury (classement du serveur par rubrique). */
  par: RubriquePar = 'coach';
  parAffiche: RubriquePar = 'coach';
  readonly rubriques: { cle: RubriquePar; libelle: string }[] = [
    { cle: 'coach', libelle: 'coach' }, { cle: 'theme', libelle: 'thématique' }, { cle: 'jury', libelle: 'jury' },
  ];
  get libellePar(): string { return this.rubriques.find(r => r.cle === this.parAffiche)?.libelle ?? 'coach'; }
  groupes: GroupeFinalModel[] = [];
  chargement = false;
  erreur = '';
  nbSansNote = 0;
  private requete = 0;

  // ---- Sélection des finalistes ----
  finalIds = new Set<number>();
  savedFinalIds = new Set<number>();
  saving = false;

  // ---- Jury final ----
  jury?: JuryFinalModel;
  fenetreJury = false;
  coachsDispo: CoachModel[] = [];
  coachAjout = 0;
  juryBusy = false;
  exportEnCours = false;

  // ---- Quitter avec des modifications ----
  quitter = false;
  private resoudreQuitter?: (ok: boolean) => void;

  get modifiable(): boolean { return !!this.projet && !this.projet.isArchived && !this.projet.isComplet; }
  get peutChoisir(): boolean { return this.modifiable && this.auth.can('FINALISTES', this.user); }
  get peutComposerJury(): boolean { return this.modifiable && this.auth.can('JURYS', this.user); }
  get nbModifs(): number {
    return [...this.finalIds].filter(id => !this.savedFinalIds.has(id)).length
      + [...this.savedFinalIds].filter(id => !this.finalIds.has(id)).length;
  }
  get tousCoches(): boolean { return this.groupes.length > 0 && this.groupes.every(g => this.finalIds.has(g.id)); }
  get description(): string {
    switch (this.vue) {
      case 'coach': return `Les ${this.nAffiche} meilleurs groupes de chaque ${this.libellePar}.`;
      case 'retenus': return 'Groupes retenus comme finalistes.';
      default: return 'Les 100 meilleurs groupes du projet, classés par note.';
    }
  }

  ngOnInit(): void {
    this.user = this.auth.getUser();
    this.liste = parseInt(localStorage.getItem('newListe') || '0', 10);
    if (!this.liste) { this.erreur = 'Choisissez un projet pour consulter les finalistes.'; return; }
    this.listeService.findById(this.liste).subscribe({ next: r => this.projet = r.results, error: () => { /* en-tête du projet déjà affiché */ } });
    this.groupeService.findParCoach(this.liste).subscribe({
      next: r => this.nbSansNote = (r.results ?? []).filter(g => !(Number(g.note) > 0)).length,
      error: () => { /* encadré provisoire masqué */ },
    });
    this.chargerJury();
    this.chargerRetenus();
    this.afficher('top');
  }

  // ---- Classement ----
  afficher(vue: VueFinalistes = this.vue): void {
    if (!this.liste) return;
    if (vue === 'coach') {
      const n = Math.round(Number(this.n));
      if (!Number.isFinite(n) || n < 1 || n > 200) { this.erreur = 'Indiquez un nombre de groupes entre 1 et 200.'; return; }
      this.nAffiche = n;
      this.parAffiche = this.par;
    }
    this.vue = vue;
    const id = ++this.requete;
    this.chargement = true;
    this.erreur = '';
    this.requeteClassement().subscribe({
      next: r => { if (id !== this.requete) return; this.groupes = r.results ?? []; this.chargement = false; },
      error: e => { if (id !== this.requete) return; this.groupes = []; this.chargement = false; this.erreur = NotifyService.message(e, 'Impossible de charger le classement.'); },
    });
  }

  private requeteClassement(): Observable<RestResponse<GroupeFinalModel[]>> {
    return this.vue === 'coach' ? this.groupeService.findClassement(this.liste, this.parAffiche, this.nAffiche)
      : this.vue === 'retenus' ? this.groupeService.findClassement(this.liste, 'final', 0)
      : this.groupeService.findClassement(this.liste, 'global', 100);
  }

  private chargerRetenus(): void {
    this.groupeService.findClassement(this.liste, 'final', 0).subscribe({
      next: r => { this.savedFinalIds = new Set((r.results ?? []).map(g => g.id)); this.finalIds = new Set(this.savedFinalIds); },
      error: () => { /* sélection vide */ },
    });
  }

  note(g: GroupeFinalModel): string {
    return Number(g.note) > 0 ? String(g.note) : '—';
  }

  // ---- Sélection ----
  basculer(id: number, coche: boolean): void {
    const s = new Set(this.finalIds);
    coche ? s.add(id) : s.delete(id);
    this.finalIds = s;
  }

  cocherAffiches(): void {
    const s = new Set(this.finalIds);
    for (const g of this.groupes) s.add(g.id);
    this.finalIds = s;
  }

  annuler(): void { this.finalIds = new Set(this.savedFinalIds); }

  enregistrer(): Promise<boolean> {
    if (this.saving || !this.peutChoisir) return Promise.resolve(false);
    this.saving = true;
    return new Promise(resolve => {
      this.groupeService.setFinalistes(this.liste, [...this.finalIds]).subscribe({
        next: r => {
          this.saving = false;
          this.savedFinalIds = new Set(this.finalIds);
          this.notify.success(r.message || 'Finalistes enregistrés.');
          if (this.vue === 'retenus') this.afficher('retenus');
          resolve(true);
        },
        error: e => { this.saving = false; this.notify.error(e, 'Impossible d’enregistrer les finalistes.'); resolve(false); },
      });
    });
  }

  // ---- Jury final ----
  private chargerJury(): void {
    this.juryService.finalJury(this.liste).subscribe({
      next: r => this.jury = r.results?.[0],
      error: () => { /* carte sans composition */ },
    });
  }

  ouvrirJury(): void {
    this.fenetreJury = true;
    this.coachAjout = 0;
    if (this.peutComposerJury) {
      this.coachService.findAllNotInListe(this.liste, 1).subscribe({
        next: r => this.coachsDispo = r.results ?? [],
        error: () => this.coachsDispo = [],
      });
    }
  }

  ajouterAuJury(): void {
    if (!this.jury || !this.coachAjout || this.juryBusy) return;
    this.juryBusy = true;
    this.coachService.transferCoach(this.coachAjout, this.jury.id).subscribe({
      next: () => { this.juryBusy = false; this.notify.success('Coach ajouté au jury final.'); this.chargerJury(); this.ouvrirJury(); },
      error: e => { this.juryBusy = false; this.notify.error(e, 'Impossible d’ajouter ce coach au jury.'); },
    });
  }

  retirerDuJury(coach: CoachModel): void {
    if (!this.jury || this.juryBusy) return;
    this.juryBusy = true;
    this.juryService.removeCoach(coach.id, this.jury.id).subscribe({
      next: () => { this.juryBusy = false; this.notify.success(`${coach.nom} ${coach.prenom} retiré du jury final.`); this.chargerJury(); this.ouvrirJury(); },
      error: e => { this.juryBusy = false; this.notify.error(e, 'Impossible de retirer ce coach du jury.'); },
    });
  }

  // ---- Exports ----
  exporterJury(): void {
    if (this.exportEnCours) return;
    if (!this.jury?.coachs?.length) { this.notify.info('Le jury final ne compte encore aucun coach.'); return; }
    this.telecharger(this.juryService.getFinalJurySheet(this.liste, 'final'), 'Jury final');
  }

  exporterFinalistes(): void {
    if (this.exportEnCours) return;
    const [mode, n] = this.vue === 'coach' ? [this.parAffiche, this.nAffiche] : this.vue === 'retenus' ? ['final', 0] : ['global', 100];
    this.telecharger(this.groupeService.getFinalisteSheet(this.liste, mode, n), 'Finalistes');
  }

  private telecharger(req: Observable<Blob>, libelle: string): void {
    this.exportEnCours = true;
    req.subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${this.projet?.libelle ?? 'Groopoo'} - ${libelle}.xlsx`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
        this.exportEnCours = false;
      },
      error: async e => {
        this.exportEnCours = false;
        let corps = e?.error;
        if (corps instanceof Blob) { try { corps = JSON.parse(await corps.text()); } catch { corps = null; } }
        this.notify.error({ error: corps }, 'Export impossible. Réessayez dans quelques instants.');
      },
    });
  }

  allerNotes(): void { void this.projetNav.allerA(2); }

  // ---- Quitter ----
  peutQuitter(): Promise<boolean> | boolean {
    if (!this.nbModifs) return true;
    this.quitter = true;
    return new Promise(resolve => this.resoudreQuitter = resolve);
  }

  repondreQuitter(choix: 'rester' | 'quitter' | 'enregistrer'): void {
    if (choix === 'enregistrer') {
      void this.enregistrer().then(ok => { this.quitter = false; this.resoudreQuitter?.(ok); });
      return;
    }
    this.quitter = false;
    this.resoudreQuitter?.(choix === 'quitter');
  }

  @HostListener('window:beforeunload', ['$event'])
  avantFermeture(e: BeforeUnloadEvent): void {
    if (this.nbModifs) e.preventDefault();
  }
}
