import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { ThemeServiceImpl } from '../../services/impl/theme.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { PermissionServiceImpl } from '../../services/impl/permission.service.impl';
import { MonitoringServiceImpl } from '../../services/impl/monitoring.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { NotifyService } from '../../services/notify.service';
import { ETAPES, EtapeCle, ProjetNavService } from '../../services/projet-nav.service';
import { EtatEtape, dateJour, etatsEtapes } from '../projet/projet.component';
import { ListeModel } from '../../models/liste.model';
import { GroupeModel } from '../../models/groupe.model';
import { JourModel } from '../../models/jour.model';
import { LogUser } from '../../models/user.model';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { AbonnementService, MonAbonnement } from '../../services/abonnement.service';

/** Carte d'indicateur (une ligne : nombre + titre, précision dessous). */
export type Carte = { cle: string; icone: string; valeur: number; titre: string; precision: string; lien: string; couleur: 'gris' | 'bleu' | 'jaune' | 'rose' | 'vert' };

export type ProjetEnCours = {
  projet: ListeModel;
  etats: Record<EtapeCle, EtatEtape>;
  terminees: number;
  /** Première étape qui n'est pas terminée (celle à ouvrir). */
  etape: { cle: EtapeCle; label: string } | null;
  jours: JourModel[];
  groupes: GroupeModel[];
};

export type Alerte = { icone: string; texte: string; sous: string; action: string; lien: string; ton: 'warning' | 'danger' | 'info' };

export type JourneeAccueil = { jour: JourModel; numero: number; projet: ListeModel; date: Date | null };

/** Nombre de projets en cours détaillés sur l'accueil (les plus récents). */
export const NB_PROJETS_EN_COURS = 5;

/** Taille de page maximale acceptée par l'API (PaginatorService : 250). */
export const PAGE_MAX = 250;

/** Avancement et alertes d'un projet, à partir de ses groupes et de ses journées. */
export function resumerProjet(projet: ListeModel, groupes: GroupeModel[], jours: JourModel[], finalistes: number, aujourdhui = new Date()): ProjetEnCours {
  const etats = etatsEtapes(groupes, jours, finalistes, aujourdhui);
  const terminees = ETAPES.filter(e => etats[e.cle].statut === 'fait').length;
  const suivante = ETAPES.find(e => etats[e.cle].statut === 'surveiller') ?? ETAPES.find(e => etats[e.cle].statut !== 'fait') ?? null;
  return { projet, etats, terminees, etape: suivante ? { cle: suivante.cle, label: suivante.label } : null, jours, groupes };
}

/** Alertes « À surveiller » : coachs non pointés sur la dernière journée passée, groupes sans note. */
export function alertesProjet(p: ProjetEnCours, aujourdhui = new Date()): Alerte[] {
  const alertes: Alerte[] = [];
  const fin = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate(), 23, 59, 59);
  const passees = p.jours.map((j, i) => ({ j, i })).filter(({ j }) => { const d = dateJour(j.date); return !!d && d <= fin; });
  const derniere = passees[passees.length - 1];
  if (derniere?.j.pointage && derniere.j.pointage.faits < derniere.j.pointage.attendus) {
    const manque = derniere.j.pointage.attendus - derniere.j.pointage.faits;
    alertes.push({
      icone: 'bi-exclamation-triangle', ton: 'warning', action: 'Voir l’émargement',
      sous: `${p.projet.libelle} · ${dateCourte(dateJour(derniere.j.date))}`,
      texte: `${derniere.j.libelle || 'Journée ' + (derniere.i + 1)} : ${manque} coach${manque > 1 ? 's n’ont' : ' n’a'} pas pointé`,
      lien: `/app/projets/${p.projet.id}/journees/${derniere.j.id}`,
    });
  }
  const sansNote = p.groupes.filter(g => !(Number(g.note) > 0)).length;
  // Les notes ne sont attendues qu'une fois le projet commencé (au moins une journée passée).
  if (p.groupes.length && sansNote && passees.length) {
    alertes.push({
      icone: 'bi-pencil', ton: 'warning', action: 'Saisir les notes', sous: `${p.projet.libelle} · étape 5`,
      texte: `${sansNote} groupe${sansNote > 1 ? 's' : ''} sans note`,
      lien: `/app/projets/${p.projet.id}/notes`,
    });
  }
  return alertes;
}

