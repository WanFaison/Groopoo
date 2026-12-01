import { Component, HostListener, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, debounceTime, forkJoin, map, switchMap } from 'rxjs';
import { NotifyService } from '../../services/notify.service';
import { ThemeServiceImpl } from '../../services/impl/theme.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { EtudiantServiceImpl } from '../../services/impl/etudiant.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ClasseServiceImpl } from '../../services/impl/classe.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { JourModel } from '../../models/jour.model';
import { ProjetExportService, TypeExport } from '../../services/projet-export.service';
import { ThemeModel } from '../../models/theme.model';
import { RestResponse } from '../../models/rest.response';
import { GroupeModel } from '../../models/groupe.model';
import { ListeModel } from '../../models/liste.model';
import { EtudiantModel } from '../../models/etudiant.model';
import { LogUser } from '../../models/user.model';
import { ClasseModel } from '../../models/classe.model';
import { CoachModel } from '../../models/coach.model';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { CoachSalleActionsComponent } from '../form-coach/coach-salle-actions/coach-salle-actions.component';

/** Un coach et ses groupes (niveau 1 de la page). */
export type BlocCoach = { cle: string; nom: string; coachId: number | null; salle: string; groupes: GroupeModel[] };
export type FiltresGroupes = { texte: string; niveau: string; salle: string; theme: string };

const normaliser = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function initiales(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  return ((mots[0]?.[0] ?? '?') + (mots[1]?.[0] ?? '')).toUpperCase();
}

/** Niveaux des membres d'un groupe (ex. « Licence 2 ») : fournis par la réponse légère, sinon lus dans les membres. */
export function niveauxDuGroupe(g: GroupeModel): string[] {
  if (g.niveaux) return g.niveaux;
  return [...new Set((g.etudiants ?? []).map(e => String((e as EtudiantModel & { niveau?: string }).niveau ?? '').trim()).filter(Boolean))];
}

/** Groupes filtrés (recherche sur coach, salle, groupe ou membre ; niveau ; salle ; thématique) puis rangés par coach. */
export function rangerParCoach(groupes: GroupeModel[], f: FiltresGroupes, coachs: CoachModel[] = []): BlocCoach[] {
  const t = normaliser(f.texte);
  const ids = new Map(coachs.map(c => [normaliser(`${c.nom} ${c.prenom}`), c.id]));
  const blocs = new Map<string, BlocCoach>();
  for (const g of groupes) {
    if (f.niveau && !niveauxDuGroupe(g).includes(f.niveau)) continue;
    if (f.salle && (g.salle ?? '') !== f.salle) continue;
    if (f.theme && (f.theme === '__aucune' ? !!g.theme : (g.theme ?? '') !== f.theme)) continue;
    if (t) {
      const champs = [g.coach, g.salle, g.libelle, g.theme, ...(g.etudiants ?? []).flatMap(e => [`${e.nom} ${e.prenom}`, `${e.prenom} ${e.nom}`, e.matricule])];
      if (!champs.some(c => normaliser(c).includes(t))) continue;
    }
    const nom = g.coach?.trim() || '';
    const cle = nom ? normaliser(nom) : '__sans';
    const bloc = blocs.get(cle) ?? { cle, nom: nom || 'Sans coach', coachId: nom ? (g.coachId ?? ids.get(cle) ?? null) : null, salle: g.salle ?? '', groupes: [] };
    bloc.groupes.push(g);
    blocs.set(cle, bloc);
  }
  return [...blocs.values()].sort((a, b) => a.cle === '__sans' ? 1 : b.cle === '__sans' ? -1 : a.nom.localeCompare(b.nom, 'fr'));
}

type Fenetre = 'membre' | 'theme' | 'coach' | 'deplacer' | 'transfert' | 'retirer' | 'emargement' | null;

/**
 * Étape 1 — Groupes, rangés par coach (spécifications §4.8).
 * Trois niveaux dépliables : coach → ses groupes → membres et actions du groupe.
 */
