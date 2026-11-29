import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { RolesComponent } from './roles.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { PermissionServiceImpl } from '../../services/impl/permission.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { NotifyService } from '../../services/notify.service';
import { RolePermissions } from '../../models/permission.model';

const role = (r: Partial<RolePermissions>): RolePermissions => ({
  role: 'ROLE_COACH', libelle: 'Coach', perso: false, utilisateurs: 3, personnalise: false,
  permissions: ['NOTES'], origine: ['NOTES'], exceptions: 0, ...r,
});

describe('RolesComponent', () => {
  let fixture: ComponentFixture<RolesComponent>;
  let c: RolesComponent;
  let perms: PermissionServiceImpl;
  let query: Record<string, string>;

  async function creer(q: Record<string, string> = {}) {
    query = q;
    await TestBed.configureTestingModule({
      providers: [...applicationTestProviders(), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } }],
      imports: [RolesComponent],
    }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: [], ecoleT: [] });
    perms = TestBed.inject(PermissionServiceImpl);
    spyOn(perms, 'catalogue').and.returnValue(of({ results: { permissions: [
      { code: 'NOTES', label: 'Saisir les notes', groupe: 'Évaluation' },
      { code: 'LISTES_GENERER', label: 'Générer des groupes', groupe: 'Projets' },
    ], defaults: { ROLE_COACH: ['NOTES'] } } } as any));
    spyOn(perms, 'roles').and.returnValue(of({ results: [role({}), role({ role: 'ROLE_PERSO_4', libelle: 'Assistant', perso: true, utilisateurs: 0, permissions: [], origine: [] })] } as any));
    spyOn(TestBed.inject(UserServiceImpl), 'findAllPg').and.returnValue(of({ results: [{ id: 9, username: 'adiop', noms: 'Awa Diop', email: '', ecole: 0, ecoleT: '', roles: ['ROLE_COACH'] }] } as any));
    spyOn(TestBed.inject(NotifyService), 'success');
    fixture = TestBed.createComponent(RolesComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('range les familles dans l’ordre de la spécification et sélectionne Coach', async () => {
    await creer();
    expect(c.familles.map(f => f.nom)).toEqual(['Projets', 'Évaluation']);
    expect(c.role?.role).toBe('ROLE_COACH');
    expect(fixture.nativeElement.textContent).toContain('Les administrateurs ont toujours toutes les fonctionnalités.');
  });

  it('enregistre les cases du rôle et signale l’écart à l’origine', async () => {
    await creer();
    const save = spyOn(perms, 'saveRole').and.returnValue(of({ data: role({ permissions: ['NOTES', 'LISTES_GENERER'], personnalise: true }) } as any));
    c.cocher('LISTES_GENERER', true);
    expect(c.ecart('LISTES_GENERER')).toBe('ajout');
    expect(c.roleModifie).toBeTrue();
    c.enregistrerRole();
    expect(save).toHaveBeenCalledWith('ROLE_COACH', ['NOTES', 'LISTES_GENERER']);
    expect(c.role?.personnalise).toBeTrue();
  });

  it('Nouveau rôle : nom obligatoire, puis le rôle est sélectionné avec le badge Nouveau', async () => {
    await creer();
    c.ouvrirNouveau();
    expect(c.raisonNouveau).toBe('Saisissez d’abord un nom de rôle.');
    const creerRole = spyOn(perms, 'creerRole').and.returnValue(of({ data: role({ role: 'ROLE_PERSO_5', libelle: 'Tuteur', perso: true, utilisateurs: 0 }) } as any));
    c.nom = ' Tuteur '; c.modele = 'ROLE_COACH';
    c.creer();
    expect(creerRole).toHaveBeenCalledWith('Tuteur', '', 'ROLE_COACH');
    expect(c.role?.role).toBe('ROLE_PERSO_5');
    expect(c.nouveaux.has('ROLE_PERSO_5')).toBeTrue();
    expect(TestBed.inject(NotifyService).success).toHaveBeenCalledWith('Rôle « Tuteur » créé : ajustez ses droits puis enregistrez.');
  });

  it('ne supprime pas un rôle attribué', async () => {
    await creer();
    const del = spyOn(perms, 'supprimerRole').and.returnValue(of({} as any));
    c.ouvrirSuppression(role({ role: 'ROLE_PERSO_4', libelle: 'Assistant', perso: true, utilisateurs: 2 }));
    c.supprimer();
    expect(del).not.toHaveBeenCalled();
    c.ouvrirSuppression(c.roles[1]);
    c.supprimer();
    expect(del).toHaveBeenCalledWith('ROLE_PERSO_4');
    expect(c.roles.length).toBe(1);
  });

  it('ouvre directement les exceptions d’un utilisateur (?user=)', async () => {
    await creer({ user: '9' });
    expect(c.vue).toBe('user');
  });
});
