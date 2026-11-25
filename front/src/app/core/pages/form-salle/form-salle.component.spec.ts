import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { FormSalleComponent } from './form-salle.component';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { SalleServiceImpl } from '../../services/impl/salle.service.impl';
import { writeAssignmentDraft } from '../../services/drafts/assignment-draft';

describe('FormSalleComponent room selection', () => {
  let fixture: ComponentFixture<FormSalleComponent>;
  let component: FormSalleComponent;
  let active: jasmine.Spy;
  let catalog: jasmine.Spy;
  const change = (checked: boolean) => ({target: {checked}} as unknown as Event);
  const create = () => {
    fixture = TestBed.createComponent(FormSalleComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  beforeEach(async () => {
    localStorage.clear(); localStorage.setItem('newListe', '6');
    await TestBed.configureTestingModule({providers: applicationTestProviders(), imports: [FormSalleComponent]}).compileComponents();
    spyOn(TestBed.inject(ListeServiceImpl), 'findById').and.returnValue(of({results: {id: 6, ecoleId: 3}} as any));
    active = spyOn(TestBed.inject(SalleServiceImpl), 'findByList').and.returnValue(of({results: []} as any));
    catalog = spyOn(TestBed.inject(SalleServiceImpl), 'findAllPg').and.returnValue(of({results: [{id: 10, libelle: '201'}]} as any));
  });
  afterEach(() => localStorage.clear());
  it('restores a room checked before leaving and returning to the page', () => {
    create(); component.onFormChange(10, '201', change(true)); fixture.destroy(); create();
    expect(component.checkAdded(10)).toBeTrue();
    expect(fixture.nativeElement.querySelector('input[type=checkbox]').checked).toBeTrue();
    expect(component.selectedRoomCount).toBe(1);
  });
  it('keeps an explicit deselection even when the room was previously assigned', () => {
    active.and.returnValue(of({results: [{id: 10, libelle: '201'}]} as any));
    create(); expect(component.checkAdded(10)).toBeTrue();
    component.onFormChange(10, '201', change(false)); fixture.destroy(); create();
    expect(component.checkAdded(10)).toBeFalse();
    expect(component.selectedRoomCount).toBe(0);
  });
  it('restores an empty draft without reselecting active rooms', () => {
    writeAssignmentDraft('salleForm', 6, []);
    create(); expect(active).not.toHaveBeenCalled();
    expect(component.salleForm).toEqual([]);
  });
  it('keeps independent selections for each list', () => {
    create(); component.onFormChange(10, '201', change(true)); fixture.destroy();
    localStorage.setItem('newListe', '7'); create();
    expect(component.checkAdded(10)).toBeFalse(); fixture.destroy();
    localStorage.setItem('newListe', '6'); create();
    expect(component.checkAdded(10)).toBeTrue();
  });
  it('does not replace a recent choice with a late response', () => {
    const response = new Subject<any>(); active.and.returnValue(response);
    create(); component.onFormChange(10, '201', change(true));
    response.next({results: [{id: 20, libelle: '301'}]}); response.complete();
    expect(component.checkAdded(10)).toBeTrue(); expect(component.checkAdded(20)).toBeFalse();
  });
  it('loads and searches the catalogue only for the school of the list', () => {
    create(); expect(catalog).toHaveBeenCalledWith(0, '', 3);
    component.keyword = '201'; component.filter(); component.paginate(1);
    expect(catalog).toHaveBeenCalledWith(1, '201', 3);
    expect(component.ecole).toBe(3);
  });
  it('adopts a saved selection from the previous version', () => {
    localStorage.setItem('salleForm', JSON.stringify([{id: 10, libelle: '201', add: true}]));
    create(); expect(component.checkAdded(10)).toBeTrue();
    expect(localStorage.getItem('salleForm:6')).toContain('201');
  });
});
