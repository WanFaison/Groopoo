import { applicationTestProviders } from '../../../../testing/providers';
import { TestBed } from '@angular/core/testing';

import { AuthService } from '../auth.service';
import { AuthServiceImpl } from '../impl/auth.service.impl';

describe('AuthService', () => {
  let service: AuthServiceImpl;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: applicationTestProviders(),
    });
    service = TestBed.inject(AuthServiceImpl);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
  it('rejects expired tokens and clears the session', () => {
    const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 60 }));
    service.setToken(`header.${payload}.signature`);
    expect(service.isLoggedIn()).toBeFalse();
    expect(service.getToken()).toBeNull();
  });

  it('keeps an unexpired session', () => {
    const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 60 }));
    service.setToken(`header.${payload}.signature`);
    expect(service.isLoggedIn()).toBeTrue();
  });

  it('asks sessions opened before permissions existed to log in again', () => {
    const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 60 }));
    service.setToken(`header.${payload}.signature`);
    service.setUser({ id: 1, username: 'coach', role: 'ROLE_COACH', ecole: [], ecoleT: '' });
    expect(service.isLoggedIn()).toBeFalse();
  });

  it('grants every feature to admins and only granted ones to other accounts', () => {
    expect(service.can('NOTES', { id: 1, username: 'a', role: 'ROLE_ADMIN', ecole: [], ecoleT: '', permissions: [] })).toBeTrue();
    const coach = { id: 2, username: 'c', role: 'ROLE_COACH', ecole: [], ecoleT: '', permissions: ['ABSENCES'] };
    expect(service.can('ABSENCES', coach)).toBeTrue();
    expect(service.can('NOTES', coach)).toBeFalse();
  });

});
