import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NotifyService } from '../../services/notify.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { AbsenceImplService } from '../../services/impl/absence.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { GroupeJourModel } from '../../models/groupe.model';
import { ListeModel } from '../../models/liste.model';
import { LogUser } from '../../models/user.model';
import { JourModel } from '../../models/jour.model';
import { CoachModel } from '../../models/coach.model';
import { EtudiantJourModel } from '../../models/etudiant.model';
import { quand } from '../../models/jour-pointage';

type Ligne = { id: number; emargement1: boolean; emargement2: boolean };
export type FiltrePointage = 'tous' | 'non' | 'oui';

const normaliser = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Émargement d'une journée (spécifications §4.11) : …/journees/{journee}?coach=…
 * À gauche, le pointage des coachs ; à droite, l'appel des groupes du coach choisi (deux émargements par journée).
 */
@Component({
  selector: 'app-attendance',
  imports: [FormsModule],
  templateUrl: './attendance.component.html',
  styleUrl: './attendance.component.css',
})
export class AttendanceComponent implements OnInit {
  /** « Salle 102 » : on n'ajoute « Salle » que si le nom ne le contient pas déjà. */
  nomSalle(libelle?: string | null): string {
    if (!libelle) return 'sans salle';
    return /^salle\b/i.test(libelle.trim()) ? libelle : `Salle ${libelle}`;
  }

  private notify = inject(NotifyService);
  private route = inject(ActivatedRoute, { optional: true });
  private router = inject(Router);
  private auth = inject(AuthServiceImpl);
  private listeService = inject(ListeServiceImpl);
  private groupeService = inject(GroupeServiceImpl);
  private coachService = inject(CoachServiceImpl);
  private absenceService = inject(AbsenceImplService);
  private jourService = inject(JourServiceImpl);

  readonly quand = quand;
  user?: LogUser;
  liste = 0;
  jour = 0;
  projet?: ListeModel;
  journee?: JourModel;
  coachs: CoachModel[] = [];
  coach = 0;
  groupes: GroupeJourModel[] = [];
  chargement = false;
  /** Modifications non enregistrées, par membre. */
  attendanceForm: Ligne[] = [];
  saving = false;
  recherche = '';
  filtrePointage: FiltrePointage = 'tous';
  pointageBusy = false;
  msg = '';

  get estCoach(): boolean { return this.user?.role === 'ROLE_COACH'; }
  get modifiable(): boolean { return !!this.projet && !this.projet.isComplet && !this.projet.isArchived; }
  get canPoint(): boolean { return this.modifiable && this.auth.can('ABSENCES', this.user); }
  get coachChoisi(): CoachModel | undefined { return this.coachs.find(c => c.id === this.coach); }

  ngOnInit(): void {
    this.user = this.auth.getUser();
    if (!this.auth.can('ABSENCES', this.user)) { void this.router.navigate(['/app/not-found']); return; }
    this.liste = parseInt(localStorage.getItem('newListe') || '0', 10);
    this.jour = Number(this.route?.snapshot?.paramMap.get('jour')) || parseInt(localStorage.getItem('jrListe') || '0', 10);
    if (!this.liste || !this.jour) { this.msg = 'Choisissez une journée à l’étape Journées pour faire l’appel.'; return; }
    localStorage.setItem('jrListe', String(this.jour));
    this.listeService.findById(this.liste).subscribe(r => this.projet = r.results);
    this.jourService.findJour(this.jour).subscribe(r => this.journee = r.result);
    const demande = Number(this.route?.snapshot?.queryParamMap.get('coach')) || 0;
    this.coachService.findCoachsListe(this.liste).subscribe({
      next: r => {
        const avecGroupes = (r.results ?? []).filter(c => (c.nbGroupes ?? 0) > 0);
        this.coachs = this.estCoach ? avecGroupes.filter(c => c.id === this.user?.id) : avecGroupes;
        this.coach = this.estCoach ? (this.user?.id ?? 0) : (this.coachs.some(c => c.id === demande) ? demande : (this.coachs[0]?.id ?? 0));
        this.chargerGroupes();
      },
      error: e => this.notify.error(e, 'Impossible de charger les coachs.'),
    });
  }

  // ---- Pointage des coachs (colonne de gauche) ----
  estPointe(c: CoachModel): boolean { return !!this.journee?.pointage?.pointes.some(p => p.id === c.id); }
  get coachsFiltres(): CoachModel[] {
    return this.coachs.filter(c => this.filtrePointage === 'tous' || (this.filtrePointage === 'oui') === this.estPointe(c));
  }
  get nbPointes(): number { return this.coachs.filter(c => this.estPointe(c)).length; }

