import { CanActivateChildFn, CanActivateFn, Router, Routes } from '@angular/router';
import { inject } from '@angular/core';
import { LoginComponent } from './core/pages/login/login.component';
import { MembresComponent } from './core/pages/membres/membres.component';
import { AuthGuard } from './guards/auth.guard';
import { FormCritereComponent } from './core/pages/form-critere/form-critere.component';
import { GroupsComponent } from './core/pages/groups/groups.component';
import { ParametresComponent } from './core/pages/parametres/parametres.component';
import { ProfilComponent } from './core/pages/profil/profil.component';
import { EspaceCoachComponent } from './core/pages/espace-coach/espace-coach.component';
import { AccueilComponent } from './core/pages/accueil/accueil.component';
import { AccueilPublicComponent } from './core/pages/accueil-public/accueil-public.component';
import { InscriptionComponent } from './core/pages/inscription/inscription.component';

/** Rôle du compte connecté (lu dans le navigateur). */
function roleConnecte(): string {
  try { return JSON.parse(localStorage.getItem('logUser') || '{}')?.role ?? ''; } catch { return ''; }
}
import { NotFoundComponent } from './core/pages/404/404.component';
import { JoursComponent } from './core/pages/jours/jours.component';
import { AttendanceComponent } from './core/pages/attendance/attendance.component';
import { NotesComponent } from './core/pages/notes/notes.component';
import { FormCoachComponent } from './core/pages/form-coach/form-coach.component';
import { JuryComponent } from './core/pages/jury/jury.component';
import { UtilisateursComponent } from './core/pages/utilisateurs/utilisateurs.component';
import { RolesComponent } from './core/pages/roles/roles.component';
import { MonitoringComponent } from './core/pages/monitoring/monitoring.component';
import { NouveauProjetComponent } from './core/pages/nouveau-projet/nouveau-projet.component';
import { ProjetsComponent } from './core/pages/projets/projets.component';
import { RotationComponent } from './core/pages/rotation/rotation.component';
import { ProjetComponent } from './core/pages/projet/projet.component';
import { FinalistComponent } from './core/pages/finalist/finalist.component';
import { FormSalleComponent } from './core/pages/form-salle/form-salle.component';
import { FormTheme } from './core/pages/form-theme/form-theme';
import { AuthServiceImpl } from './core/services/impl/auth.service.impl';
import { QuitterService, confirmerSortie } from './core/services/quitter.service';
import { ANCIENS_ONGLETS, ETAPES, projetCourant } from './core/services/projet-nav.service';
import { AppShellComponent, Fil } from './core/layout/app-shell/app-shell.component';

// Fil d'Ariane de chaque écran (le dernier élément est la page affichée).
const ACCUEIL = { label: 'Accueil', lien: '/app' };
const PROJETS = { label: 'Projets', lien: '/app/projets' };
const NOUVEAU = { label: 'Nouveau projet', lien: '/app/projets/nouveau' };
const PARAMETRES = { label: 'Paramètres', lien: '/app/parametres' };
const UTILISATEURS = { label: 'Utilisateurs', lien: '/app/utilisateurs' };
const fil = (...items: Fil[]) => ({ fil: items });
/** « Quitter sans enregistrer ? » (planche Dialogues, fenêtre 5). */
const sortie = confirmerSortie(() => inject(QuitterService));

/** Le coach n'a pas de tableau de bord : il arrive sur son espace. */
const accueilGuard: CanActivateFn = () => roleConnecte() === 'ROLE_COACH' ? inject(Router).parseUrl('/app/coach') : true;

/** /app/projets/{id}/… : mémorise le projet affiché (lu par les pages des étapes). */
const projetGuard: CanActivateFn = route => {
  const id = Number(route.paramMap.get('id'));
  if (!Number.isInteger(id) || id <= 0) return inject(Router).parseUrl('/app/projets');
  localStorage.setItem('newListe', String(id));
  return true;
};

