import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AttendanceComponent } from './attendance.component';
import { AbsenceImplService } from '../../services/impl/absence.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { of, throwError } from 'rxjs';

describe('AttendanceComponent', () => {
  let component: AttendanceComponent;
  let fixture: ComponentFixture<AttendanceComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [AttendanceComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AttendanceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  function loadStudent(first = true, second = true): void {
    component.jour = 12;
    component.groupResponse = { status: 200, totalItems: 1, results: [{
      id: 1, libelle: 'Groupe 1', liste: 6, listeT: 'Import', note: 0,
      etudiants: [{ id: 10, matricule: 'TEST-10', nom: 'Doe', prenom: 'Jane', classe: 'L3', groupe: 1, emargement1: first, emargement2: second }]
    }] };
  }

  it('sends both boolean values when only one attendance checkbox changes', () => {
    loadStudent();
    const send = spyOn(TestBed.inject(AbsenceImplService), 'sendAbsences').and.returnValue(of({ status: 200 }));
    component.onAttendanceChange(10, 1, { target: { checked: false } } as unknown as Event);
    component.setAbsences();
    expect(send).toHaveBeenCalledWith({ jour: 12, absences: [{ id: 10, emargement1: false, emargement2: true }] });
    expect(component.attendanceForm).toEqual([]);
    expect(component.messageKind).toBe('success');
  });

  it('preserves an existing absence for the untouched attendance period', () => {
    loadStudent(true, false);
    component.onAttendanceChange(10, 1, { target: { checked: false } } as unknown as Event);
    expect(component.attendanceForm).toEqual([{ id: 10, emargement1: false, emargement2: false }]);
  });

  it('keeps changes after a failed request and allows retrying', () => {
    loadStudent();
    component.onAttendanceChange(10, 2, { target: { checked: false } } as unknown as Event);
    const send = spyOn(TestBed.inject(AbsenceImplService), 'sendAbsences').and.returnValue(throwError(() => ({ status: 422, error: { error: 'Émargement invalide' } })));
    component.setAbsences();
    expect(component.attendanceForm.length).toBe(1);
    expect(component.msg).toBe('Émargement invalide');
    expect(component.saving).toBeFalse();
    send.and.returnValue(of({ status: 200 }));
    component.setAbsences();
    expect(send.calls.mostRecent().args[0].absences[0]).toEqual({ id: 10, emargement1: true, emargement2: false });
    expect(component.attendanceForm.length).toBe(0);
  });

  it('does not submit stale attendance from another day in localStorage', () => {
    localStorage.setItem('attendanceForm', JSON.stringify([{ id: 99, emargement1: false, emargement2: false }]));
    const send = spyOn(TestBed.inject(AbsenceImplService), 'sendAbsences');
    component.setAbsences();
    expect(send).not.toHaveBeenCalled();
    expect(component.msg).toBe('Aucune modification à enregistrer.');
  });

  it('restores pending changes when returning to a group', () => {
    loadStudent();
    component.onAttendanceChange(10, 1, { target: { checked: false } } as unknown as Event);
    const original = structuredClone(component.groupResponse!);
    original.results[0].etudiants[0].emargement1 = true;
    spyOn(TestBed.inject(GroupeServiceImpl), 'findByJour').and.returnValue(of(original));
    component.refresh(12);
    expect(component.groupResponse!.results[0].etudiants[0].emargement1).toBeFalse();
  });
});
