import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ProfilesComponent } from './profiles.component';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { of, throwError, Subject } from 'rxjs';

describe('ProfilesComponent', () => {
  let component: ProfilesComponent;
  let fixture: ComponentFixture<ProfilesComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [ProfilesComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ProfilesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
  const user = {line: 2, nom: 'Doe', prenom: 'Jane', email: 'jane@example.test', profil: 'COACH', organisations: '1', telephone: ''};
  const credentials = {...user, username: 'jdoe', initialPassword: 'generated-secret'};
  it('previews the users before importing and offers credentials after success', () => {
    component.importOpen = true; component.importRows = [user]; fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('section').textContent).toContain('jane@example.test');
    const save = spyOn(TestBed.inject(UserServiceImpl), 'importUsers').and.returnValue(of({message: 'OK', data: [credentials]}));
    spyOn(component, 'refresh');
    component.importUsers(); fixture.detectChanges();
    expect(save).toHaveBeenCalledWith([user]); expect(component.importRows).toEqual([]);
    expect(component.importedCredentials[0].username).toBe('jdoe');
    expect(fixture.nativeElement.textContent).toContain('Télécharger les identifiants');
    expect(fixture.nativeElement.textContent).not.toContain('generated-secret');
  });
  it('preserves the file preview when the server rejects a duplicate email', () => {
    component.importRows = [user];
    spyOn(TestBed.inject(UserServiceImpl), 'importUsers').and.returnValue(throwError(() => ({error: {error: 'Ligne 2 : cet email existe déjà.'}})));
    component.importUsers();
    expect(component.importError).toContain('cet email existe déjà'); expect(component.importRows).toEqual([user]);
    expect(component.importedCredentials).toEqual([]); expect(component.importSaving).toBeFalse();
  });
  it('explains a server interruption instead of showing a JSON parsing error', () => {
    component.importRows = [user];
    const parseFailure = {status: 200, error: {error: new SyntaxError("Unexpected token '<', \"<br /> <b>\"... is not valid JSON"), text: '<br /> <b>Fatal error</b>'}};
    spyOn(TestBed.inject(UserServiceImpl), 'importUsers').and.returnValue(throwError(() => parseFailure));
    component.importUsers();
    expect(component.importError).toContain('Le serveur a interrompu l’import');
    expect(component.importError).not.toContain('Unexpected token');
    expect(component.importRows).toEqual([user]);
  });
  it('moves a user to other organisations and refreshes the list', () => {
    const users = TestBed.inject(UserServiceImpl);
    spyOn(users, 'findDetails').and.returnValue(of({status: 200, totalItems: 1, results: {id: 9, username: 'cndinga', nom: 'NDINGA', prenom: 'Christ', email: 'c@example.test', telephone: '', role: 'ROLE_COACH', ecoles: [5]}}));
    const update = spyOn(users, 'updateUser').and.returnValue(of({message: 'ok'}));
    spyOn(component, 'filter');
    component.openEdit({id: 9} as any);
    component.toggleEditEcole(5, false);
    component.toggleEditEcole(6, true);
    component.saveEdit();
    expect(update).toHaveBeenCalledWith({id: 9, nom: 'NDINGA', prenom: 'Christ', email: 'c@example.test', telephone: '', ecoles: [6]});
    expect(component.filter).toHaveBeenCalled();
    expect(component.editSuccess).toContain('enregistrées');
  });
  it('requires an organisation for a coach and explains an email conflict', () => {
    const users = TestBed.inject(UserServiceImpl);
    spyOn(users, 'findDetails').and.returnValue(of({status: 200, totalItems: 1, results: {id: 9, username: 'c', nom: 'N', prenom: 'P', email: 'c@example.test', telephone: '', role: 'ROLE_COACH', ecoles: [5]}}));
    const update = spyOn(users, 'updateUser').and.returnValue(throwError(() => ({status: 409, error: {error: 'Cet email est déjà utilisé par un autre compte'}})));
    component.openEdit({id: 9} as any);
    component.toggleEditEcole(5, false);
    component.saveEdit();
    expect(update).not.toHaveBeenCalled();
    expect(component.editError).toContain('au moins une organisation');
    component.toggleEditEcole(6, true);
    component.saveEdit();
    expect(component.editError).toContain('déjà utilisé par un autre compte');
  });
  it('prevents duplicate submissions while accounts are being created', () => {
    component.importRows = [user]; const response = new Subject<any>();
    const save = spyOn(TestBed.inject(UserServiceImpl), 'importUsers').and.returnValue(response);
    spyOn(component, 'refresh'); component.importUsers(); component.importUsers();
    expect(save).toHaveBeenCalledTimes(1); expect(component.importSaving).toBeTrue();
    response.next({data: [credentials]}); response.complete(); expect(component.importSaving).toBeFalse();
  });
  it('downloads the users template', () => {
    const file = new Blob(['test']); const download = spyOn<any>(component, 'downloadBlob');
    spyOn(TestBed.inject(UserServiceImpl), 'getImportTemplate').and.returnValue(of(file));
    component.downloadUserTemplate(); expect(download).toHaveBeenCalledWith(file, 'Groopoo_modele_utilisateurs.xlsx');
    expect(component.templateLoading).toBeFalse();
  });

  it('refreshes the organisation choices after an import creates a new organisation', () => {
    component.importRows = [{...user, organisations: 'Nouvelle école'}];
    spyOn(TestBed.inject(UserServiceImpl), 'importUsers').and.returnValue(of({message: 'OK', data: [credentials]}));
    spyOn(component, 'refresh');
    const refreshSchools = spyOn(TestBed.inject(EcoleServiceImpl), 'findAll').and.returnValue(of({results: [{id: 9, libelle: 'Nouvelle école', isArchived: false}], totalItems: 1, status: 200}));
    component.importUsers();
    expect(refreshSchools).toHaveBeenCalled();
    expect(component.ecoleResponse!.results[0].libelle).toBe('Nouvelle école');
  });

  const resetUser = {id: 5, username: 'ETALL', email: 'tall@example.test', noms: 'TALL Amadou', roles: [] as [], ecole: 1, ecoleT: 'ISM'};
  it('requires confirmation before resetting and then shows the generated password', () => {
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({role: 'ROLE_ADMIN'} as any);
    const reset=spyOn(TestBed.inject(UserServiceImpl),'resetPassword').and.returnValue(of({data:{username:'ETALL',email:'tall@example.test',initialPassword:'new-generated-password'}}));
    component.openPasswordReset(resetUser); expect(reset).not.toHaveBeenCalled();
    component.resetPassword(); fixture.detectChanges();
    expect(reset).toHaveBeenCalledOnceWith(5);
    expect(fixture.nativeElement.querySelector('#resetPasswordModal').textContent).toContain('new-generated-password');
    component.resetPassword(); expect(reset).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('resetResult')).toBeNull();
    component.closePasswordReset(); expect(component.resetResult).toBeUndefined();
  });
  it('does not let a school manager request a password reset', () => {
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({role: 'ROLE_ECOLE_ADMIN'} as any);
    const reset=spyOn(TestBed.inject(UserServiceImpl),'resetPassword');
    component.openPasswordReset(resetUser); component.resetPassword();
    expect(reset).not.toHaveBeenCalled(); expect(component.resetTarget).toBeUndefined();
  });
  it('retains the target and displays the error when resetting fails', () => {
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({role: 'ROLE_ADMIN'} as any);
    spyOn(TestBed.inject(UserServiceImpl),'resetPassword').and.returnValue(throwError(()=>({error:{error:'Compte indisponible'}})));
    component.openPasswordReset(resetUser); component.resetPassword();
    expect(component.resetError).toBe('Compte indisponible'); expect(component.resetTarget!.id).toBe(5);
    expect(component.resetResult).toBeUndefined(); expect(component.resetBusy).toBeFalse();
  });

});
