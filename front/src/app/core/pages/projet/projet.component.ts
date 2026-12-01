import { Component, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { Observable, Subscription, filter, forkJoin, map, of, catchError } from 'rxjs';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { NotifyService } from '../../services/notify.service';
import { ListeReuseService } from '../../services/liste-reuse.service';
import { ETAPES, Etape, EtapeCle } from '../../services/projet-nav.service';
import { ProjetExportService, TypeExport } from '../../services/projet-export.service';
import { ListeModel } from '../../models/liste.model';
import { GroupeModel } from '../../models/groupe.model';
import { JourModel } from '../../models/jour.model';
import { LogUser } from '../../models/user.model';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { FootComponent } from '../../components/foot/foot.component';

export type EtatEtape = { statut: 'fait' | 'surveiller' | 'afaire'; court: string; detail: string };
type Dialogue = 'renommer' | 'regenerer' | 'verrouiller' | 'supprimer' | null;

/** Date d'une journée (« 2026-11-20 », « 20-11-2026 » ou « 20/11/2026 »). */
export function dateJour(value: string): Date | null {
  const v = (value ?? '').trim();
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = v.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  return null;
}

/** État de chaque étape (spécifications §4.7, « Calcul de l'état des étapes »). */
export function etatsEtapes(groupes: GroupeModel[], jours: JourModel[], finalistes: number, aujourdhui = new Date()): Record<EtapeCle, EtatEtape> {
  const n = groupes.length;
  const avecCoach = groupes.filter(g => !!g.coach?.trim()).length;
  const complets = groupes.filter(g => !!g.coach?.trim() && !!g.salle?.trim()).length;
  const avecTheme = groupes.filter(g => !!g.theme?.trim()).length;
  const sansNote = groupes.filter(g => !(Number(g.note) > 0)).length;

  const fin = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate(), 23, 59, 59);
  const passees = jours.map((j, i) => ({ j, i })).filter(({ j }) => { const d = dateJour(j.date); return !d || d <= fin; });
  const incompletes = passees.filter(({ j }) => j.pointage && j.pointage.faits < j.pointage.attendus);
  const derniere = (incompletes[incompletes.length - 1] ?? passees[passees.length - 1]);
  const jLabel = derniere?.j.pointage ? `J${derniere.i + 1} : ${derniere.j.pointage.faits}/${derniere.j.pointage.attendus}` : `${jours.length} journée(s)`;

  return {
    groupes: { statut: n ? 'fait' : 'afaire', court: `${n} ${n > 1 ? 'groupes' : 'groupe'}`, detail: `${n} groupe(s) dans ce projet` },
    coachs: {
      statut: n && complets === n ? 'fait' : n && avecCoach < n && avecCoach > 0 ? 'surveiller' : 'afaire',
      court: `${complets}/${n}`, detail: `${complets} groupe(s) sur ${n} avec un coach et une salle`,
    },
    thematiques: { statut: n && avecTheme === n ? 'fait' : 'afaire', court: `${avecTheme} réparties`, detail: `${avecTheme} groupe(s) sur ${n} ont une thématique` },
    journees: {
      statut: incompletes.length ? 'surveiller' : passees.length ? 'fait' : 'afaire',
      court: jLabel,
      detail: incompletes.length ? `${incompletes.length} journée(s) avec des coachs non pointés` : `${jours.length} journée(s), pointage complet`,
    },
    notes: { statut: n && !sansNote ? 'fait' : 'afaire', court: sansNote && sansNote < n ? `${sansNote} sans note` : sansNote ? 'à faire' : 'complètes', detail: `${n - sansNote} groupe(s) noté(s) sur ${n}` },
    finalistes: { statut: finalistes ? 'fait' : 'afaire', court: `${finalistes} retenus`, detail: `${finalistes} groupe(s) retenu(s) pour la finale` },
  };
}

/**
 * Écran d'un projet (spécifications §4.7) : en-tête commun fixé en haut (fil d'Ariane, nom, état,
 * Exporter, ⋯, barre des six étapes) puis l'étape affichée (/app/projets/{id}/{étape}).
 */
