import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { JoursComponent } from './jours.component';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { NotifyService } from '../../services/notify.service';
import { of } from 'rxjs';

describe('JoursComponent', () => {
  let component: JoursComponent;
  let fixture: ComponentFixture<JoursComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [JoursComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(JoursComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // Sans @angular/localize/init, la barre mois/année du calendrier ng-bootstrap ne s'affiche pas.
  it('shows the month and year selectors of the date picker', () => {
    const input = fixture.nativeElement.querySelector('#dateInput') as HTMLInputElement;
    expect(input).toBeTruthy();
    (fixture.nativeElement.querySelector('#dateInput + button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const selects = fixture.nativeElement.querySelectorAll('ngb-datepicker ngb-datepicker-navigation select');
    expect(selects.length).toBe(2);
  });

  it('records MY pointage only, without overwriting the other coaches', () => {
    const jours = TestBed.inject(JourServiceImpl);
    spyOn(TestBed.inject(NotifyService), 'success');
    const others = { nom: 'Mouhamet THIAM', le: '2026-11-17 21:10', coach: true };
    const set = spyOn(jours, 'setPointage').and.returnValues(
      of({ message: 'ok', data: { moi: { pointee: true, le: '2026-11-17 22:00' }, attendus: 27, faits: 2, pointes: [others, { nom: 'Yacine TRAORE', le: '2026-11-17 22:00', coach: true }] } }),
      of({ message: 'ok', data: { moi: { pointee: false, le: null }, attendus: 27, faits: 1, pointes: [others] } }));
    const day: any = { id: 3, libelle: 'Journée 1', date: '2026-11-05', pointage: { moi: { pointee: false, le: null }, attendus: 27, faits: 1, pointes: [others] } };
    component.togglePointage(day);
    expect(set).toHaveBeenCalledWith(3, true);
    expect(day.pointage.moi.pointee).toBeTrue();
    expect(day.pointage.faits).toBe(2);
    component.togglePointage(day);
    expect(set).toHaveBeenCalledWith(3, false);
    expect(day.pointage.pointes.map((p: any) => p.nom)).toEqual(['Mouhamet THIAM'], 'le pointage de THIAM reste');
  });
});
