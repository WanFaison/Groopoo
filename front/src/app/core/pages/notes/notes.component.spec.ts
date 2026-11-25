import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NotesComponent } from './notes.component';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { of } from 'rxjs';
import { NotifyService } from '../../services/notify.service';

describe('NotesComponent', () => {
  let component: NotesComponent;
  let fixture: ComponentFixture<NotesComponent>;
  let notify: NotifyService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [NotesComponent]
    })
    .compileComponents();
    notify = TestBed.inject(NotifyService);
    spyOn(notify, 'info').and.resolveTo();
    spyOn(notify, 'success');

    fixture = TestBed.createComponent(NotesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('reminds to record absences with a SweetAlert dialog instead of alert()', () => {
    localStorage.setItem('logUser', JSON.stringify({ id: 1, username: 'admin', role: 'ROLE_ADMIN', ecole: [], ecoleT: '', permissions: [] }));
    component.ngOnInit();
    expect(notify.info).toHaveBeenCalledWith('Avant d’attribuer les notes', jasmine.stringMatching('absences'));
  });

  it('shows page numbers around the current page instead of stopping at 4', () => {
    component.groupResponse = { results: [], totalItems: 120, totalPages: 12, currentPage: 7, status: 200 };
    expect(component.pages()).toEqual([5, 6, 7, 8, 9, 10, 11]);
    component.groupResponse = { results: [], totalItems: 120, totalPages: 12, currentPage: 0, status: 200 };
    expect(component.pages()).toEqual([1, 2, 3, 4]);
  });

  it('filters by coach with every group on one page, and keeps unsaved notes', () => {
    const groups = TestBed.inject(GroupeServiceImpl);
    const find = spyOn(groups, 'findAll').and.returnValue(of({ results: [], totalItems: 0, totalPages: 0, currentPage: 0, status: 200 }));
    component.liste = 3; component.coach = 9;
    component.applyFilters();
    expect(find).toHaveBeenCalledWith(3, 0, 200, { keyword: '', coach: 9, salle: 0 });
    component.coach = 0; component.keyword = 'Groupe 1'; component.limit = 25;
    component.applyFilters();
    expect(find).toHaveBeenCalledWith(3, 0, 25, { keyword: 'Groupe 1', coach: 0, salle: 0 });
    component.onNoteChange(4, { target: { value: '15.5' } } as unknown as Event);
    expect(component.pendingNote(4)).toBe(15.5);
  });
});
