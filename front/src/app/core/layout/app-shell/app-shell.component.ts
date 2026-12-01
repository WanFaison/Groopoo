import { estRolePerso } from '../../models/roles';
import { Component, HostListener, OnInit, inject } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { LogUser } from '../../models/user.model';

const ROLE_LABELS: Record<string, string> = {
  ROLE_ADMIN: 'Administrateur',
  ROLE_ECOLE_ADMIN: 'Responsable d’école',
  ROLE_COACH: 'Coach',
  ROLE_VISITEUR: 'Visiteur',
};

/** Élément du fil d'Ariane (route data `fil`). Sans lien : page affichée. */
export type Fil = { label: string; lien?: string; query?: Record<string, string> };

type NavKey = 'accueil' | 'projets' | 'parametres' | 'utilisateurs' | 'monitoring' | 'profil' | 'coach' | null;

/**
 * Cadre commun des écrans connectés (spécifications de la refonte §3.1 et §5) :
 * barre latérale sur PC (réduite aux icônes sur tablette), barre du bas + feuille « Menu » sur mobile.
 * Les pages s'affichent dans le <router-outlet>.
 */
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { QuitterService } from '../../services/quitter.service';

@Component({
  selector: 'app-shell',
  imports: [RouterLink, RouterOutlet, DialogComponent],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.css',
})
export class AppShellComponent implements OnInit {
  private auth = inject(AuthServiceImpl);
  readonly quitter = inject(QuitterService);
  private router = inject(Router);
  private ecoles = inject(EcoleServiceImpl);
  private route = inject(ActivatedRoute);

  user?: LogUser;
  ecoleLibelle = '';
  accountOpen = false;
  sheetOpen = false;
  /** Passe à false si le logo blanc n'est pas encore déposé dans assets/images. */
  logoBlanc = true;
  iconeBlanche = true;
  active: NavKey = null;
  /** Section de l'espace coach affichée (#appel, #notes) : onglet actif de la barre du bas. */
  fragment: string | null = null;
  fil: Fil[] = [];

  ngOnInit(): void {
    this.user = this.auth.getUser();
    if (this.user?.role === 'ROLE_ECOLE_ADMIN' && typeof localStorage !== 'undefined') {
      const ecole = parseInt(localStorage.getItem('ecoleListe') || '0', 10);
      if (ecole) this.ecoles.findById(ecole).subscribe(r => this.ecoleLibelle = r?.results?.libelle ?? '');
    }
    this.active = AppShellComponent.keyFor(this.router.url);
    this.fil = this.filCourant();
    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(e => {
      this.active = AppShellComponent.keyFor((e as NavigationEnd).urlAfterRedirects);
      this.fragment = (e as NavigationEnd).urlAfterRedirects.split('#')[1] ?? null;
      this.fil = this.filCourant();
      this.accountOpen = false;
      this.sheetOpen = false;
    });
  }

  get isAdmin(): boolean { return this.user?.role === 'ROLE_ADMIN'; }
  /** Responsable d'école : Paramètres et comptes de son organisation. */
  get isResponsable(): boolean { return this.user?.role === 'ROLE_ECOLE_ADMIN'; }
  /** Coach : barre latérale réduite (Mon espace, Mon profil, Déconnexion). */
  get isCoach(): boolean { return this.user?.role === 'ROLE_COACH'; }
  get canCreate(): boolean { return this.can('LISTES_GENERER') || this.can('LISTES_IMPORTER'); }
  get initiale(): string { return (this.user?.username ?? '?').trim().charAt(0).toUpperCase() || '?'; }
  get roleLabel(): string { return ROLE_LABELS[this.user?.role ?? ''] ?? (estRolePerso(this.user?.role) ? 'Rôle personnalisé' : 'Utilisateur'); }

  can(permission: string): boolean {
    return this.auth.can(permission, this.user);
  }

  /** « Nouveau » : générer si permis, sinon importer. */
  nouveau(): void {
    if (this.can('LISTES_GENERER')) void this.router.navigate(['/app/projets/nouveau']);
    else void this.router.navigate(['/app/projets/nouveau/import']);
  }

  logout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/authentification/login');
  }

  @HostListener('document:keydown.escape')
  closeAll(): void {
    this.accountOpen = false;
    this.sheetOpen = false;
  }

  /** Fil d'Ariane déclaré sur la route affichée (la plus profonde). */
  private filCourant(): Fil[] {
    let r = this.route;
    while (r.firstChild) r = r.firstChild;
    return (r.snapshot?.data?.['fil'] as Fil[] | undefined) ?? [];
  }

  /** Entrée du menu à marquer active selon l'adresse (en attendant les nouvelles adresses par écran). */
  static keyFor(url: string): NavKey {
    const path = url.split('?')[0];
    if (path === '/app' || path === '/app/' || path === '/app/accueil') return 'accueil';
    if (path.startsWith('/app/projets') || path.startsWith('/app/home') || path.startsWith('/app/liste-menu') || path.startsWith('/app/liste-select')
      || path.startsWith('/app/form-critere') || path.startsWith('/app/attendance')) return 'projets';
    if (path.startsWith('/app/donnees') || path.startsWith('/app/parametres')) return 'parametres';
    if (path.startsWith('/app/users') || path.startsWith('/app/utilisateurs') || path.startsWith('/app/form-user')) return 'utilisateurs';
    if (path.startsWith('/app/monitoring')) return 'monitoring';
    if (path.startsWith('/app/coach')) return 'coach';
    if (path.startsWith('/app/form-update') || path.startsWith('/app/profil')) return 'profil';
    return null;
  }
}