/** Date au format « 26-11-2026 ». */
export function dateCourte(d: Date | null): string {
  if (!d) return '—';
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

/** Barre de pointage : verte à partir des deux tiers des coachs pointés, jaune en dessous. */
export function pointageBon(faits: number, attendus: number): boolean {
  return !attendus || faits * 3 >= attendus * 2;
}

/**
 * Accueil — tableau de bord (spécifications §4.2) : six indicateurs généraux, projets en cours,
 * alertes « À surveiller » et dernières journées.
 */
@Component({
  selector: 'app-accueil',
  imports: [RouterLink, FormsModule, DialogComponent],
  templateUrl: './accueil.component.html',
  styleUrl: './accueil.component.css',
})
export class AccueilComponent implements OnInit {
  private router = inject(Router);
  private listes = inject(ListeServiceImpl);
  private groupesApi = inject(GroupeServiceImpl);
  private joursApi = inject(JourServiceImpl);
  private ecoles = inject(EcoleServiceImpl);
  private annees = inject(AnneeServiceImpl);
  private themes = inject(ThemeServiceImpl);
  private coachs = inject(CoachServiceImpl);
  private users = inject(UserServiceImpl);
  private permissions = inject(PermissionServiceImpl);
  private monitoring = inject(MonitoringServiceImpl);
  private auth = inject(AuthServiceImpl);
  private offres = inject(AbonnementService);
  private notify = inject(NotifyService);
  private nav = inject(ProjetNavService);

  readonly etapes = ETAPES;
  user?: LogUser;
  prenom = '';
  cartes: Carte[] = [];
  enCours: ProjetEnCours[] = [];
  alertes: Alerte[] = [];
  journees: JourneeAccueil[] = [];
  derniereDate: Date | null = null;
  prochaine: JourneeAccueil | null = null;
  chargement = true;

  // Fenêtre « Planifier une journée »
  fenetre = false;
  planProjet = 0;
  planDate = '';
  erreur = '';
  envoi = false;

  ngOnInit(): void {
    this.user = this.auth.getUser();
    this.prenom = this.user?.prenom?.trim() || this.user?.username || '';
    if (this.user?.id && this.isAdmin) {
      this.users.findDetails(this.user.id).pipe(catchError(() => of(null))).subscribe(r => {
        const p = r?.results?.prenom?.trim();
        if (p) this.prenom = p;
      });
    }
    this.charger();
    // Organisation cliente (inscrite en libre-service) : état de son offre.
    if (this.user?.role === 'ROLE_ECOLE_ADMIN') {
      this.offres.monAbonnement().pipe(catchError(() => of(null))).subscribe(r => this.abonnement = r?.results ?? null);
    }
  }

  /** Offre de l'organisation (null : client historique, aucun bandeau). */
  abonnement: MonAbonnement | null = null;
  get bandeau(): { ton: 'info' | 'warning' | 'success'; texte: string; action?: string } | null {
    const a = this.abonnement;
    if (!a?.cliente) return null;
    const c = a.commande;
    const date = (iso?: string | null) => iso ? iso.slice(0, 10).split('-').reverse().join('-') : '';
    if (c?.statut === 'declaree') return { ton: 'info', texte: `Paiement ${c.reference} en cours de vérification : votre Pass Projet sera activé sous peu.` };
    if (c?.statut === 'refusee') return { ton: 'warning', texte: `Paiement ${c.reference} non retrouvé${c.motif ? ' : ' + c.motif : ''}.`, action: 'Déclarer à nouveau' };
    if (a.actif) {
      const reste = a.actif.projetsRestants;
      return { ton: 'success', texte: `${a.actif.offre === 'pass' ? 'Pass Projet' : 'Licence Établissement'} actif jusqu’au ${date(a.actif.fin)}`
        + (reste === null ? '.' : reste > 0 ? ` · ${reste} projet à créer.` : ' · projet déjà créé.') };
    }
    if (a.dernier) return { ton: 'warning', texte: `Votre offre a pris fin le ${date(a.dernier.fin)} : vos projets sont en lecture seule (exports disponibles).`, action: 'Renouveler le Pass' };
    return { ton: 'info', texte: `Offre Découverte : activez un Pass Projet (${a.pass.montant.toLocaleString('fr-FR')} FCFA, 60 jours) pour créer votre premier projet.`, action: 'Activer un Pass Projet' };
  }
  ouvrirOffre(): void { void this.router.navigate(['/inscription'], { queryParams: { offre: 'pass' } }); }

  get isAdmin(): boolean { return this.user?.role === 'ROLE_ADMIN'; }
  can(p: string): boolean { return this.auth.can(p, this.user); }
  get peutCreer(): boolean { return (this.can('LISTES_GENERER') || this.can('LISTES_IMPORTER')) && !this.sansOffreActive; }
  /** Organisation cliente sans offre active : « Nouveau projet » est remplacé par l'action du bandeau. */
  get sansOffreActive(): boolean { return !!this.abonnement?.cliente && !this.abonnement.actif; }
  get peutPlanifier(): boolean { return this.can('JOURNEES_AJOUTER') && this.enCours.some(p => !p.projet.isComplet); }
  get projetsPlanifiables(): ListeModel[] { return this.enCours.filter(p => !p.projet.isComplet).map(p => p.projet); }

  /** Nom donné automatiquement à la journée planifiée (« Journée n »). */
  get nomPlanifie(): string {
    const p = this.enCours.find(x => x.projet.id === +this.planProjet);
    return p ? `Journée ${p.jours.length + 1}` : '';
  }

  private ecoleFiltre(): number {
    if (this.user?.role !== 'ROLE_ECOLE_ADMIN') return 0;
    // Organisation gérée : celle choisie dans Projets, sinon la première du compte (arrivée directe sur l'Accueil).
    return Number(localStorage.getItem('ecoleListe')) || Number(this.user?.ecole?.[0]) || 0;
  }

  charger(): void {
    this.chargement = true;
    const ecole = this.ecoleFiltre();
    const total = <T>(o: Observable<T>): Observable<T | null> => o.pipe(catchError(() => of(null)));
    forkJoin({
      actifs: total(this.listes.findAll(0, '', 0, ecole, 0, 0, 0, PAGE_MAX)),
      archives: total(this.listes.findAll(0, '', 0, ecole, 0, 0, 1, PAGE_MAX)),
      ecoles: this.isAdmin ? total(this.ecoles.findAll()) : of(null),
      annees: this.isAdmin ? total(this.annees.findAll()) : of(null),
      themes: this.isAdmin ? total(this.themes.findAll()) : of(null),
      coachs: this.isAdmin ? total(this.coachs.findAllPg(0, '', 0)) : of(null),
      users: this.isAdmin ? total(this.users.findAllPg(0, '', 0)) : of(null),
      roles: this.isAdmin ? total(this.permissions.roles()) : of(null),
      activite: this.isAdmin ? this.monitoring.stats('24h').pipe(catchError(() => of(null))) : of(null),
    }).subscribe(r => {
      const actifs = (r.actifs?.results as ListeModel[] | undefined) ?? [];
      const archives = (r.archives?.results as ListeModel[] | undefined) ?? [];
      const tous = [...actifs, ...archives];
      const importes = tous.filter(p => p.isImport).length;
      const nbActifs = r.actifs?.totalItems ?? actifs.length;
      this.nbActifs = nbActifs;
      const nbArchives = r.archives?.totalItems ?? archives.length;
      const cartes: Carte[] = [{
        cle: 'projets', icone: 'bi-folder2', valeur: nbActifs + nbArchives, titre: 'projets', lien: '/app/projets', couleur: 'gris',
        precision: `${nbActifs} actifs · ${nbArchives} archivé(s) · ${tous.length - importes} générés · ${importes} importé(s)`,
      }];
      if (r.ecoles) {
        const liste = (r.ecoles.results as { isArchived?: boolean }[] | undefined) ?? [];
        cartes.push({ cle: 'organisations', icone: 'bi-layers', couleur: 'bleu', valeur: liste.filter(e => !e.isArchived).length, titre: 'organisations', precision: 'écoles et instituts', lien: '/app/parametres/lieux' });
      }
      if (r.annees) {
        const liste = ((r.annees.results as { id: number; libelle: string; isArchived?: boolean }[] | undefined) ?? []).filter(a => !a.isArchived);
        const courante = this.anneeCourante(liste.map(a => a.libelle));
        cartes.push({ cle: 'annees', icone: 'bi-calendar3', couleur: 'jaune', valeur: liste.length, titre: 'années', precision: courante ? `dont ${courante}` : 'années scolaires', lien: '/app/parametres/pedagogie' });
      }
      if (r.themes) {
        const liste = (r.themes.results as { isArchived?: boolean }[] | undefined) ?? [];
        cartes.push({ cle: 'thematiques', icone: 'bi-lightbulb', couleur: 'rose', valeur: liste.filter(t => !t.isArchived).length, titre: 'thématiques', precision: 'pour les groupes', lien: '/app/parametres/pedagogie' });
      }
      if (r.coachs) {
        cartes.push({ cle: 'coachs', icone: 'bi-people', couleur: 'vert', valeur: r.coachs.totalItems ?? 0, titre: 'coachs', precision: 'dans le référentiel', lien: '/app/parametres/coachs' });
      }
      if (r.users) {
        const nbRoles = ((r.roles?.results as unknown[] | undefined) ?? []).length;
        cartes.push({ cle: 'utilisateurs', icone: 'bi-person', couleur: 'gris', valeur: r.users.totalItems ?? 0, titre: 'utilisateurs', precision: nbRoles ? `${nbRoles} rôles` : 'comptes actifs', lien: '/app/utilisateurs' });
      }
      this.cartes = cartes;
      if (r.activite?.results) {
        const c = r.activite.results.compteurs;
        this.alerteActivite = {
          icone: 'bi-activity', ton: 'info', lien: '/app/monitoring', action: 'Ouvrir le monitoring', sous: 'Visible par les administrateurs',
          texte: `Activité des 24 h : ${c.total} action${c.total > 1 ? 's' : ''}, ${c.erreurs} erreur${c.erreurs > 1 ? 's' : ''}`,
        };
      }
      this.chargerProjets(actifs);
    });
  }

  private alerteActivite: Alerte | null = null;

  /** Libellé de l'année scolaire en cours (« 2025-2026 » contient l'année courante ou la suivante). */
  anneeCourante(libelles: string[], aujourdhui = new Date()): string {
    const debut = aujourdhui.getMonth() >= 7 ? aujourdhui.getFullYear() : aujourdhui.getFullYear() - 1;
    return libelles.find(l => l.includes(`${debut}`) && l.includes(`${debut + 1}`))
      ?? libelles.find(l => l.includes(`${aujourdhui.getFullYear()}`))
      ?? '';
  }

  /** Détail des projets actifs les plus récents : avancement, alertes, journées. */
  private chargerProjets(actifs: ListeModel[]): void {
    const recents = [...actifs].sort((a, b) => b.id - a.id).slice(0, NB_PROJETS_EN_COURS);
    if (!recents.length) { this.finir([]); return; }
    forkJoin(recents.map(p => forkJoin({
      groupes: this.groupesApi.findParCoach(p.id).pipe(map(r => r.results ?? []), catchError(() => of([] as GroupeModel[]))),
      jours: this.joursApi.findAllListe(p.id).pipe(map(r => r.results ?? []), catchError(() => of([] as JourModel[]))),
      finalistes: this.can('FINALISTES')
        ? this.groupesApi.findClassement(p.id, 'final', 1).pipe(map(r => (r.results ?? []).length), catchError(() => of(0)))
        : of(0),
    }).pipe(map(d => resumerProjet(p, d.groupes, d.jours, d.finalistes))))).subscribe(liste => this.finir(liste));
  }

  private finir(liste: ProjetEnCours[], aujourdhui = new Date()): void {
    this.enCours = liste;
    this.alertes = [...liste.flatMap(p => alertesProjet(p, aujourdhui)), ...(this.alerteActivite ? [this.alerteActivite] : [])];
    const fin = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate(), 23, 59, 59);
    const toutes: JourneeAccueil[] = liste.flatMap(p => p.jours.map((jour, i) => ({ jour, numero: i + 1, projet: p.projet, date: dateJour(jour.date) })));
    const passees = toutes.filter(j => j.date && j.date <= fin).sort((a, b) => b.date!.getTime() - a.date!.getTime());
    const futures = toutes.filter(j => j.date && j.date > fin).sort((a, b) => a.date!.getTime() - b.date!.getTime());
    this.journees = passees.slice(0, 3);
    this.prochaine = futures[0] ?? null;
    this.derniereDate = passees[0]?.date ?? null;
    this.chargement = false;
  }

  /** Mobile : nombre de projets actifs (carte « Projets actifs »). */
  nbActifs = 0;
  /** Mobile : coachs sans pointage sur la dernière journée passée (« Sans pointage (J5) »). */
  get sansPointage(): { n: number; label: string } | null {
    const j = this.journees[0];
    if (!j?.jour.pointage) return null;
    return { n: Math.max(0, j.jour.pointage.attendus - j.jour.pointage.faits), label: `J${j.numero}` };
  }

  // ---- Affichage ----
  segment(p: ProjetEnCours, cle: EtapeCle): string { return p.etats[cle].statut; }
  pourcent(j: JourModel): number {
    const pt = j.pointage;
    return pt && pt.attendus ? Math.round(100 * pt.faits / pt.attendus) : 0;
  }
  date(d: Date | null): string { return dateCourte(d); }
  bon(j: JourModel): boolean { return pointageBon(j.pointage?.faits ?? 0, j.pointage?.attendus ?? 0); }
  /** « 351 groupes · importé le 16-11-2026 ». */
  sousTitre(p: ProjetEnCours): string {
    const d = dateJour(p.projet.date);
    const quand = `${p.projet.isImport ? 'importé' : 'créé'} le ${d ? dateCourte(d) : p.projet.date}`;
    return p.groupes.length ? `${p.groupes.length} ${p.groupes.length > 1 ? 'groupes' : 'groupe'} · ${quand}` : quand;
  }
  /** « Toutes les journées » : celles du projet le plus récent qui en a. */
  get lienJournees(): string {
    const p = this.enCours.find(x => x.jours.length) ?? this.enCours[0];
    return p ? `/app/projets/${p.projet.id}/journees` : '/app/projets';
  }

  nouveauProjet(): void {
    void this.router.navigate([this.can('LISTES_GENERER') ? '/app/projets/nouveau' : '/app/projets/nouveau/import']);
  }

  ouvrir(p: ProjetEnCours): void {
    void this.nav.ouvrir(p.projet.id, p.etape?.cle === 'journees' ? 'journees' : p.etape?.cle ?? 'groupes');
  }

  allerA(lien: string): void {
    const m = lien.match(/^\/app\/projets\/(\d+)/);
    if (m) localStorage.setItem('newListe', m[1]);
    void this.router.navigateByUrl(lien);
  }

  // ---- Planifier une journée ----
  planifier(): void {
    this.erreur = ''; this.envoi = false;
    this.planProjet = this.projetsPlanifiables[0]?.id ?? 0;
    const demain = new Date(); demain.setDate(demain.getDate() + 1);
    const base = this.derniereDate && this.derniereDate > new Date() ? new Date(this.derniereDate.getTime() + 86400000) : demain;
    this.planDate = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
    this.fenetre = true;
  }

  fermer(): void { if (!this.envoi) this.fenetre = false; }

  enregistrerJournee(): void {
    const m = this.planDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const projet = this.projetsPlanifiables.find(p => p.id === +this.planProjet);
    if (!projet) { this.erreur = 'Choisissez un projet.'; return; }
    if (!m) { this.erreur = 'Choisissez une date.'; return; }
    if (this.envoi) return;
    this.envoi = true;
    const nom = this.nomPlanifie;
    this.joursApi.addJour(projet.id, { year: +m[1], month: m[2], day: m[3] }).subscribe({
      next: r => {
        this.envoi = false;
        if (r?.data !== 0) { this.erreur = r?.message || 'Impossible de créer la journée.'; return; }
        this.fenetre = false;
        this.notify.success(`${nom} créée dans ${projet.libelle}.`);
        this.chargerProjets(this.enCours.map(p => p.projet));
      },
      error: e => { this.envoi = false; this.erreur = NotifyService.message(e, 'Impossible de créer la journée.'); },
    });
  }
}
