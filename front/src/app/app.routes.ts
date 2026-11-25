import { CanActivateChildFn, CanActivateFn, Router, Routes } from '@angular/router';
import { inject } from '@angular/core';
import { LoginComponent } from './core/pages/login/login.component';
import { MembresComponent } from './core/pages/membres/membres.component';
import { AuthGuard } from './guards/auth.guard';
import { FormCritereComponent } from './core/pages/form-critere/form-critere.component';
import { GroupsComponent } from './core/pages/groups/groups.component';
import { DonneesComponent } from './core/components/donnees/donnees.component';
import { ProfilesComponent } from './core/pages/profiles/profiles.component';
import { FormUserComponent } from './core/pages/form-user/form-user.component';
import { FormUserUpdateComponent } from './core/pages/form-user-update/form-user-update.component';
import { NotFoundComponent } from './core/pages/404/404.component';
import { JoursComponent } from './core/pages/jours/jours.component';
import { AttendanceComponent } from './core/pages/attendance/attendance.component';
import { NotesComponent } from './core/pages/notes/notes.component';
import { FormCoachComponent } from './core/pages/form-coach/form-coach.component';
import { JuryComponent } from './core/pages/jury/jury.component';
import { UserMenuComponent } from './core/components/user-menu/user-menu.component';
import { MonitoringComponent } from './core/pages/monitoring/monitoring.component';
import { NouveauProjetComponent } from './core/pages/nouveau-projet/nouveau-projet.component';
import { ProjetsComponent } from './core/pages/projets/projets.component';
import { RotationComponent } from './core/pages/rotation/rotation.component';
import { ProjetComponent } from './core/pages/projet/projet.component';
import { FinalistComponent } from './core/pages/finalist/finalist.component';
import { FormSalleComponent } from './core/pages/form-salle/form-salle.component';
import { FormTheme } from './core/pages/form-theme/form-theme';
import { AuthServiceImpl } from './core/services/impl/auth.service.impl';
import { ANCIENS_ONGLETS, ETAPES, projetCourant } from './core/services/projet-nav.service';
import { AppShellComponent, Fil } from './core/layout/app-shell/app-shell.component';

// Fil d'Ariane de chaque écran (le dernier élément est la page affichée).
const ACCUEIL = { label: 'Accueil', lien: '/app/projets' };
const PROJETS = { label: 'Projets', lien: '/app/projets' };
const NOUVEAU = { label: 'Nouveau projet', lien: '/app/projets/nouveau' };
const UTILISATEURS = { label: 'Utilisateurs & rôles', lien: '/app/users' };
const fil = (...items: Fil[]) => ({ fil: items });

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
  { path: 'thematiques', component: FormTheme, data: { etape: 'thematiques' } },
  { path: 'journees', component: JoursComponent, data: { etape: 'journees' } },
  { path: 'journees/emargement', component: AttendanceComponent, data: { etape: 'journees', sous: 'Émargement' } },
  { path: 'notes', component: NotesComponent, data: { etape: 'notes' } },
  { path: 'finalistes', component: FinalistComponent, data: { etape: 'finalistes' } },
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
            { path: "", redirectTo: "projets", pathMatch: "full" },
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
            { path: "donnees", component: DonneesComponent, canActivate: [AuthGuard], data: fil(ACCUEIL, { label: 'Paramètres' }) },
            { path: "users", component: UserMenuComponent, canActivate: [AuthGuard], data: fil(ACCUEIL, { label: 'Utilisateurs & rôles' }) },
            { path: "monitoring", component: MonitoringComponent, canActivate: [AuthGuard], data: fil(ACCUEIL, { label: 'Monitoring' }) },
            { path: "form-user", component: FormUserComponent, canActivate: [AuthGuard], data: fil(ACCUEIL, UTILISATEURS, { label: 'Nouvel utilisateur' }) },
            { path: "form-update", component: FormUserUpdateComponent, canActivate: [AuthGuard], data: fil(ACCUEIL, { label: 'Mon profil' }) },
            { path: "not-found", component: NotFoundComponent },
        ]
    },
    { path: "", redirectTo: "/authentification/login", pathMatch: 'full' },
    { path: "**", redirectTo: "/app/not-found" }
];
