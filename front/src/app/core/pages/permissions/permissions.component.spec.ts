import { applicationTestProviders } from '../../../../testing/providers';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { PermissionsComponent } from './permissions.component';
import { PermissionServiceImpl } from '../../services/impl/permission.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { UserPermissions } from '../../models/permission.model';

describe('PermissionsComponent', () => {
  const coach: UserPermissions = {
    id: 7, username: 'coach', noms: 'Awa Diop', email: null, role: 'ROLE_COACH',
    admin: false, personnalise: false, permissions: ['ABSENCES', 'NOTES'],
  };
  let component: PermissionsComponent;
  let permissions: PermissionServiceImpl;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [PermissionsComponent] }).compileComponents();
    permissions = TestBed.inject(PermissionServiceImpl);
    spyOn(permissions, 'catalogue').and.returnValue(of({ status: 200, totalItems: 0, results: {
      permissions: [
        { code: 'ABSENCES', label: 'Faire l’appel', groupe: 'Journées' },
        { code: 'NOTES', label: 'Saisir les notes', groupe: 'Évaluation' },
        { code: 'COACHS_JURYS', label: 'Affecter les coachs', groupe: 'Groupes' },
      ],
      defaults: { ROLE_COACH: ['ABSENCES', 'NOTES'] },
    } }));
    spyOn(TestBed.inject(UserServiceImpl), 'findAllPg').and.returnValue(of({ status: 200, totalItems: 0, results: [] }));
    spyOn(permissions, 'findForUser').and.returnValue(of({ status: 200, totalItems: 1, results: coach }));
    spyOn(permissions, 'roles').and.returnValue(of({ status: 200, totalItems: 3, results: [
      { role: 'ROLE_ECOLE_ADMIN', personnalise: false, permissions: ['ABSENCES', 'NOTES', 'COACHS_JURYS'], origine: ['ABSENCES', 'NOTES', 'COACHS_JURYS'], exceptions: 0 },
      { role: 'ROLE_COACH', personnalise: false, permissions: ['ABSENCES', 'NOTES'], origine: ['ABSENCES', 'NOTES'], exceptions: 2 },
    ] }));
    const fixture = TestBed.createComponent(PermissionsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('groups the catalogue and loads the selected user’s rights', () => {
    expect(component.groupes.map(g => g.nom)).toEqual(['Journées', 'Évaluation', 'Groupes']);
    component.select({ id: 7 } as any);
    expect(component.checked.has('NOTES')).toBeTrue();
    expect(component.modifie).toBeFalse();
  });

  it('flags differences with the role and saves codes in catalogue order', () => {
    component.select({ id: 7 } as any);
    component.toggle('NOTES', false);
    component.toggle('COACHS_JURYS', true);
    expect(component.ecart('NOTES')).toBe('retrait');
    expect(component.ecart('COACHS_JURYS')).toBe('ajout');
    expect(component.ecart('ABSENCES')).toBeNull();
    const save = spyOn(permissions, 'save').and.returnValue(of({ message: 'ok', status: 200, data: { ...coach, personnalise: true, permissions: ['ABSENCES', 'COACHS_JURYS'] } }));
    component.save();
    expect(save).toHaveBeenCalledWith(7, ['ABSENCES', 'COACHS_JURYS']);
    expect(component.selected?.personnalise).toBeTrue();
  });

  it('restores role defaults by sending null', () => {
    component.select({ id: 7 } as any);
    const save = spyOn(permissions, 'save').and.returnValue(of({ message: 'ok', status: 200, data: coach }));
    component.resetToRole();
    expect(save).toHaveBeenCalledWith(7, null);
  });

  it('opens on the role view with the coach role selected', () => {
    expect(component.vue).toBe('role');
    expect(component.selectedRole?.role).toBe('ROLE_COACH');
    expect(component.roleChecked.has('NOTES')).toBeTrue();
  });

  it('saves rights for every account of a role and shows differences with the origin', () => {
    component.toggleRole('COACHS_JURYS', true);
    component.toggleRole('NOTES', false);
    expect(component.ecartRole('COACHS_JURYS')).toBe('ajout');
    expect(component.ecartRole('NOTES')).toBe('retrait');
    const save = spyOn(permissions, 'saveRole').and.returnValue(of({ message: 'ok', status: 200,
      data: { role: 'ROLE_COACH', personnalise: true, permissions: ['ABSENCES', 'COACHS_JURYS'], origine: ['ABSENCES', 'NOTES'], exceptions: 0 } }));
    component.saveRole();
    expect(save).toHaveBeenCalledWith('ROLE_COACH', ['ABSENCES', 'COACHS_JURYS']);
    expect(component.selectedRole?.personnalise).toBeTrue();
    expect(component.selectedRole?.exceptions).toBe(2, 'nombre d’exceptions conservé');
    expect(component.roleModifie).toBeFalse();
  });
});