  async choisirCoach(id: number): Promise<void> {
    if (id === this.coach) return;
    if (this.attendanceForm.length && !(await this.notify.confirm('Changer de coach ?',
      `${this.attendanceForm.length} présence(s) modifiée(s) ne sont pas enregistrées et seront perdues.`, 'Changer de coach', true))) return;
    this.coach = id;
    this.attendanceForm = [];
    void this.router.navigate([], { relativeTo: this.route ?? undefined, queryParams: { coach: id }, replaceUrl: true });
    this.chargerGroupes();
  }

  chargerGroupes(): void {
    if (!this.coach) { this.groupes = []; return; }
    this.chargement = true;
    this.groupeService.findByJour(this.jour, this.coach, 0, 200, 0).subscribe({
      next: r => { this.groupes = r.results ?? []; this.chargement = false; },
      error: e => { this.chargement = false; this.msg = e.error?.error || 'Impossible de charger les présences de cette journée.'; },
    });
  }

  // ---- Appel (colonne de droite) ----
  membresVisibles(g: GroupeJourModel): EtudiantJourModel[] {
    const t = normaliser(this.recherche);
    return t ? g.etudiants.filter(e => normaliser(`${e.nom} ${e.prenom} ${e.prenom} ${e.nom} ${e.matricule}`).includes(t)) : g.etudiants;
  }
  get groupesVisibles(): GroupeJourModel[] { return this.groupes.filter(g => this.membresVisibles(g).length); }
  get nbAbsents(): number { return this.groupes.flatMap(g => g.etudiants).filter(e => !e.emargement1 || !e.emargement2).length; }
  get nbMembres(): number { return this.groupes.reduce((t, g) => t + g.etudiants.length, 0); }
  modifie(e: EtudiantJourModel): boolean { return this.attendanceForm.some(l => l.id === e.id); }

  marquer(e: EtudiantJourModel, emargement: 1 | 2, present: boolean): void {
    if (this.saving || !this.modifiable) return;
    if (emargement === 1) e.emargement1 = present; else e.emargement2 = present;
    const ligne = this.attendanceForm.find(l => l.id === e.id);
    if (ligne) { ligne.emargement1 = e.emargement1; ligne.emargement2 = e.emargement2; }
    else this.attendanceForm.push({ id: e.id, emargement1: e.emargement1, emargement2: e.emargement2 });
  }

  /** « Tous présents » : les membres affichés (recherche comprise), aux deux émargements. */
  tousPresents(): void {
    for (const g of this.groupesVisibles) for (const e of this.membresVisibles(g)) {
      if (!e.emargement1) this.marquer(e, 1, true);
      if (!e.emargement2) this.marquer(e, 2, true);
    }
  }

  /** Le coach affiché est-il déjà pointé pour cette journée ? */
  get coachPointe(): boolean { const c = this.coachChoisi; return !!c && this.estPointe(c); }

  /**
   * Enregistrer : les modifications, ou — sans modification — l'appel tel qu'affiché (ex. tous présents),
   * pour que le coach soit marqué « pointé » (le serveur pointe le coach dont l'appel est enregistré).
   */
  get peutEnregistrer(): boolean {
    return this.modifiable && !this.saving && (this.attendanceForm.length > 0 || (this.groupes.length > 0 && !this.coachPointe));
  }

  setAbsences(): void {
    if (!this.peutEnregistrer) return;
    const lignes = this.attendanceForm.length ? this.attendanceForm
      : this.groupes.flatMap(g => g.etudiants).map(e => ({ id: e.id, emargement1: e.emargement1, emargement2: e.emargement2 }));
    this.saving = true;
    this.absenceService.sendAbsences({ jour: this.jour, absences: lignes.map(r => ({ ...r })) }).subscribe({
      next: () => {
        this.saving = false;
        const modifs = this.attendanceForm.length;
        this.attendanceForm = [];
        this.notify.success(modifs ? `Absences enregistrées (${modifs} membre(s) mis à jour).` : 'Appel enregistré.');
        // Le coach de ces groupes est maintenant pointé : on relit le pointage de la journée.
        this.jourService.findJour(this.jour).subscribe(r => this.journee = r.result);
      },
      error: e => { this.saving = false; void this.notify.echecEnregistrement(e, 'Échec de l’enregistrement. Vos modifications sont conservées : vous pouvez réessayer.').then(r => { if (r) this.setAbsences(); }); },
    });
  }

  togglePointage(): void {
    const j = this.journee;
    if (!j || this.pointageBusy || !this.canPoint) return;
    const pointee = !j.pointage?.moi.pointee;
    this.pointageBusy = true;
    this.jourService.setPointage(j.id, pointee).subscribe({
      next: r => { j.pointage = r.data; this.pointageBusy = false; this.notify.success(pointee ? 'Votre pointage est enregistré.' : 'Votre pointage est annulé.'); },
      error: e => { this.pointageBusy = false; this.notify.error(e, 'Impossible de modifier le pointage.'); },
    });
  }

  dateFr(d?: string | null): string {
    const m = (d ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : (d ?? '');
  }
}