@Component({
  selector: 'app-groups',
  imports: [CommonModule, FormsModule, ReactiveFormsModule, DialogComponent, CoachSalleActionsComponent],
  templateUrl: './groups.component.html',
  styleUrl: './groups.component.css',
})
export class GroupsComponent implements OnInit {
  private notify = inject(NotifyService);
  private themeService = inject(ThemeServiceImpl);
  private groupeService = inject(GroupeServiceImpl);
  private listeService = inject(ListeServiceImpl);
  private etudiantService = inject(EtudiantServiceImpl);
  private authService = inject(AuthServiceImpl);
  private classeService = inject(ClasseServiceImpl);
  private coachService = inject(CoachServiceImpl);
  private exports = inject(ProjetExportService);
  private route = inject(ActivatedRoute, { optional: true });
  private router = inject(Router);
  private jourService = inject(JourServiceImpl);
  private fb = inject(FormBuilder);

  user?: LogUser;
  liste = 0;
  listeResponse?: RestResponse<ListeModel>;
  /** Tous les groupes du projet, sans leurs membres (réponse légère). */
  groupes: GroupeModel[] = [];
  coachs: CoachModel[] = [];
  chargement = true;
  /** Recherche (faite par le serveur, membres compris) : identifiants des groupes trouvés, ou null sans recherche. */
  trouves: Set<number> | null = null;
  recherche = false;
  /** Membres chargés à l'ouverture d'un coach ou d'un groupe. */
  membres = new Map<number, EtudiantModel[]>();
  chargementMembres = new Set<number>();
  private coachsCharges = new Set<number>();

  // ---- Barre d'outils ----
  filtres: FiltresGroupes = { texte: '', niveau: '', salle: '', theme: '' };
  vue: 'compacte' | 'detaillee' = 'compacte';
  parPage: 8 | 16 | 0 = 8;
  page = 0;
  ouvertsCoach = new Set<string>();
  ouvertsGroupe = new Set<number>();
  menu: string | null = null;
  /** Mobile : filtres, affichage, export et ajout repliés derrière un bouton (maquette). */
  filtresMobiles = false;
  private recherche$ = new Subject<void>();

  // ---- Fenêtres ----
  fenetre: Fenetre = null;
  groupe?: GroupeModel;
  membre?: EtudiantModel;
  enCours = false;
  erreur = '';
  // Ajouter un membre
  etdForm: FormGroup = this.fb.group({
    matricule: ['', Validators.required],
    nom: ['', Validators.required],
    prenom: ['', Validators.required],
    classe: [0, Validators.min(1)],
    sexe: [true],
    groupe: [0, Validators.min(1)],
  });
  classes: ClasseModel[] = [];
  // Thématique
  themeOptions: ThemeModel[] = [];
  themeChoice: number | null = null;
  themeLoading = false;
  // Changer de coach / Déplacer le groupe
  coachsDispo: CoachModel[] = [];
  deplacerPar: 'coach' | 'salle' = 'coach';
  newCoach = 0;
  newCoachRoom = 0;
  newSalle = 0;
  // Déplacer un membre
  transferTargets: { id: number; libelle: string; coach: string | null }[] = [];
  transferDest = 0;

  readonly initiales = initiales;
  can(p: string): boolean { return this.authService.can(p, this.user); }
  /** Projet chargé, ni archivé ni verrouillé. Chaque action vérifie en plus sa permission. */
  get canEditGroup(): boolean { return !!this.listeResponse && !this.listeResponse.results.isArchived && !this.listeResponse.results.isComplet; }
  get voitNotes(): boolean { return this.user?.role !== 'ROLE_VISITEUR'; }
  /** Coachs réels (le bloc « Sans coach » n'en est pas un). */
  get nbCoachs(): number { return this.blocs.filter(b => b.cle !== '__sans').length; }
  get peutAffecter(): boolean { return this.canEditGroup && (this.can('COACHS_AFFECTER') || this.can('COACHS_CHANGER')); }
  /** Étape 2 du projet : choix des coachs et des salles, puis répartition. */
  affecterCoachs(): void { void this.router.navigate(['/app/projets', this.liste, 'coachs']); }
  get peutGererCoach(): boolean { return this.canEditGroup && this.can('COACHS_CHANGER'); }

  ngOnInit(): void {
    this.user = this.authService.getUser();
    this.liste = parseInt(localStorage.getItem('newListe') || '0', 10);
    this.recherche$.pipe(debounceTime(300), switchMap(() => {
      const texte = this.filtres.texte.trim();
      this.recherche = !!texte;
      return texte ? this.groupeService.findParCoach(this.liste, texte).pipe(map(r => new Set((r.results ?? []).map(g => g.id)))) : [null];
    })).subscribe({
      next: ids => { this.trouves = ids; this.recherche = false; this.page = 0; this.appliquerVue(); },
      error: e => { this.recherche = false; this.notify.error(e, 'La recherche a échoué.'); },
    });
    if (this.liste > 0) {
      this.listeService.findById(this.liste).subscribe(data => this.listeResponse = data);
      this.charger(true);
    }
  }

