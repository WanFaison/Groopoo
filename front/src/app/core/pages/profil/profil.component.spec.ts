import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { ProfilComponent, forceMotDePasse } from './profil.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ApiService } from '../../services/api.service';
import { NotifyService } from '../../services/notify.service';

describe('ProfilComponent', () => {
  let fixture: ComponentFixture<ProfilComponent>;
  let c: ProfilComponent;
  let api: ApiService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [ProfilComponent] }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: 4, username: 'adiop', role: 'ROLE_COACH', ecole: [2], ecoleT: ['ISM'] });
    api = TestBed.inject(ApiService);
    spyOn(TestBed.inject(NotifyService), 'success');
    fixture = TestBed.createComponent(ProfilComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('mesure la force sur 4 segments avec 10 caractères minimum', () => {
    expect(forceMotDePasse('abc123').score).toBe(0);
    expect(forceMotDePasse('abcdefghij').label).toBe('Faible');
    expect(forceMotDePasse('Abcdefghij').label).toBe('Moyen');
    expect(forceMotDePasse('Abcdefgh1!').label).toBe('Bon');
    expect(forceMotDePasse('Abcdefgh1!xyzw').label).toBe('Excellent');
  });

  it('explique pourquoi on ne peut pas encore enregistrer', () => {
    expect(c.raison).toContain('Modifiez votre nom');
    c.nouveau = 'court';
    expect(c.raison).toContain('10 caractères');
    c.nouveau = 'Abcdefgh1!'; c.confirmation = 'autre';
    expect(c.raison).toContain('confirmation');
    c.confirmation = 'Abcdefgh1!';
    expect(c.raison).toBe('Saisissez votre mot de passe actuel.');
    c.actuel = 'ancien';
    expect(c.raison).toBe('');
  });

  it('enregistre puis déconnecte', () => {
    const send = spyOn(api, 'sendModifUserToBack').and.returnValue(of({ data: 0, message: 'Compte modifié' }));
    const logout = spyOn(TestBed.inject(AuthServiceImpl), 'logout');
    const nav = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    c.nouveau = c.confirmation = 'Abcdefgh1!'; c.actuel = 'ancien';
    c.enregistrer();
    expect(send).toHaveBeenCalledWith(4, { id: 4, username: 'adiop', pswd1: 'ancien', pswd2: 'Abcdefgh1!' });
    expect(logout).toHaveBeenCalled();
    expect(nav).toHaveBeenCalledWith(['/authentification/login']);
  });

  it('signale un mot de passe actuel incorrect', () => {
    spyOn(api, 'sendModifUserToBack').and.returnValue(throwError(() => ({ status: 400, error: { message: 'Mot de passe incorrect', data: 2 } })));
    c.username = 'awa.diop'; c.actuel = 'faux';
    c.enregistrer();
    expect(c.champ).toBe('actuel');
    expect(c.erreur).toBe('Mot de passe actuel incorrect.');
  });
});