@Component({
  selector: 'app-projet',
  imports: [RouterOutlet, RouterLink, FormsModule, DialogComponent, FootComponent],
  templateUrl: './projet.component.html',
  styleUrl: './projet.component.css',
})
export class ProjetComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private listes = inject(ListeServiceImpl);
  private groupesApi = inject(GroupeServiceImpl);
  private joursApi = inject(JourServiceImpl);
  private annees = inject(AnneeServiceImpl);
  private auth = inject(AuthServiceImpl);
  private notify = inject(NotifyService);
  private reuse = inject(ListeReuseService);
  private exports = inject(ProjetExportService);

  id = 0;
  user?: LogUser;
  projet?: ListeModel;
  anneeLibelle = '';
  etapeActive: EtapeCle = 'groupes';
  sousEcran = '';
  etats?: Record<EtapeCle, EtatEtape>;
  etapes: Etape[] = [];

  menu: 'exporter' | 'plus' | null = null;
  dialogue: Dialogue = null;
  nouveauNom = '';
  nomSaisi = '';
  erreurDialogue = '';
  enCours = false;
  private subs = new Subscription();

  ngOnInit(): void {
    this.user = this.auth.getUser();
    this.etapes = ETAPES.filter(e => !e.droits || e.droits.some(d => this.can(d)));
    this.subs.add(this.route.paramMap.subscribe(p => {
      const id = Number(p.get('id'));
      if (this.id && id !== this.id) { window.location.reload(); return; }   // autre projet : les étapes relisent tout
      this.id = id;
      this.charger();
    }));
    this.lireEtape();
    this.subs.add(this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
      this.lireEtape();
      this.menu = null;
      this.chargerEtats();   // les données ont pu changer dans l'étape
    }));
  }

  ngOnDestroy(): void { this.subs.unsubscribe(); }

  can(p: string): boolean { return this.auth.can(p, this.user); }
  /** Menu « ⋯ » : au moins une action permise. */
  get aDesActions(): boolean {
    return ['LISTES_REGENERER', 'LISTES_GENERER', 'COACHS_AFFECTER', 'LISTES_VERROUILLER', 'LISTES_ARCHIVER', 'LISTES_SUPPRIMER'].some(p => this.can(p));
  }
  get isAdmin(): boolean { return this.user?.role === 'ROLE_ADMIN'; }
  get modifiable(): boolean { return !!this.projet && !this.projet.isComplet && !this.projet.isArchived; }
  get etapeLabel(): string { return ETAPES.find(e => e.cle === this.etapeActive)?.label ?? ''; }

  private lireEtape(): void {
    let r = this.route.firstChild;
    while (r?.firstChild) r = r.firstChild;
    this.etapeActive = (r?.snapshot.data['etape'] as EtapeCle) ?? 'groupes';
    this.sousEcran = (r?.snapshot.data['sous'] as string) ?? '';
  }

  private charger(): void {
    this.listes.findById(this.id).subscribe({
      next: r => {
        this.projet = r.results;
        this.annees.findAll().subscribe(a => this.anneeLibelle = a.results?.find(x => x.id === this.projet?.annee)?.libelle ?? '');
      },
      error: e => this.notify.error(e, 'Impossible de charger ce projet.'),
    });
    this.chargerEtats();
  }

  /** Tous les groupes (sans membres), les journées et les finalistes, pour l'état des étapes. */
  private chargerEtats(): void {
    if (!this.id) return;
    // Réponse légère (sans membres) : coach, salle, thématique et note suffisent pour l'état des étapes.
    const tousLesGroupes: Observable<GroupeModel[]> = this.groupesApi.findParCoach(this.id).pipe(
      map(r => r.results ?? []),
      catchError(() => of([] as GroupeModel[])),
    );
    forkJoin({
      groupes: tousLesGroupes,
      jours: this.joursApi.findAllListe(this.id).pipe(map(r => r.results ?? []), catchError(() => of([] as JourModel[]))),
      finalistes: this.can('FINALISTES')
        ? this.groupesApi.findClassement(this.id, 'final', 1).pipe(map(r => (r.results ?? []).length), catchError(() => of(0)))
        : of(0),
    }).subscribe(({ groupes, jours, finalistes }) => this.etats = etatsEtapes(groupes, jours, finalistes));
  }

  /** L'état chiffré n'est écrit que pour l'étape affichée et l'étape à surveiller ; les autres au survol. */
  etatVisible(e: Etape): boolean {
    return !!this.etats && (e.cle === this.etapeActive || this.etats[e.cle].statut === 'surveiller');
  }

  // ---- En-tête ----
  async copierLien(): Promise<void> {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      this.notify.success(`Lien copié : …${window.location.pathname.replace(/^\/app/, '')}`);
    } catch {
      void this.notify.info('Copiez ce lien', url);
    }
  }

  basculerMenu(m: 'exporter' | 'plus', event: Event): void {
    event.stopPropagation();
    this.menu = this.menu === m ? null : m;
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  fermerMenus(): void { this.menu = null; }

  exporter(type: TypeExport): void {
    this.menu = null;
    this.exports.exporter(type, this.id, this.projet?.libelle ?? 'Projet');
  }

  reutiliser(): void {
    this.menu = null;
    this.reuse.prepare(this.id).subscribe({
      next: problems => {
        if (problems.length) {
          void this.notify.warning('Membres incomplets', `${problems.length} membre(s) ont un champ vide : `
            + problems.slice(0, 5).join(' ; ') + (problems.length > 5 ? ' …' : '.') + ' Retirez-les ou corrigez leur classe.');
        }
        void this.router.navigate(['/app/projets/nouveau']);
      },
      error: e => this.notify.error(e, 'Impossible de charger ce projet.'),
    });
  }

  ouvrir(d: Exclude<Dialogue, null>): void {
    this.menu = null;
    this.erreurDialogue = '';
    this.nomSaisi = '';
    this.nouveauNom = this.projet?.libelle ?? '';
    this.dialogue = d;
  }

  fermer(): void { this.dialogue = null; this.enCours = false; }

  renommer(): void {
    const nom = this.nouveauNom.trim();
    if (!nom || nom === this.projet?.libelle) { this.fermer(); return; }
    this.enCours = true;
    this.listes.modifListe(this.id, 'modif', nom).subscribe({
      next: r => {
        this.enCours = false;
        if (r?.data && r.data !== 0) { this.erreurDialogue = 'Un projet porte déjà ce nom. Choisissez-en un autre.'; return; }
        if (this.projet) this.projet = { ...this.projet, libelle: nom };
        this.fermer();
        this.notify.success('Projet renommé.');
      },
      error: e => { this.enCours = false; this.erreurDialogue = NotifyService.message(e, 'Impossible de renommer le projet.'); },
    });
  }

  regenerer(): void {
    this.enCours = true;
    this.listes.reDoListe(this.id).subscribe({
      next: () => { this.fermer(); window.location.assign(`/app/projets/${this.id}/groupes`); },
      error: e => { this.enCours = false; this.erreurDialogue = NotifyService.message(e, 'La régénération a échoué.'); },
    });
  }

  verrouiller(verrouiller: boolean): void {
    this.menu = null;
    this.enCours = true;
    this.listes.modifListe(this.id, verrouiller ? 'verr' : 'deverr').subscribe({
      next: () => { this.fermer(); window.location.reload(); },
      error: e => { this.enCours = false; void this.notify.error(e); },
    });
  }

  async archiver(): Promise<void> {
    this.menu = null;
    const archiver = !this.projet?.isArchived;
    this.listes.modifListe(this.id, 'archive').subscribe({
      next: async () => {
        if (this.projet) this.projet = { ...this.projet, isArchived: archiver };
        const annule = await this.notify.successUndo(archiver ? 'Projet archivé.' : 'Projet restauré.');
        if (annule) this.listes.modifListe(this.id, 'archive').subscribe(() => { if (this.projet) this.projet = { ...this.projet, isArchived: !archiver }; });
      },
      error: e => this.notify.error(e),
    });
  }

  get nomConfirme(): boolean { return !!this.projet && this.nomSaisi === this.projet.libelle; }

  supprimer(): void {
    if (!this.nomConfirme) return;
    this.enCours = true;
    this.listes.deleteListe(this.id).subscribe({
      next: () => { this.fermer(); this.notify.success('Projet supprimé.'); void this.router.navigate(['/app/projets']); },
      error: e => { this.enCours = false; this.erreurDialogue = NotifyService.message(e, 'La suppression a échoué.'); },
    });
  }
}