  /**
   * Tous les groupes du projet SANS leurs membres (une requête légère) et les coachs.
   * Après une modification, les membres déjà affichés sont relus.
   */
  charger(premier = false): void {
    forkJoin({
      groupes: this.groupeService.findParCoach(this.liste).pipe(map(r => r.results ?? [])),
      coachs: this.coachService.findCoachsListe(this.liste).pipe(map(r => r.results ?? [])),
    }).subscribe({
      next: ({ groupes, coachs }) => {
        this.groupes = groupes;
        this.coachs = coachs;
        this.chargement = false;
        if (premier) this.ouvrirDepuisLien();
        else this.relireMembres();
      },
      error: e => { this.chargement = false; this.notify.error(e, 'Impossible de charger les groupes.'); },
    });
  }

  /** Membres d'un coach : tous ses groupes en une requête (ou le groupe seul s'il n'a pas de coach). */
  private chargerMembres(b: BlocCoach, g?: GroupeModel): void {
    if (b.coachId) {
      if (this.coachsCharges.has(b.coachId)) return;
      this.coachsCharges.add(b.coachId);
      b.groupes.forEach(x => this.chargementMembres.add(x.id));
      this.groupeService.findAll(this.liste, 0, 200, { coach: b.coachId }).subscribe({
        next: r => { for (const x of r.results ?? []) this.membres.set(x.id, x.etudiants ?? []); b.groupes.forEach(x => this.chargementMembres.delete(x.id)); },
        error: e => { this.coachsCharges.delete(b.coachId!); b.groupes.forEach(x => this.chargementMembres.delete(x.id)); this.notify.error(e, 'Impossible de charger les membres.'); },
      });
      return;
    }
    for (const x of g ? [g] : b.groupes) {
      if (this.membres.has(x.id) || this.chargementMembres.has(x.id)) continue;
      this.chargementMembres.add(x.id);
      this.groupeService.findAll(this.liste, 0, 1, { groupe: x.id }).subscribe({
        next: r => { this.membres.set(x.id, r.results?.[0]?.etudiants ?? []); this.chargementMembres.delete(x.id); },
        error: e => { this.chargementMembres.delete(x.id); this.notify.error(e, 'Impossible de charger les membres.'); },
      });
    }
  }

  /** Après une modification : on oublie les membres en cache et on relit ceux des groupes ouverts. */
  private relireMembres(): void {
    this.membres.clear();
    this.coachsCharges.clear();
    for (const b of this.blocsPage) {
      const ouverts = b.groupes.filter(g => this.ouvertsGroupe.has(g.id));
      if (ouverts.length) this.chargerMembres(b, b.coachId ? undefined : ouverts[0]);
    }
  }

  membresDe(g: GroupeModel): EtudiantModel[] { return this.membres.get(g.id) ?? []; }
  nbMembres(g: GroupeModel): number { return this.membres.get(g.id)?.length ?? g.nbMembres ?? g.etudiants?.length ?? 0; }

  // ---- Données affichées ----
  /** La recherche texte est faite par le serveur (membres compris) ; niveau, salle et thématique localement. */
  get blocs(): BlocCoach[] {
    const visibles = this.trouves ? this.groupes.filter(g => this.trouves!.has(g.id)) : this.groupes;
    return rangerParCoach(visibles, { ...this.filtres, texte: '' }, this.coachs);
  }
  get nbGroupesAffiches(): number { return this.blocs.reduce((t, b) => t + b.groupes.length, 0); }
  get nbPages(): number { return this.parPage ? Math.max(1, Math.ceil(this.blocs.length / this.parPage)) : 1; }
  get blocsPage(): BlocCoach[] { return this.parPage ? this.blocs.slice(this.page * this.parPage, (this.page + 1) * this.parPage) : this.blocs; }

