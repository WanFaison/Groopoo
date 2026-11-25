import { applicationTestProviders } from '../../../../testing/providers';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MonitoringComponent } from './monitoring.component';
import { MonitoringServiceImpl } from '../../services/impl/monitoring.service.impl';

describe('MonitoringComponent', () => {
  let component: MonitoringComponent;
  let service: MonitoringServiceImpl;

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('logUser', JSON.stringify({ id: 1, username: 'admin', role: 'ROLE_ADMIN', ecole: [], ecoleT: '', permissions: [] }));
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [MonitoringComponent] }).compileComponents();
    service = TestBed.inject(MonitoringServiceImpl);
    spyOn(service, 'stats').and.returnValue(of({ status: 200, totalItems: 1, results: {
      compteurs: { total: 12, erreurs: 2, erreurs_serveur: 0, connexions: 4, connexions_echouees: 1, utilisateurs: 3, duree_moyenne: 85 },
      top: [{ action: 'Émargement', nombre: 6 }], conservationJours: 90 } }));
    spyOn(service, 'logs').and.returnValue(of({ status: 200, totalItems: 1, totalPages: 1, currentPage: 0, results: [
      { id: 1, date: '2026-11-17 20:49:13', utilisateur: 'awa', action: 'Connexion', methode: 'POST', chemin: '/api/login', statut: 401, duree: 120, ip: '127.0.0.1', message: 'Invalid credentials' }] }));
    const fixture = TestBed.createComponent(MonitoringComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows 24-hour counters and readable, non colour-only results', () => {
    expect(component.stats?.compteurs.erreurs).toBe(2);
    const row = component.logs!.results[0];
    expect(component.statusLabel(row.statut)).toBe('Refusé (identifiants)');
    expect(component.message(row)).toBe('Identifiants invalides');
    expect(component.compact(12900)).toContain('12,9');
  });

  it('filters errors from the error counter and resets filters', () => {
    component.showErrors();
    expect(service.logs).toHaveBeenCalledWith(0, 25, jasmine.objectContaining({ errors: true }));
    component.resetFilters();
    expect(component.filters.errors).toBeFalse();
  });
});
