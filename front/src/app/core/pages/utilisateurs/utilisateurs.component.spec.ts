import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { UtilisateursComponent } from './utilisateurs.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { PermissionServiceImpl } from '../../services/impl/permission.service.impl';
import { NotifyService } from '../../services/notify.service';

describe('UtilisateursComponent', () => {
  let fixture: ComponentFixture<UtilisateursComponent>;
  let c: UtilisateursComponent;
  let users: UserServiceImpl;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [...applicationTestProviders(), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } }],
      imports: [UtilisateursComponent],
    }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: [], ecoleT: [] });
    spyOn(TestBed.inject(EcoleServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 2, libelle: 'ISM', isArchived: false }] } as any));
    spyOn(TestBed.inject(PermissionServiceImpl), 'roles').and.returnValue(of({ results: [{ role: 'ROLE_PERSO_4', libelle: 'Assistant', perso: true }] } as any));
    users = TestBed.inject(UserServiceImpl);
    spyOn(users, 'findAllPg').and.returnValue(of({ results: [
      { id: 9, username: 'adiop', noms: 'Awa Diop', email: 'awa@ism.sn', ecole: 2, ecoleT: ['ISM'], roles: ['ROLE_PERSO_4'] },
      { id: 1, username: 'wan', noms: 'Wan', email: '', ecole: 0, ecoleT: [], roles: ['ROLE_ADMIN'] },
    ], totalItems: 2, totalPages: 1 } as any));
    spyOn(TestBed.inject(NotifyService), 'success');
    fixture = TestBed.createComponent(UtilisateursComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('affiche le libellé des rôles personnalisés et des organisations', () => {
    const t = fixture.nativeElement.textContent as string;
    expect(t).toContain('Assistant');
    expect(t).toContain('ISM');
    expect(c.profils.map(p => p.libelle)).toContain('Assistant');
  });

  it('crée un compte avec un rôle personnalisé et montre les identifiants', () => {
    const add = spyOn(users, 'addUser').and.returnValue(of({ message: '', data: { username: 'mfall', initialPassword: 'p' } }));
    c.ajouter();
    c.fiche = { ...c.fiche!, nom: 'Fall', prenom: 'Modou', email: 'm@ism.sn', role: 'ROLE_PERSO_4', ecoles: [] };
    expect(c.ficheValide).toBeFalse();
    expect(c.raisonFiche).toContain('au moins une école');
    c.cocherEcole(2, true);
    c.enregistrer();
    expect(add).toHaveBeenCalledWith({ nom: 'Fall', prenom: 'Modou', email: 'm@ism.sn', telephone: '', profil: 'ROLE_PERSO_4', ecole: [2] });
    expect(c.identifiants?.username).toBe('mfall');
  });

  it('envoie le profil standard sous son nom court à la création', () => {
    const add = spyOn(users, 'addUser').and.returnValue(of({ message: '', data: { username: 'x', initialPassword: 'p' } }));
    c.ajouter();
    c.fiche = { ...c.fiche!, nom: 'A', prenom: 'B', email: 'a@b.sn', role: 'ROLE_VISITEUR', ecoles: [] };
    c.enregistrer();
    expect(add.calls.mostRecent().args[0].profil).toBe('VISITEUR');
  });

  it('modifie le profil d’un compte existant', () => {
    spyOn(users, 'findDetails').and.returnValue(of({ results: { id: 9, username: 'adiop', nom: 'Diop', prenom: 'Awa', email: 'awa@ism.sn', telephone: null, role: 'ROLE_PERSO_4', ecoles: [2] } } as any));
    const upd = spyOn(users, 'updateUser').and.returnValue(of({}));
    c.modifier(c.liste[0]);
    c.fiche!.role = 'ROLE_COACH';
    c.enregistrer();
    expect(upd).toHaveBeenCalledWith(jasmine.objectContaining({ id: 9, profil: 'ROLE_COACH', ecoles: [2] }));
  });

  it('archive avec « Annuler »', async () => {
    const modif = spyOn(users, 'modifUser').and.returnValue(of({}));
    spyOn(TestBed.inject(NotifyService), 'successUndo').and.resolveTo(true);
    c.ouvrir('archiver', c.liste[0]);
    c.basculerArchive();
    await fixture.whenStable();
    expect(modif.calls.allArgs()).toEqual([[9, 0], [9, 0]]);
  });
});
