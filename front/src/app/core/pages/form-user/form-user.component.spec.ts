import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FormUserComponent } from './form-user.component';
import { ApiService } from '../../services/api.service';
import { of, throwError } from 'rxjs';

describe('FormUserComponent', () => {
  let component: FormUserComponent;
  let fixture: ComponentFixture<FormUserComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [FormUserComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(FormUserComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('sends selected schools as a list and displays the created credentials', () => {
    const credentials = { username: 'local-test', initialPassword: 'temporary-password' };
    const send = spyOn(TestBed.inject(ApiService), 'sendNewUserToBack').and.returnValue(of({ data: credentials }));
    component.profileForm.setValue({ nom: 'Test', prenom: 'Local', email: 'local@example.test', profil: 'COACH', ecole: ['1', '2'] });
    component.onSubmit();
    expect(send.calls.mostRecent().args[0].ecole).toEqual(['1', '2']);
    expect(component.createdCredentials).toEqual(credentials);
    expect(component.error).toBeFalse();
  });

  it('shows the server validation error and preserves the form', () => {
    spyOn(TestBed.inject(ApiService), 'sendNewUserToBack').and.returnValue(throwError(() => ({ status: 409, error: { error: 'Cet email existe déjà' } })));
    component.profileForm.setValue({ nom: 'Test', prenom: 'Local', email: 'local@example.test', profil: 'ADMIN', ecole: [] });
    component.onSubmit();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Cet email existe déjà');
    expect(component.profileForm.value.email).toBe('local@example.test');
    expect(component.saving).toBeFalse();
  });
});
