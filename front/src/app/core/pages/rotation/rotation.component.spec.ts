import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { RotationComponent } from './rotation.component';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { RotationService } from '../../services/rotation.service';

const membres = (n: number, g: string) => Array.from({ length: n }, (_, i) => ({ id: 100 + i, nom: 'NOM' + i, prenom: 'P', matricule: 'M' + i, sexe: 'F', classe: 'C' }));

describe('RotationComponent', () => {
  let fixture: ComponentFixture<RotationComponent>;
  let c: RotationComponent;
  let save: jasmine.Spy;

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('newListe', '6');
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [RotationComponent] }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: [], ecoleT: [] });
    spyOn(TestBed.inject(AuthServiceImpl), 'can').and.returnValue(true);
    spyOn(TestBed.inject(CoachServiceImpl), 'findCoachsListe').and.returnValue(of({ results: [
      { id: 7, nom: 'DIOP', prenom: 'Awa', salles: [{ id: 1, libelle: '201' }], nbGroupes: 2 },
      { id: 8, nom: 'LIBRE', prenom: 'X', salles: [], nbGroupes: 0 }] } as any));
    spyOn(TestBed.inject(JourServiceImpl), 'findAllListe').and.returnValue(of({ results: [{ id: 3, libelle: 'Journée 5', date: '2026-11-18' }] } as any));
    spyOn(TestBed.inject(GroupeServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 1, libelle: 'G1', etudiants: membres(16, 'G1') }] } as any));
    spyOn(TestBed.inject(RotationService), 'lister').and.returnValue(of({ results: [], totalItems: 0, status: 200 }));
    save = spyOn(TestBed.inject(RotationService), 'enregistrer').and.callFake(d => of({ message: 'ok', data: { coach: 'DIOP Awa', jour: 'Journée 5', seances: d.seances } as any }));
    fixture = TestBed.createComponent(RotationComponent);
    c = fixture.componentInstance;
  });

  it('propose seulement les coachs qui ont des groupes, et calcule une rotation sans répétition', fakeAsync(() => {
    fixture.detectChanges();
    tick(20);
    expect(c.coachs.map(x => x.id)).toEqual([7]);
    expect(c.jourLabel).toBe('Journée 5 (18-11-2026)');
    expect(c.membres.length).toBe(16);
    expect(c.planning?.seances.length).toBe(3);
    expect(c.planning?.repetitions).toBe(0);
  }));

  it('enregistre les identifiants des membres pour ce coach et cette journée', fakeAsync(() => {
    fixture.detectChanges();
    tick(20);
    c.separeA = 100; c.separeB = 101;
    c.enregistrer();
    const payload = save.calls.mostRecent().args[0];
    expect(payload).toEqual(jasmine.objectContaining({ liste: 6, coach: 7, jour: 3, parametres: { taille: 4, regle: 'strict', separes: [[100, 101]] } }));
    expect(payload.seances[0].flat().sort()).toEqual(membres(16, 'G1').map(m => m.id).sort());
  }));

  it('annonce la limite de la règle stricte', fakeAsync(() => {
    fixture.detectChanges();
    tick(20);
    c.taille = 4; c.nbSeances = 6;
    expect(c.maxStrict).toBe(5);
    expect(c.strictImpossible).toBeTrue();
  }));
});
