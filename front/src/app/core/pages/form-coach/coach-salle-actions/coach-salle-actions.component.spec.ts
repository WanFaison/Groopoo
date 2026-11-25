import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../../../testing/providers';
import { CoachSalleActionsComponent } from './coach-salle-actions.component';
import { CoachServiceImpl } from '../../../services/impl/coach.service.impl';
import { GroupeServiceImpl } from '../../../services/impl/groupe.service.impl';
import { NotifyService } from '../../../services/notify.service';

describe('CoachSalleActionsComponent', () => {
  let fixture: ComponentFixture<CoachSalleActionsComponent>;
  let component: CoachSalleActionsComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [CoachSalleActionsComponent] }).compileComponents();
    fixture = TestBed.createComponent(CoachSalleActionsComponent);
    fixture.componentRef.setInput('liste', 16);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('replaces the coach of a room with a free coach, offering only coaches in place / free ones', () => {
    const coaches = TestBed.inject(CoachServiceImpl);
    spyOn(TestBed.inject(NotifyService), 'success');
    spyOn(coaches, 'findCoachsListe').and.returnValue(of({ status: 200, totalItems: 3, results: [
      { id: 1, nom: 'NDIAYE', prenom: 'Cheikh', salles: [{ id: 5, libelle: '201' }], nbGroupes: 5 },
      { id: 2, nom: 'DIOP', prenom: 'Awa', salles: [], nbGroupes: 0 },
      { id: 3, nom: 'FALL', prenom: 'Moussa', salles: [{ id: 6, libelle: '202' }], nbGroupes: 4 }] } as any));
    const replace = spyOn(coaches, 'remplacerCoach').and.returnValue(of({ message: '5 groupe(s) confiés à DIOP Awa, dans la même salle.', data: 5 }));
    component.ouvrir('changer');
    expect(component.coachsEnPlace.map(c => c.id)).toEqual([1, 3]);
    expect(component.coachsLibres.map(c => c.id)).toEqual([2]);
    component.replaceAncien = 1; component.replaceNouveau = 2;
    component.replaceCoach();
    expect(replace).toHaveBeenCalledWith(16, 1, 2);
  });

  it('adds a second coach to a room with the checked groups of that room', () => {
    const coaches = TestBed.inject(CoachServiceImpl);
    spyOn(TestBed.inject(NotifyService), 'success');
    spyOn(coaches, 'findCoachsListe').and.returnValue(of({ status: 200, totalItems: 2, results: [
      { id: 1, nom: 'NDINGA', prenom: 'Christ', salles: [{ id: 5, libelle: '201' }], nbGroupes: 6 },
      { id: 2, nom: 'DIOP', prenom: 'Awa', salles: [], nbGroupes: 0 }] } as any));
    const groups = TestBed.inject(GroupeServiceImpl);
    spyOn(groups, 'findAll').and.returnValue(of({ results: [1, 2, 3, 4, 5, 6].map(id => ({ id, libelle: 'G' + id, coach: 'NDINGA Christ' })) as any, totalItems: 6, status: 200 }));
    const add = spyOn(coaches, 'ajouterCoachSalle').and.returnValue(of({ message: 'ok', data: 3 }));
    component.ouvrir('ajouter');
    expect(component.sallesOccupees).toEqual([{ id: 5, libelle: '201', coachs: ['NDINGA Christ'], groupes: 6 }]);
    component.addRoom = 5; component.selectAddRoom();
    component.checkHalf();
    expect([...component.addChecked]).toEqual([4, 5, 6]);
    component.addCoach = 2;
    component.addCoachToRoom();
    expect(add).toHaveBeenCalledWith(16, 5, 2, [4, 5, 6]);
  });

  it('signale le changement pour que la page se recharge', () => {
    const coaches = TestBed.inject(CoachServiceImpl);
    spyOn(TestBed.inject(NotifyService), 'success');
    spyOn(coaches, 'findCoachsListe').and.returnValue(of({ status: 200, totalItems: 0, results: [] } as any));
    spyOn(coaches, 'remplacerCoach').and.returnValue(of({ message: 'ok', data: 1 }));
    const changed = jasmine.createSpy('changed');
    component.changed.subscribe(changed);
    component.ouvrir('changer');
    component.replaceAncien = 1; component.replaceNouveau = 2;
    component.replaceCoach();
    expect(changed).toHaveBeenCalled();
    expect(component.ouvert).toBeNull();
  });
});
