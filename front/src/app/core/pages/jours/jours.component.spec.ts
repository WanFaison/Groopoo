import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { JoursComponent, dateFr, journeeAVerifier } from './jours.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { NotifyService } from '../../services/notify.service';
import { JourModel } from '../../models/jour.model';

const jour = (id: number, date: string, faits: number, attendus: number): JourModel =>
  ({ id, libelle: 'Journée ' + id, date, pointage: { moi: { pointee: false, le: null }, attendus, faits, pointes: [] } });

describe('JoursComponent', () => {
  let fixture: ComponentFixture<JoursComponent>;
  let c: JoursComponent;
  let jours: jasmine.SpyObj<JourServiceImpl>;

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('newListe', '6');
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [JoursComponent] }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: [], ecoleT: [] });
    spyOn(TestBed.inject(AuthServiceImpl), 'can').and.returnValue(true);
    spyOn(TestBed.inject(ListeServiceImpl), 'findById').and.returnValue(of({ results: { id: 6, libelle: 'GEW', isComplet: false, isArchived: false } } as any));
    const svc = TestBed.inject(JourServiceImpl);
    spyOn(svc, 'findAllListe').and.returnValue(of({ results: [jour(1, '2026-11-17', 48, 48), jour(2, '2026-11-18', 26, 48)], totalItems: 2, status: 200 }));
    spyOn(svc, 'addJour').and.returnValue(of({ data: 0, message: 'Jour ajouté avec succès' }));
    spyOn(svc, 'changerDate').and.returnValue(of({ data: 0, message: '' }));
    spyOn(svc, 'modifJr').and.returnValue(of({}));
    spyOn(TestBed.inject(NotifyService), 'success');
    jours = svc as jasmine.SpyObj<JourServiceImpl>;
    fixture = TestBed.createComponent(JoursComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('signale la journée passée où des coachs n’ont pas pointé', () => {
    expect(journeeAVerifier(c.jours, new Date('2026-11-25'))?.id).toBe(2);
    expect(journeeAVerifier([jour(9, '2026-12-01', 0, 48)], new Date('2026-11-25'))).toBeUndefined();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.alerte')?.textContent).toContain('22 coach(s) n’ont pas encore pointé');
  });

  it('affiche la barre de pointage « 26/48 coachs »', () => {
    expect(c.pct(c.jours[1])).toBe(54);
    expect(fixture.nativeElement.textContent).toContain('26/48 coachs');
  });

  it('ajoute une journée à la date choisie (le serveur la nomme)', () => {
    c.ouvrir('ajouter');
    c.date = '2026-11-26';
    c.ajouter();
    expect(jours.addJour).toHaveBeenCalledWith(6, { year: 2026, month: '11', day: '26' });
  });

  it('modifie la date et supprime une journée', () => {
    c.ouvrir('date', c.jours[1]);
    expect(c.date).toBe('2026-11-18');
    c.date = '2026-11-19';
    c.changerDate();
    expect(jours.changerDate).toHaveBeenCalledWith(2, '2026-11-19');
    c.ouvrir('supprimer', c.jours[0]);
    c.supprimer();
    expect(jours.modifJr).toHaveBeenCalledWith(1);
  });

  it('« Faire l’appel » ouvre l’émargement de la journée à son adresse', () => {
    const nav = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    c.faireAppel(c.jours[1]);
    expect(nav).toHaveBeenCalledWith(['/app/projets', 6, 'journees', 2]);
  });

  it('formate les dates', () => {
    expect(dateFr('2026-11-18')).toBe('18-11-2026');
  });
});
