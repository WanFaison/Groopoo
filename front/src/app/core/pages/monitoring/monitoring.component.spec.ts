import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MonitoringComponent } from './monitoring.component';
import { MonitoringServiceImpl } from '../../services/impl/monitoring.service.impl';
import { NotifyService } from '../../services/notify.service';

describe('MonitoringComponent', () => {
  let component: MonitoringComponent;
  let fixture: ComponentFixture<MonitoringComponent>;
  let service: MonitoringServiceImpl;

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('logUser', JSON.stringify({ id: 1, username: 'admin', role: 'ROLE_ADMIN', ecole: [], ecoleT: '', permissions: [] }));
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [MonitoringComponent] }).compileComponents();
    service = TestBed.inject(MonitoringServiceImpl);
    spyOn(service, 'stats').and.returnValue(of({ status: 200, totalItems: 1, results: {
      compteurs: { total: 12, erreurs: 2, erreurs_serveur: 0, connexions: 4, connexions_echouees: 1, utilisateurs: 3, duree_moyenne: 85, projets: 2 },
      top: [], conservationJours: 90 } }));
    spyOn(service, 'actions').and.returnValue(of({ status: 200, results: [{ route: 'app_mark_absence', label: 'Émargement' }] } as any));
    spyOn(service, 'logs').and.returnValue(of({ status: 200, totalItems: 1, totalPages: 1, currentPage: 0, results: [
      { id: 1, date: '2026-11-17 20:49:13', utilisateur: 'awa', action: 'Connexion', methode: 'POST', chemin: '/api/login', statut: 401, duree: 120, ip: '127.0.0.1', message: 'Invalid credentials', projet: null },
      { id: 2, date: '2026-11-17 21:00:00', utilisateur: 'wan', action: 'Émargement', methode: 'POST', chemin: '/api/mark-absence', statut: 200, duree: 80, ip: null, message: null, projet: 'GEW 2026-2027' }] }));
    fixture = TestBed.createComponent(MonitoringComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('affiche les indicateurs de la période, dont les projets concernés', () => {
    const t = fixture.nativeElement.textContent as string;
    expect(t).toContain('Actions 24 h');
    expect(t).toContain('Erreurs 24 h');
    expect(t).toContain('Projets concernés');
    expect(t).toContain('GEW 2026-2027');
    expect(component.statusLabel(401)).toBe('Refusé (identifiants)');
    expect(component.compact(12900)).toContain('12,9');
  });

  it('change de période et recharge indicateurs et journal', () => {
    component.choisirPeriode('7j');
    expect(service.stats).toHaveBeenCalledWith('7j');
    expect(service.logs).toHaveBeenCalledWith(0, 25, jasmine.objectContaining({ periode: '7j' }));
    expect(component.periodeCourte).toBe('7 j');
  });

  it('filtre les erreurs depuis l’indicateur et efface les filtres', () => {
    component.showErrors();
    expect(service.logs).toHaveBeenCalledWith(0, 25, jasmine.objectContaining({ statut: 'erreur' }));
    component.filters.route = 'app_mark_absence';
    component.resetFilters();
    expect(component.filters).toEqual({ periode: '24h', route: '', statut: '', q: '' });
  });

  it('montre le détail traduit et le copie', async () => {
    const row = component.logs!.results[0];
    component.detail = row;
    fixture.detectChanges();
    expect(component.texteDetail(row)).toContain('Message : Identifiants invalides');
    const write = jasmine.createSpy('writeText').and.resolveTo();
    spyOnProperty(navigator, 'clipboard').and.returnValue({ writeText: write } as any);
    spyOn(TestBed.inject(NotifyService), 'success');
    component.copier();
    await fixture.whenStable();
    expect(write).toHaveBeenCalledWith(jasmine.stringContaining('Utilisateur : awa'));
  });

  it('exporte le journal avec les filtres', () => {
    const exp = spyOn(service, 'export').and.returnValue(of(new Blob(['x'])));
    component.filters.statut = 'erreur';
    component.exporter();
    expect(exp).toHaveBeenCalledWith(jasmine.objectContaining({ statut: 'erreur', periode: '24h' }));
  });
});
