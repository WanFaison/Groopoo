import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { FormCoachComponent } from './form-coach.component';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { SalleServiceImpl } from '../../services/impl/salle.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { readAssignmentDraft, writeAssignmentDraft } from '../../services/drafts/assignment-draft';
import { NotifyService } from '../../services/notify.service';

describe('FormCoachComponent direct coach-room assignment', () => {
  let fixture: ComponentFixture<FormCoachComponent>;
  let component: FormCoachComponent;
  let assign: jasmine.Spy;
  const room = (id: number) => ({id, libelle: String(200 + id), etage: 'Étage 1', ecole: 'ISM'});
  const coach = (id: number) => ({id, nom: 'Coach', prenom: String(id), salles: [{id, libelle: String(200 + id)}]});
  const create = () => {
    fixture = TestBed.createComponent(FormCoachComponent); component = fixture.componentInstance; fixture.detectChanges(); spyOn(component, 'changeState');
  };
  beforeEach(async () => {
    localStorage.clear(); localStorage.setItem('newListe', '6');
    await TestBed.configureTestingModule({providers: applicationTestProviders(), imports: [FormCoachComponent]}).compileComponents();
    spyOn(TestBed.inject(ListeServiceImpl), 'findById').and.returnValue(of({results: {id: 6, ecoleId: 3, isComplet: false, isArchived: false}} as any));
    spyOn(TestBed.inject(CoachServiceImpl), 'findAllPg').and.returnValue(of({results: [coach(1), coach(2)], totalPages: 2, currentPage: 0} as any));
    spyOn(TestBed.inject(CoachServiceImpl), 'findByListe').and.returnValue(of({results: [coach(1)]} as any));
    spyOn(TestBed.inject(SalleServiceImpl), 'findByEcole').and.returnValue(of({results: [room(1), room(2), room(3)]} as any));
    assign = spyOn(TestBed.inject(CoachServiceImpl), 'assignCoaches').and.returnValue(of({data: 0}));
    create();
  });
  afterEach(() => localStorage.clear());
  it('shows one row per coach: selection, coach, room, groups, assignment', () => {
    expect(fixture.nativeElement.textContent).not.toContain('Choisir les salles');
    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector('.col-coach').textContent.trim()).toBe('Coach 1');
    expect(rows[0].querySelector('select')).toBeTruthy();
    expect(rows[0].querySelector('.col-aff').textContent.trim()).toBe('Complète');
    expect(rows[1].querySelector('.col-aff').textContent.trim()).toBe('—');
    expect(component.roomFor(1)).toBe(1);
    expect(component.checkValidForm()).toBeTrue();
  });
  it('sends the explicit coach-room pairs, independently of selection order', () => {
    component.onFormChange(2, 'Coach 2', {target: {checked: true}} as any);
    component.onRoomChange(2, 3); component.onRoomChange(1, 2);
    component.assignCoaches();
    expect(assign).toHaveBeenCalledWith({liste: 6, coachs: [{id: 1, salleId: 2}, {id: 2, salleId: 3}]});
    expect(readAssignmentDraft('coachForm', 6)).toBeNull();
    expect(component.changeState).toHaveBeenCalledWith(5);
  });
  it('requires one available room for every selected coach', () => {
    component.onFormChange(2, 'Coach 2', {target: {checked: true}} as any);
    expect(component.checkValidForm()).toBeFalse(); component.assignCoaches(); expect(assign).not.toHaveBeenCalled();
    component.onRoomChange(2, 2); expect(component.checkValidForm()).toBeTrue();
    component.onRoomChange(2, null); expect(component.checkValidForm()).toBeFalse();
  });
  it('prevents assigning the same room to two selected coaches', () => {
    component.onFormChange(2, 'Coach 2', {target: {checked: true}} as any);
    expect(component.roomTaken(1, 2)).toBeTrue(); component.onRoomChange(2, 1);
    expect(component.roomFor(2)).toBeNull();
    component.onFormChange(1, 'Coach 1', {target: {checked: false}} as any);
    component.onRoomChange(2, 1); expect(component.roomFor(2)).toBe(1);
    component.onFormChange(1, 'Coach 1', {target: {checked: true}} as any);
    expect(component.roomFor(1)).toBeNull();
  });
  it('keeps choices across searching, pagination, and returning to the page', () => {
    component.onRoomChange(1, 3); component.keyword = 'Coach'; component.filter(); component.paginate(1);
    expect(component.roomFor(1)).toBe(3); fixture.destroy(); create();
    expect(component.roomFor(1)).toBe(3); expect(component.checkAdded(1)).toBeTrue();
  });
  it('keeps the draft when saving fails', () => {
    assign.and.returnValue(throwError(() => ({error: {error: 'Serveur indisponible'}})));
    component.onRoomChange(1, 3); component.assignCoaches();
    expect(component.msg).toBe('Serveur indisponible'); expect(component.saving).toBeFalse();
    expect(readAssignmentDraft<any>('coachForm', 6)![0].salleId).toBe(3);
  });
  it('does not restore deselected coaches from the server over an empty draft', () => {
    writeAssignmentDraft('coachForm', 6, []); component.ngOnInit();
    expect(component.selectedCoachCount).toBe(0);
  });
  it('blocks assignments on a locked list', () => {
    component.listeResponse!.results.isComplet = true;
    component.onRoomChange(1, 2); component.assignCoaches();
    expect(component.roomFor(1)).toBe(1); expect(assign).not.toHaveBeenCalled();
  });
  it('flags legacy duplicate rooms as incomplete assignments', () => {
    component.coachForm.push({id: 2, nom: 'Coach 2', add: true, salleId: 1});
    expect(component.selectedRoomCount).toBe(0); expect(component.checkValidForm()).toBeFalse();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('2 coach(s) sans salle : choisissez une salle ou tirez-les au hasard.');
    expect(component.affectation(1)).toBe('sans-salle');
    expect(component.affectation(2)).toBe('sans-salle');
  });


  it('selects every coach of the school, then each can be unchecked', () => {
    spyOn(TestBed.inject(NotifyService), 'success');
    spyOn(TestBed.inject(CoachServiceImpl), 'findAllByEcole').and.returnValue(of({results: [coach(1), coach(2), coach(3)]} as any));
    component.selectAll();
    expect(component.selectedCoachCount).toBe(3);
    component.onFormChange(2, 'Coach 2', {target: {checked: false}} as any);
    expect(component.selectedCoaches.map(c => c.id)).toEqual([1, 3]);
  });

  it('gives each selected coach a different random room, and refuses when rooms are missing', async () => {
    spyOn(TestBed.inject(NotifyService), 'success');
    spyOn(TestBed.inject(NotifyService), 'confirm').and.resolveTo(true);
    spyOn(TestBed.inject(CoachServiceImpl), 'findAllByEcole').and.returnValue(of({results: [coach(1), coach(2), coach(3)]} as any));
    component.selectAll();
    await component.randomRooms();
    const rooms = component.selectedCoaches.map(c => c.salleId);
    expect(rooms.every(id => [1, 2, 3].includes(id as number))).toBeTrue();
    expect(new Set(rooms).size).toBe(3, 'salles toutes différentes');
    expect(component.checkValidForm()).toBeTrue();
    component.rooms = [room(1), room(2)];
    await component.randomRooms();
    expect(component.msg).toContain('Pas assez de salles');
  });

  it('distributes the groups randomly between the pairs after confirmation', async () => {
    spyOn(TestBed.inject(NotifyService), 'confirm').and.resolveTo(true);
    component.coachForm = [{id: 1, nom: 'Coach 1', add: true, salleId: 1}];
    await component.assignCoaches(true);
    expect(assign).toHaveBeenCalledWith({liste: 6, aleatoire: true, coachs: [{id: 1, salleId: 1}]});
  });

  it('shuffles fairly (Fisher-Yates)', () => {
    const values = [1, 2, 3, 4];
    expect(FormCoachComponent.shuffle(values, () => 0)).toEqual([2, 3, 4, 1]);
    expect(FormCoachComponent.shuffle(values).sort()).toEqual(values, 'mêmes éléments');
  });

  describe('norme de 5 à 8 groupes par coach', () => {
    const select = (n: number) => component.coachForm = Array.from({length: n}, (_, i) => ({id: i + 1, nom: 'C' + i, add: true, salleId: null}));
    beforeEach(() => { (component.listeResponse!.results as any).count = 192; component.minParCoach = 5; component.maxParCoach = 8; });

    it('says how many coaches are needed for 192 groups', () => {
      select(48);
      expect(component.norme).toEqual(jasmine.objectContaining({etat: 'trop', coachsMin: 24, coachsMax: 38, parCoachMin: 4, parCoachMax: 4}));
      select(30);
      expect(component.norme).toEqual(jasmine.objectContaining({etat: 'ok', parCoachMin: 6, parCoachMax: 7}));
      select(20);
      expect(component.norme.etat).toBe('pas-assez');
    });

    it('removes random extra coaches to reach the norm', async () => {
      spyOn(TestBed.inject(NotifyService), 'confirm').and.resolveTo(true);
      spyOn(TestBed.inject(NotifyService), 'success');
      select(48);
      await component.adjustSelection();
      expect(component.selectedCoachCount).toBe(38);
      expect(component.norme.etat).toBe('ok');
    });

    it('asks for confirmation before distributing outside the norm', async () => {
      const confirm = spyOn(TestBed.inject(NotifyService), 'confirm').and.resolveTo(false);
      component.coachForm = [{id: 1, nom: 'C1', add: true, salleId: 1}];
      await component.assignCoaches(false);
      expect(confirm).toHaveBeenCalledWith('Hors de la norme de groupes par coach', jasmine.stringMatching('192 groupes|norme : 5 à 8'), 'Répartir quand même', true);
      expect(assign).not.toHaveBeenCalled();
    });
  });

  describe('salles disponibles', () => {
    it('draws rooms only among the available ones and remembers the choice for the list', async () => {
      spyOn(TestBed.inject(NotifyService), 'success');
      spyOn(TestBed.inject(NotifyService), 'notice');
      expect(component.availableRooms.length).toBe(3, 'toutes disponibles par défaut');
      component.setAvailable(2, false);
      component.coachForm = [{id: 1, nom: 'C1', add: true, salleId: null}, {id: 2, nom: 'C2', add: true, salleId: null}];
      await component.randomRooms();
      expect(component.selectedCoaches.map(c => c.salleId).sort()).toEqual([1, 3]);
      expect(JSON.parse(localStorage.getItem('sallesDispo:6')!)).toEqual([1, 3]);
    });

    it('frees the room of a coach when it becomes unavailable, and explains a shortage', async () => {
      const notice = spyOn(TestBed.inject(NotifyService), 'notice');
      component.coachForm = [{id: 1, nom: 'C1', add: true, salleId: 1}, {id: 2, nom: 'C2', add: true, salleId: 2}];
      component.setAllAvailable(false);
      expect(component.selectedCoaches.every(c => c.salleId === null)).toBeTrue();
      expect(notice).toHaveBeenCalled();
      component.setAvailable(3, true);
      await component.randomRooms();
      expect(component.msg).toContain('Pas assez de salles disponibles : 1 salle(s) cochée(s) pour 2 coach(s)');
    });
  });

  it('expresses the norm per room and warns when too few rooms are available', () => {
    (component.listeResponse!.results as any).count = 43;
    component.minParCoach = 2; component.maxParCoach = 5;
    component.normeUnite = 'salle';
    component.saveNorm();
    expect(localStorage.getItem('normeUnite')).toBe('salle');
    component.coachForm = Array.from({length: 9}, (_, i) => ({id: i + 1, nom: 'C' + i, add: true, salleId: null}));
    expect(component.norme).toEqual(jasmine.objectContaining({etat: 'ok', coachsMin: 9, coachsMax: 21}));
    component.setAllAvailable(false);
    component.setAvailable(1, true);
    expect(component.sallesInsuffisantes).toBeTrue();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('chaque salle aura 4 à 5 groupes');
    expect(fixture.nativeElement.textContent).toContain('il en faut au moins 9 pour 43 groupes');
  });

  it('« Sans salle » ne liste que les coachs sélectionnés sans salle', () => {
    component.onFormChange(2, 'Coach 2', {target: {checked: true}} as any);
    component.vue = 'sansSalle';
    expect(component.lignesSelection.map(l => l.id)).toEqual([2]);
    component.vue = 'selectionnes';
    expect(component.lignesSelection.map(l => l.id)).toEqual([1, 2]);
  });

  it('« Valider la répartition » demande confirmation, puis répartit selon l’ordre choisi', async () => {
    expect(component.raisonValider).toBe('');
    component.ordre = 'ordre';
    await component.valider();
    expect(component.confirmationOuverte).toBeTrue();
    expect(assign).not.toHaveBeenCalled();
    component.confirmerRepartition();
    expect(assign).toHaveBeenCalledWith({liste: 6, coachs: [{id: 1, salleId: 1}]});
    expect(component.changeState).toHaveBeenCalledWith(5);
  });

  it('explique pourquoi la validation est impossible', () => {
    component.deselectAll();
    expect(component.raisonValider).toBe('Sélectionnez au moins un coach.');
  });
});