/** Une étape n'est ouverte qu'avec le droit correspondant ; sinon retour à l'étape Groupes. */
const etapeGuard: CanActivateChildFn = (child, state) => {
  const etape = ETAPES.find(e => e.cle === child.data['etape']);
  const auth = inject(AuthServiceImpl);
  if (!etape?.droits || etape.droits.some(d => auth.can(d))) return true;
  return inject(Router).parseUrl(state.url.replace(/\/app\/projets\/(\d+)\/.*/, '/app/projets/$1/groupes'));
};

/** Étapes d'un projet : une adresse par écran (spécifications §3.2). */
const ETAPES_ROUTES: Routes = [
  { path: '', redirectTo: 'groupes', pathMatch: 'full' },
  { path: 'groupes', component: GroupsComponent, data: { etape: 'groupes' } },
  { path: 'groupes/rotation', component: RotationComponent, data: { etape: 'groupes', sous: 'Rotation sans répétition' } },
  { path: 'coachs', component: FormCoachComponent, data: { etape: 'coachs' } },
  { path: 'coachs/jurys', component: JuryComponent, data: { etape: 'coachs', sous: 'Jurys' } },
  { path: 'coachs/salles', component: FormSalleComponent, data: { etape: 'coachs', sous: 'Répartition des salles' } },
  { path: 'thematiques', component: FormTheme, data: { etape: 'thematiques' }, canDeactivate: [sortie] },
  { path: 'journees', component: JoursComponent, data: { etape: 'journees' } },
  { path: 'journees/emargement', component: AttendanceComponent, data: { etape: 'journees', sous: 'Émargement' } },
  // Émargement d'une journée (spécifications §3.2) : …/journees/{journee}
  { path: 'journees/:jour', component: AttendanceComponent, data: { etape: 'journees', sous: 'Émargement' } },
  // Quitter avec des notes non enregistrées : fenêtre « Quitter sans enregistrer ? ».
  { path: 'notes', component: NotesComponent, data: { etape: 'notes' }, canDeactivate: [(c: NotesComponent) => c.peutQuitter()] },
  { path: 'finalistes', component: FinalistComponent, data: { etape: 'finalistes' }, canDeactivate: [(c: FinalistComponent) => c.peutQuitter()] },
  { path: '**', redirectTo: 'groupes' },
];

