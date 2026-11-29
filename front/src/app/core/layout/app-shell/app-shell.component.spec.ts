import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AppShellComponent } from './app-shell.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { LogUser } from '../../models/user.model';

describe('AppShellComponent', () => {
  let fixture: ComponentFixture<AppShellComponent>;
  let user: LogUser;
  const auth = {
    getUser: () => user,
    can: (p: string, u?: LogUser) => (u?.permissions ?? []).includes(p) || u?.role === 'ROLE_ADMIN',
    logout: jasmine.createSpy('logout'),
  };

  function create(u: LogUser): HTMLElement {
    user = u;
    TestBed.configureTestingModule({
      imports: [AppShellComponent],
      providers: [
        provideRouter([]),
        { provide: AuthServiceImpl, useValue: auth },
        { provide: EcoleServiceImpl, useValue: { findById: () => of({ results: { libelle: 'ISM Dakar' } }) } },
      ],
    });
    fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const labels = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('.sidebar .side-link span')).map(s => s.textContent?.trim());

  it('montre Accueil, Projets et la section Administration à un administrateur', () => {
    const el = create({ id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: null, ecoleT: null });
    expect(labels(el)).toEqual(['Accueil', 'Projets', 'Paramètres', 'Utilisateurs & rôles', 'Monitoring']);
    expect(el.querySelector('.side-section')?.textContent).toContain('Administration');
    expect(el.querySelector('.account-card .avatar')?.textContent?.trim()).toBe('W');
    expect(el.querySelector('.account-card small')?.textContent).toContain('Administrateur');
  });

  it("coach : barre réduite (Mon espace, Mon profil, Déconnexion), sans Administration", () => {
    const el = create({ id: 2, username: 'coach', role: 'ROLE_COACH', ecole: null, ecoleT: null, permissions: ['NOTES'] });
    expect(labels(el)).toEqual(['Mon espace', 'Mon profil', 'Déconnexion']);
    expect(el.querySelector('.side-section')).toBeNull();
    expect(el.textContent).not.toContain('Importer des groupes existants');
    expect(el.querySelector('.bottom-new')).toBeNull();
  });

  it('propose « Nouveau » sur mobile à qui peut créer un projet', () => {
    const el = create({ id: 3, username: 'resp', role: 'ROLE_ECOLE_ADMIN', ecole: 4, ecoleT: null, permissions: ['LISTES_GENERER'] });
    expect(el.querySelector('.bottom-new')).not.toBeNull();
  });

  it('ouvre le menu du compte puis déconnecte', () => {
    const el = create({ id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: null, ecoleT: null });
    (el.querySelector('.account-card') as HTMLButtonElement).click();
    fixture.detectChanges();
    const items = Array.from(el.querySelectorAll('.account-menu [role=menuitem]')).map(i => i.textContent?.trim());
    expect(items).toEqual(['Mon profil', 'Voir l’espace coach (démonstration)', 'Déconnexion']);
    (el.querySelectorAll('.account-menu [role=menuitem]')[2] as HTMLButtonElement).click();
    expect(auth.logout).toHaveBeenCalled();
  });

  it("affiche le fil d'Ariane déclaré sur la route", async () => {
    user = { id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: null, ecoleT: null };
    TestBed.configureTestingModule({
      imports: [AppShellComponent],
      providers: [
        provideRouter([{ path: 'app', component: AppShellComponent, children: [
          { path: 'projets', children: [], data: { fil: [{ label: 'Accueil', lien: '/app/projets' }, { label: 'Projets' }] } },
        ] }]),
        { provide: AuthServiceImpl, useValue: auth },
        { provide: EcoleServiceImpl, useValue: { findById: () => of({ results: { libelle: '' } }) } },
      ],
    });
    const harness = await RouterTestingHarness.create('/app/projets');
    const el = harness.routeNativeElement as HTMLElement;
    const items = Array.from(el.querySelectorAll('.breadcrumb-bar li')).map(li => li.textContent?.trim());
    expect(items).toEqual(['Accueil', 'Projets']);
    expect(el.querySelector('.breadcrumb-bar a')?.getAttribute('href')).toBe('/app/projets');
    expect(el.querySelector('.breadcrumb-bar [aria-current=page]')?.textContent?.trim()).toBe('Projets');
  });

  it("marque l'entrée active selon l'adresse", () => {
    expect(AppShellComponent.keyFor('/app/projets/3/notes')).toBe('projets');
    expect(AppShellComponent.keyFor('/app/donnees')).toBe('parametres');
    expect(AppShellComponent.keyFor('/app/form-user')).toBe('utilisateurs');
    expect(AppShellComponent.keyFor('/app/coach')).toBe('coach');
    expect(AppShellComponent.keyFor('/app/monitoring')).toBe('monitoring');
    expect(AppShellComponent.keyFor('/app/not-found')).toBeNull();
  });
});
