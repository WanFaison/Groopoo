import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { AttendanceComponent } from './attendance.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { AbsenceImplService } from '../../services/impl/absence.service.impl';
import { NotifyService } from '../../services/notify.service';

const etd = (id: number, e1 = true, e2 = true) => ({ id, matricule: 'M' + id, nom: 'NOM' + id, prenom: 'P', classe: 'L2', groupe: 1, emargement1: e1, emargement2: e2 });

describe('AttendanceComponent', () => {
  let fixture: ComponentFixture<AttendanceComponent>;
  let c: AttendanceComponent;
  let send: jasmine.Spy;
  let findByJour: jasmine.Spy;
  let role = 'ROLE_ADMIN';

  async function creer(coachQuery: number | null = null) {
    localStorage.clear();
    localStorage.setItem('newListe', '6');
    await TestBed.configureTestingModule({
      providers: [...applicationTestProviders(), { provide: ActivatedRoute, useValue: { snapshot: {
        paramMap: convertToParamMap({ jour: '3' }), queryParamMap: convertToParamMap(coachQuery ? { coach: String(coachQuery) } : {}) } } }],
      imports: [AttendanceComponent],
    }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: role === 'ROLE_COACH' ? 8 : 1, username: 'u', role, ecole: [], ecoleT: [] });
    spyOn(TestBed.inject(AuthServiceImpl), 'can').and.returnValue(true);
    spyOn(TestBed.inject(ListeServiceImpl), 'findById').and.returnValue(of({ results: { id: 6, isComplet: false, isArchived: false } } as any));
    spyOn(TestBed.inject(JourServiceImpl), 'findJour').and.returnValue(of({ result: { id: 3, libelle: 'Journée 2', date: '2026-11-18',
      pointage: { moi: { pointee: false, le: null }, attendus: 2, faits: 1, pointes: [{ id: 7, nom: 'Awa DIOP', le: '', coach: true }] } } } as any));
    spyOn(TestBed.inject(CoachServiceImpl), 'findCoachsListe').and.returnValue(of({ results: [
      { id: 7, nom: 'DIOP', prenom: 'Awa', salles: [{ id: 1, libelle: '201' }], nbGroupes: 2 },
      { id: 8, nom: 'FALL', prenom: 'Modou', salles: [{ id: 2, libelle: '202' }], nbGroupes: 1 },
      { id: 9, nom: 'LIBRE', prenom: 'X', salles: [], nbGroupes: 0 }] } as any));
    findByJour = spyOn(TestBed.inject(GroupeServiceImpl), 'findByJour').and.returnValue(of({ results: [{ id: 1, libelle: 'G1', etudiants: [etd(10), etd(11, true, false)] }] } as any));
    send = spyOn(TestBed.inject(AbsenceImplService), 'sendAbsences').and.returnValue(of({}));
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(AttendanceComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => { localStorage.clear(); role = 'ROLE_ADMIN'; });

  it('lit la journée dans l’adresse et charge les groupes du coach demandé', async () => {
    await creer(8);
    expect(c.jour).toBe(3);
    expect(c.coach).toBe(8);
    expect(findByJour).toHaveBeenCalledWith(3, 8, 0, 200, 0);
    expect(c.coachs.map(x => x.id)).toEqual([7, 8]);
  });

  it('liste les coachs pointés et non pointés', async () => {
    await creer();
    expect(c.nbPointes).toBe(1);
    c.filtrePointage = 'non';
    expect(c.coachsFiltres.map(x => x.id)).toEqual([8]);
    c.filtrePointage = 'oui';
    expect(c.coachsFiltres.map(x => x.id)).toEqual([7]);
  });

  it('envoie les deux émargements même quand un seul change, et garde l’absence existante', async () => {
    await creer();
    const m = c.groupes[0].etudiants[1];
    c.marquer(m, 1, false);
    c.setAbsences();
    expect(send).toHaveBeenCalledWith({ jour: 3, absences: [{ id: 11, emargement1: false, emargement2: false }] });
    expect(c.attendanceForm.length).toBe(0);
  });

  it('« Tous présents » marque présents les membres affichés aux deux émargements', async () => {
    await creer();
    c.tousPresents();
    expect(c.attendanceForm).toEqual([{ id: 11, emargement1: true, emargement2: true }]);
    expect(c.nbAbsents).toBe(0);
  });

  it('garde les modifications après une erreur pour réessayer', async () => {
    await creer();
    send.and.returnValue(throwError(() => ({ status: 500 })));
    spyOn(TestBed.inject(NotifyService), 'error').and.resolveTo();
    c.marquer(c.groupes[0].etudiants[0], 2, false);
    c.setAbsences();
    expect(c.attendanceForm.length).toBe(1);
    expect(c.saving).toBeFalse();
  });

  it('un coach ne voit que ses groupes, sans la colonne des coachs', async () => {
    role = 'ROLE_COACH';
    await creer(7);
    expect(c.coach).toBe(8);
    expect(c.coachs.map(x => x.id)).toEqual([8]);
    expect(fixture.nativeElement.querySelector('.colonne-coachs')).toBeNull();
  });

  it('sans modification, enregistre l’appel affiché pour pointer le coach, puis relit le pointage', async () => {
    await creer(8);
    const findJour = TestBed.inject(JourServiceImpl).findJour as jasmine.Spy;
    expect(c.coachPointe).toBeFalse();
    expect(c.peutEnregistrer).toBeTrue();
    c.setAbsences();
    expect(send).toHaveBeenCalledWith({ jour: 3, absences: [{ id: 10, emargement1: true, emargement2: true }, { id: 11, emargement1: true, emargement2: false }] });
    expect(findJour).toHaveBeenCalledTimes(2);
  });

  it('coach déjà pointé et rien de modifié : rien à enregistrer', async () => {
    await creer(7);
    expect(c.coachPointe).toBeTrue();
    expect(c.peutEnregistrer).toBeFalse();
  });
});