  get niveaux(): string[] { return [...new Set(this.groupes.flatMap(niveauxDuGroupe))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })); }
  get salles(): string[] { return [...new Set(this.groupes.map(g => g.salle ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })); }
  get themes(): string[] { return [...new Set(this.groupes.map(g => g.theme ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')); }
  get filtresActifs(): boolean { return !!(this.filtres.texte || this.filtres.niveau || this.filtres.salle || this.filtres.theme); }

  rechercher(): void { this.recherche$.next(); }
  filtrer(): void { this.page = 0; this.appliquerVue(); }
  reinitialiser(): void { this.filtres = { texte: '', niveau: '', salle: '', theme: '' }; this.trouves = null; this.filtrer(); }
  changerPage(p: number): void { if (p >= 0 && p < this.nbPages) this.page = p; }

  /** Compacte = tout replié ; Détaillée = coachs et groupes dépliés. */
  changerVue(v: 'compacte' | 'detaillee'): void { this.vue = v; this.appliquerVue(); }
  private appliquerVue(): void {
    if (this.vue === 'compacte') { this.ouvertsCoach.clear(); this.ouvertsGroupe.clear(); return; }
    for (const b of this.blocsPage) { this.ouvertsCoach.add(b.cle); b.groupes.forEach(g => this.ouvertsGroupe.add(g.id)); this.chargerMembres(b); }
  }
  get coachsDeplies(): boolean { return this.blocsPage.length > 0 && this.blocsPage.every(b => this.ouvertsCoach.has(b.cle)); }
  /** « Déplier les coachs » ouvre seulement le niveau coach. */
  basculerCoachs(): void {
    if (this.coachsDeplies) { this.ouvertsCoach.clear(); this.ouvertsGroupe.clear(); }
    else this.blocsPage.forEach(b => this.ouvertsCoach.add(b.cle));
  }
  basculerCoach(cle: string): void { this.ouvertsCoach.has(cle) ? this.ouvertsCoach.delete(cle) : this.ouvertsCoach.add(cle); }
  basculerGroupe(b: BlocCoach, g: GroupeModel): void {
    if (this.ouvertsGroupe.has(g.id)) { this.ouvertsGroupe.delete(g.id); return; }
    this.ouvertsGroupe.add(g.id);
    this.chargerMembres(b, g);
  }

  /** Lien d'un groupe (?groupe=ID) : déplie le coach et le groupe, va sur la bonne page. */
  private ouvrirDepuisLien(): void {
    const id = Number(this.route?.snapshot?.queryParamMap.get('groupe'));
    if (!id) return;
    const index = this.blocs.findIndex(b => b.groupes.some(g => g.id === id));
    if (index < 0) return;
    if (this.parPage) this.page = Math.floor(index / this.parPage);
    this.ouvertsCoach.add(this.blocs[index].cle);
    this.ouvertsGroupe.add(id);
    this.chargerMembres(this.blocs[index], this.blocs[index].groupes.find(g => g.id === id));
    setTimeout(() => document.getElementById(`groupe-${id}`)?.scrollIntoView({ block: 'center' }), 50);
  }

  // ---- Menus ----
  basculerMenu(cle: string, e: Event): void { e.stopPropagation(); this.menu = this.menu === cle ? null : cle; }
  @HostListener('document:click') @HostListener('document:keydown.escape') fermerMenu(): void { this.menu = null; }

  exporter(type: TypeExport): void {
    this.menu = null;
    this.exports.exporter(type, this.liste, this.listeResponse?.results.libelle ?? 'Projet');
  }

  async copierLienGroupe(g: GroupeModel): Promise<void> {
    this.menu = null;
    const url = `${window.location.origin}/app/projets/${this.liste}/groupes?groupe=${g.id}`;
    try { await navigator.clipboard.writeText(url); this.notify.success(`Lien copié : …/groupes?groupe=${g.id}`); }
    catch { void this.notify.info('Copiez ce lien', url); }
  }

  noteSur20(g: GroupeModel): string {
    const n = Number(g.note);
    return n > 0 ? `${Number.isInteger(n) ? n : n.toFixed(2)} /20` : '— /20';
  }

  // ---- Fenêtres ----
  fermer(): void { if (!this.enCours) { this.fenetre = null; this.erreur = ''; } }
  private ouvrir(f: Exclude<Fenetre, null>, g?: GroupeModel): void {
    this.menu = null; this.erreur = ''; this.enCours = false; this.groupe = g; this.fenetre = f;
  }

  /** Ajouter un membre (bouton principal de l'écran, ou depuis un groupe). */
  ouvrirAjoutMembre(g?: GroupeModel): void {
    this.ouvrir('membre', g);
    this.etdForm.reset({ matricule: '', nom: '', prenom: '', classe: 0, sexe: true, groupe: g?.id ?? 0 });
    if (!this.classes.length) this.classeService.findAllByEcoleOrListe(this.liste).subscribe(r => this.classes = r.results ?? []);
  }

  ajouterMembre(): void {
    if (this.etdForm.invalid || this.enCours) { this.etdForm.markAllAsTouched(); return; }
    const { groupe, ...membre } = this.etdForm.value;
    this.enCours = true;
    this.etudiantService.addEtudiantToListe(membre, Number(groupe)).subscribe({
      next: r => {
        this.enCours = false;
        if (r?.data && r.data !== 0) { this.erreur = 'Ce matricule existe déjà dans cette organisation.'; return; }
        this.fenetre = null;
        this.notify.success('Membre ajouté.');
        this.charger();
      },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Impossible d’ajouter le membre.'); },
    });
  }

  ouvrirTheme(g: GroupeModel): void {
    this.ouvrir('theme', g);
    this.themeChoice = g.themeId ?? null;
    this.themeLoading = true;
    this.themeService.findAll().subscribe({
      next: r => { this.themeOptions = r.results; this.themeLoading = false; },
      error: () => { this.erreur = 'Impossible de charger les thématiques.'; this.themeLoading = false; },
    });
  }
  hasCurrentTheme(): boolean { return this.themeOptions.some(t => t.id === this.groupe?.themeId); }

  enregistrerTheme(): void {
    const g = this.groupe;
    if (!g || !this.canEditGroup || !this.can('THEMATIQUES') || this.themeLoading || this.enCours) return;
    const choix = this.themeChoice;
    this.enCours = true;
    this.themeService.assignThemes({ liste: this.liste, assignments: [{ groupe: g.id, theme: choix }] }).subscribe({
      next: r => {
        this.enCours = false;
        if (r.data !== 0) { this.erreur = r.message || 'Enregistrement impossible.'; return; }
        g.themeId = choix;
        g.theme = this.themeOptions.find(t => t.id === choix)?.libelle || undefined;
        this.fenetre = null;
        this.notify.success('Thématique enregistrée.');
      },
      error: e => { this.enCours = false; this.erreur = e.error?.message || e.error?.error || 'Impossible de modifier la thématique.'; },
    });
  }

  /** « Changer de coach » et « Déplacer le groupe » : la salle suit toujours le coach (une salle par coach). */
  ouvrirCoach(g: GroupeModel, mode: 'coach' | 'deplacer'): void {
    this.ouvrir(mode, g);
    this.newCoach = 0; this.newCoachRoom = 0; this.newSalle = 0; this.deplacerPar = 'coach'; this.coachsDispo = [];
    this.coachService.findAllExceptOne(g.id).subscribe({ next: r => this.coachsDispo = r.results ?? [], error: e => this.notify.error(e) });
  }
  sallesDe(c?: CoachModel): { id: number; libelle: string }[] { return c?.salles ?? []; }
  get coachChoisi(): CoachModel | undefined { return this.coachsDispo.find(c => c.id === this.newCoach); }
  /** « Salle X — NOM » : chaque salle avec son coach. */
  get sallesAvecCoach(): { salle: number; libelle: string; coach: number; coachNom: string }[] {
    return this.coachsDispo.flatMap(c => this.sallesDe(c).map(s => ({ salle: s.id, libelle: s.libelle, coach: c.id, coachNom: `${c.nom} ${c.prenom}` })))
      .sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr', { numeric: true }));
  }
  choisirCoach(): void {
    this.erreur = '';
    const salles = this.sallesDe(this.coachChoisi);
    this.newCoachRoom = salles.length === 1 ? salles[0].id : 0;
  }
  choisirSalle(): void {
    const s = this.sallesAvecCoach.find(x => x.salle === this.newSalle);
    this.newCoach = s?.coach ?? 0;
    this.newCoachRoom = s?.salle ?? 0;
  }

  changerCoach(): void {
    const g = this.groupe;
    if (!g || !this.newCoach || this.enCours || !this.peutGererCoach) return;
    if (this.sallesDe(this.coachChoisi).length > 1 && !this.newCoachRoom) { this.erreur = 'Choisissez la salle unique du coach pour tous ses groupes.'; return; }
    this.enCours = true;
    const req = this.newCoachRoom ? this.groupeService.changerGrpCoach(g.id, this.newCoach, this.newCoachRoom) : this.groupeService.changerGrpCoach(g.id, this.newCoach);
    req.subscribe({
      next: r => {
        this.enCours = false;
        g.coach = r.group.coach; g.salle = r.group.salle;
        for (const u of r.roomGroups ?? []) { const a = this.groupes.find(x => x.id === u.id); if (a) a.salle = u.salle; }
        this.fenetre = null;
        this.ouvertsCoach.add(normaliser(r.group.coach ?? ''));
        this.notify.success(`${g.libelle} confié à ${r.group.coach}, salle ${r.group.salle}.`);
      },
      error: e => { this.enCours = false; this.erreur = e.error?.error || e.error?.message || 'Impossible de modifier le coach et la salle.'; },
    });
  }

  // ---- Membres ----
  ouvrirTransfert(m: EtudiantModel, g: GroupeModel): void {
    this.ouvrir('transfert', g);
    this.membre = m; this.transferDest = 0; this.transferTargets = [];
    this.groupeService.findTransferTargets(this.liste).subscribe({
      next: r => this.transferTargets = r.results.filter(x => x.id !== g.id),
      error: e => this.notify.error(e, 'Impossible de charger les groupes.'),
    });
  }

  transferer(): void {
    const m = this.membre, depuis = this.groupe;
    if (!m || !depuis || !this.transferDest || this.enCours) return;
    const dest = this.transferTargets.find(t => t.id === this.transferDest);
    this.enCours = true;
    this.etudiantService.transferEtudiant(m.id, this.transferDest).subscribe({
      next: async r => {
        this.enCours = false;
        if (r.data !== 0) { this.erreur = r.message || 'Déplacement impossible.'; return; }
        this.fenetre = null;
        this.charger();
        if (await this.notify.successUndo(`Membre déplacé vers ${dest?.libelle ?? 'le groupe choisi'}.`)) {
          this.etudiantService.transferEtudiant(m.id, depuis.id).subscribe({ next: () => this.charger(), error: e => this.notify.error(e) });
        }
      },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Déplacement impossible.'); },
    });
  }

  ouvrirRetrait(m: EtudiantModel, g: GroupeModel): void { this.ouvrir('retirer', g); this.membre = m; }

  retirer(): void {
    const m = this.membre;
    if (!m || this.enCours) return;
    this.enCours = true;
    this.etudiantService.deleteEtudiant(m.id).subscribe({
      next: () => { this.enCours = false; this.fenetre = null; this.notify.success(`${m.prenom} ${m.nom} a été retiré du groupe.`); this.charger(); },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Impossible de retirer le membre.'); },
    });
  }

  // ---- Coach (menu « ⋯ ») ----
  coachEmargement?: BlocCoach;
  jours: JourModel[] = [];
  jourChoisi = 0;

  rotation(b: BlocCoach): void {
    this.menu = null;
    void this.router.navigate(['/app/projets', this.liste, 'groupes', 'rotation'], { queryParams: { coach: b.coachId } });
  }

  /** Émargement d'un coach : choisir la journée, puis ouvrir l'émargement de ses groupes. */
  ouvrirEmargement(b: BlocCoach): void {
    this.ouvrir('emargement');
    this.coachEmargement = b;
    this.jourService.findAllListe(this.liste).subscribe({
      next: r => {
        this.jours = r.results ?? [];
        const aujourdhui = new Date().toISOString().slice(0, 10);
        this.jourChoisi = this.jours.find(j => (j.date ?? '').startsWith(aujourdhui))?.id ?? this.jours[this.jours.length - 1]?.id ?? 0;
      },
      error: e => this.notify.error(e, 'Impossible de charger les journées.'),
    });
  }

  allerEmargement(): void {
    if (!this.jourChoisi || !this.coachEmargement?.coachId) return;
    localStorage.setItem('jrListe', String(this.jourChoisi));
    this.fenetre = null;
    void this.router.navigate(['/app/projets', this.liste, 'journees', this.jourChoisi], { queryParams: { coach: this.coachEmargement.coachId } });
  }

  exporterCoach(b: BlocCoach): void {
    this.menu = null;
    if (b.coachId) this.exports.exporterCoach(this.liste, b.coachId, `${this.listeResponse?.results.libelle ?? 'Projet'} - Groupes de ${b.nom}.xlsx`);
  }

  remplacerCoach(b: BlocCoach, actions: CoachSalleActionsComponent): void {
    this.menu = null;
    actions.ouvrir('changer');
    if (b.coachId) actions.replaceAncien = b.coachId;
  }
}