export const routes: Routes = [
    { path: "authentification/login", component: LoginComponent },
    {
        // Cadre commun (barre latérale / barre du bas). Les adresses restent /app/...
        // en attendant les nouvelles adresses, ajoutées écran par écran avec redirection des anciennes.
        path: "app",
        component: AppShellComponent,
        children: [
            // Un coach arrive sur son espace ; les autres comptes sur les projets.
            { path: "", pathMatch: "full", component: AccueilComponent, canActivate: [AuthGuard, accueilGuard], data: fil({ label: 'Accueil' }) },
            { path: "accueil", redirectTo: "/app" },
            { path: "coach", component: EspaceCoachComponent, canActivate: [AuthGuard], canDeactivate: [sortie], data: fil({ label: 'Mon espace', lien: '/app/coach' }) },
            { path: "projets", component: ProjetsComponent, canActivate: [AuthGuard], data: fil(ACCUEIL, { label: 'Projets' }) },
            { path: "projets/nouveau", component: NouveauProjetComponent, canActivate: [AuthGuard], data: { mode: 'generer', ...fil(ACCUEIL, PROJETS, { label: 'Nouveau projet' }) } },
            { path: "projets/nouveau/import", component: NouveauProjetComponent, canActivate: [AuthGuard], data: { mode: 'importer', ...fil(ACCUEIL, PROJETS, NOUVEAU, { label: 'Importer des groupes' }) } },
            { path: "projets/nouveau/criteres", component: FormCritereComponent, canActivate: [AuthGuard], data: fil(ACCUEIL, PROJETS, NOUVEAU, { label: 'Critères sur mesure' }) },
            // Anciennes adresses, conservées pour les favoris.
            { path: "home", redirectTo: ({ queryParams }) => queryParams['view'] === 'creer' ? '/app/projets/nouveau'
                : queryParams['view'] === 'archives' ? '/app/projets?etat=archives' : '/app/projets' },
            { path: "form-critere", redirectTo: "/app/projets/nouveau/criteres" },
            { path: "liste-select", redirectTo: "/app/projets/nouveau/import" },
            // Écran d'un projet (après « nouveau » pour que /projets/nouveau ne soit pas pris pour un identifiant).
            { path: "projets/:id", component: ProjetComponent, canActivate: [AuthGuard, projetGuard], canActivateChild: [etapeGuard], children: ETAPES_ROUTES },
            // Anciennes adresses : le projet et l'onglet étaient mémorisés dans le navigateur.
            { path: "liste-menu", redirectTo: () => projetCourant()
                ? `/app/projets/${projetCourant()}/${ANCIENS_ONGLETS[Number(localStorage.getItem('stateListeMenu')) || 0] ?? 'groupes'}`
                : '/app/projets' },
            { path: "attendance", redirectTo: () => projetCourant() ? `/app/projets/${projetCourant()}/journees/emargement` : '/app/projets' },
            // Paramètres (§4.15) : une adresse par onglet ; l'ancienne adresse y mène.
            { path: "parametres", redirectTo: "parametres/lieux", pathMatch: "full" },
            { path: "parametres/lieux", component: ParametresComponent, canActivate: [AuthGuard], data: { onglet: 'lieux', ...fil(ACCUEIL, PARAMETRES, { label: 'Lieux' }) } },
            { path: "parametres/pedagogie", component: ParametresComponent, canActivate: [AuthGuard], data: { onglet: 'pedagogie', ...fil(ACCUEIL, PARAMETRES, { label: 'Pédagogie' }) } },
            { path: "parametres/coachs", component: ParametresComponent, canActivate: [AuthGuard], data: { onglet: 'coachs', ...fil(ACCUEIL, PARAMETRES, { label: 'Coachs' }) } },
            { path: "parametres/paiement", component: ParametresComponent, canActivate: [AuthGuard], data: { onglet: 'paiement', ...fil(ACCUEIL, PARAMETRES, { label: 'Paiement' }) } },
            { path: "donnees", redirectTo: () => '/app/parametres/' + (['pedagogie', 'lieux', 'lieux', 'lieux', 'coachs', 'pedagogie'][Number(localStorage.getItem('stateMenu')) || 0] ?? 'lieux') },
            // Utilisateurs & rôles (§4.16) ; les anciennes adresses y mènent.
            { path: "utilisateurs", component: UtilisateursComponent, canActivate: [AuthGuard], data: fil(ACCUEIL, { label: 'Utilisateurs' }) },
            { path: "utilisateurs/roles", component: RolesComponent, canActivate: [AuthGuard], canDeactivate: [sortie], data: fil(ACCUEIL, UTILISATEURS, { label: 'Rôles & permissions' }) },
            { path: "users", redirectTo: () => Number(localStorage.getItem('userMenu')) === 2 ? '/app/utilisateurs/roles' : '/app/utilisateurs' },
            { path: "monitoring", component: MonitoringComponent, canActivate: [AuthGuard], data: fil(ACCUEIL, { label: 'Monitoring' }) },
            { path: "form-user", redirectTo: "/app/utilisateurs" },
            { path: "profil", component: ProfilComponent, canActivate: [AuthGuard], canDeactivate: [sortie], data: fil(ACCUEIL, { label: 'Mon profil' }) },
            { path: "form-update", redirectTo: "/app/profil" },
            { path: "not-found", component: NotFoundComponent },
        ]
    },
    { path: "", component: AccueilPublicComponent, pathMatch: 'full', title: 'Groopoo — des groupes justes en 2 minutes' },
    { path: "inscription", component: InscriptionComponent, title: 'Inscription — Groopoo' },
    { path: "**", redirectTo: "/app/not-found" }
];
