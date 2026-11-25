import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LoginComponent } from './login.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { Subject, throwError } from 'rxjs';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [LoginComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('accepts a username as well as an email address', async () => {
    component.username = 'admin';
    component.password = 'passer';
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#username');
    const submit: HTMLButtonElement = fixture.nativeElement.querySelector('button[type="submit"]');
    expect(input.type).toBe('text');
    expect(submit.disabled).toBeFalse();
  });

  it('shows the password only when requested', () => {
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('.signin-password-toggle');
    toggle.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#password').type).toBe('text');
    expect(toggle.getAttribute('aria-label')).toBe('Masquer le mot de passe');
    toggle.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#password').type).toBe('password');
  });

  it('prevents duplicate login requests and releases the form after an error', () => {
    const request = new Subject<any>();
    const login = spyOn(TestBed.inject(AuthServiceImpl), 'login').and.returnValue(request);
    component.username = 'admin';
    component.password = 'passer';
    component.onLogin();
    component.onLogin();
    fixture.detectChanges();
    expect(login).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('button[type="submit"]').textContent).toContain('Connexion en cours');
    request.error({ status: 401 });
    fixture.detectChanges();
    expect(component.submitting).toBeFalse();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('invalide');
  });

  it('explains a server connection failure', () => {
    spyOn(TestBed.inject(AuthServiceImpl), 'login').and.returnValue(throwError(() => ({ status: 0 })));
    component.onLogin();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('injoignable');
    expect(component.submitting).toBeFalse();
  });
});
