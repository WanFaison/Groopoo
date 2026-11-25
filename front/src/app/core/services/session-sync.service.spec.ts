import { TestBed } from '@angular/core/testing';
import { applicationTestProviders } from '../../../testing/providers';
import { SessionSyncService } from './session-sync.service';
import { NotifyService } from './notify.service';
import { AuthServiceImpl } from './impl/auth.service.impl';
import { of } from 'rxjs';

describe('SessionSyncService', () => {
  const user = (username: string) => JSON.stringify({ id: 1, username, role: 'ROLE_COACH', ecole: [], ecoleT: '', permissions: [] });
  let sync: SessionSyncService;
  let notify: NotifyService;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('logUser', user('YTRAORE'));
    TestBed.configureTestingModule({ providers: applicationTestProviders() });
    sync = TestBed.inject(SessionSyncService);
    notify = TestBed.inject(NotifyService);
    spyOn(sync, 'reload');
    sync.start();
  });

  it('warns and reloads when another tab logs in with another account', async () => {
    const warning = spyOn(notify, 'warning').and.resolveTo();
    sync.onStorage({ key: 'logUser', newValue: user('MTHIAM') });
    await Promise.resolve();
    expect(warning).toHaveBeenCalledWith('Compte changé dans un autre onglet', jasmine.stringMatching('MTHIAM'));
    await Promise.resolve();
    expect(sync.reload).toHaveBeenCalled();
  });

  it('ignores the same account and unrelated keys', () => {
    const warning = spyOn(notify, 'warning').and.resolveTo();
    sync.onStorage({ key: 'logUser', newValue: user('YTRAORE') });
    sync.onStorage({ key: 'newListe', newValue: '4' });
    expect(warning).not.toHaveBeenCalled();
  });

  it('tells the user when another tab logged out', () => {
    const info = spyOn(notify, 'info').and.resolveTo();
    localStorage.clear();
    sync.onStorage({ key: null, newValue: null });
    expect(info).toHaveBeenCalledWith('Session fermée', jasmine.any(String));
  });

  it('applies permissions changed by the administrator without a new login', async () => {
    const auth = TestBed.inject(AuthServiceImpl);
    spyOn(auth, 'isLoggedIn').and.returnValue(true);
    spyOn(auth, 'fetchMyPermissions').and.returnValue(of({ status: 200, totalItems: 1, results: { username: 'YTRAORE', role: 'ROLE_COACH', permissions: ['ABSENCES', 'ETUDIANTS_TRANSFERER'] } }));
    const info = spyOn(notify, 'info').and.resolveTo();
    sync.refreshPermissions();
    expect(auth.getUser().permissions).toEqual(['ABSENCES', 'ETUDIANTS_TRANSFERER']);
    expect(info).toHaveBeenCalled();
    await Promise.resolve(); await Promise.resolve();
    expect(sync.reload).toHaveBeenCalled();
  });

  it('does nothing when permissions did not change', () => {
    const auth = TestBed.inject(AuthServiceImpl);
    spyOn(auth, 'isLoggedIn').and.returnValue(true);
    spyOn(auth, 'fetchMyPermissions').and.returnValue(of({ status: 200, totalItems: 1, results: { username: 'YTRAORE', role: 'ROLE_COACH', permissions: [] } }));
    const info = spyOn(notify, 'info').and.resolveTo();
    sync.refreshPermissions();
    expect(info).not.toHaveBeenCalled();
  });
});
