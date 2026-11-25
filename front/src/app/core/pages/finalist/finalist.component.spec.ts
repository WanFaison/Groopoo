import { NotifyService } from '../../services/notify.service';
import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FinalistComponent } from './finalist.component';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JuryServiceImpl } from '../../services/impl/jury.service.impl';
import { of, Subject, throwError } from 'rxjs';

describe('FinalistComponent', () => {
  let component: FinalistComponent;
  let fixture: ComponentFixture<FinalistComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [FinalistComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(FinalistComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('displays top 100 groups even without assigned coaches', () => {
    component.liste = 6;
    spyOn(TestBed.inject(GroupeServiceImpl), 'findTop100').and.returnValue(of({ status: 200, totalItems: 1, results: [{ id: 1, libelle: 'Groupe L3-CPD', note: 12, coach: 'Non affecté' }] }));
    component.refresh('100');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Groupe L3-CPD');
    expect(fixture.nativeElement.textContent).toContain('Non affecté');
  });

  it('explains an empty top 2 instead of silently showing nothing', () => {
    component.liste = 6;
    spyOn(TestBed.inject(GroupeServiceImpl), 'findTop2PerCoach').and.returnValue(of({ status: 200, totalItems: 0, results: [] }));
    component.refresh('2');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Aucun groupe avec un coach attribué');
  });

  it('shows API errors in the ranking', () => {
    component.liste = 6;
    spyOn(TestBed.inject(GroupeServiceImpl), 'findTop100').and.returnValue(throwError(() => ({ error: { error: 'Classement indisponible' } })));
    component.refresh('100');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Classement indisponible');
  });

  it('enables jury export and sends the selected ranking mode', () => {
    component.liste = 6;
    component.mode = '2';
    component.juryResponse = { status: 200, totalItems: 1, results: [{ id: 1, libelle: 'Jury finaliste', coachs: [] }] };
    const pending = new Subject<Blob>();
    const exportJury = spyOn(TestBed.inject(JuryServiceImpl), 'getFinalJurySheet').and.returnValue(pending);
    fixture.detectChanges();
    const button = [...fixture.nativeElement.querySelectorAll('button')].find((element: any) => element.textContent.includes('Exporter le jury')) as HTMLButtonElement;
    expect(button.disabled).toBeFalse();
    button.click();
    expect(exportJury).toHaveBeenCalledWith(6, '2');
    pending.complete();
  });

  it('shows the top N per chosen rubrique while keeping the two original buttons', () => {
    const groups = TestBed.inject(GroupeServiceImpl);
    const classement = spyOn(groups, 'findClassement').and.returnValue(of({ results: [], totalItems: 0, status: 200 }));
    component.liste = 16; component.critereN = 3; component.critereRubrique = 'theme';
    component.applyCriteria();
    expect(classement).toHaveBeenCalledWith(16, 'theme', 3);
    expect(component.mode).toBe('custom');
    expect(component.description).toBe('Les 3 meilleurs groupes par thématique.');
    component.critereN = 0;
    component.applyCriteria();
    expect(component.errorMessage).toContain('entre 1 et 200');
  });

  it('selects finalists manually and saves the whole selection', () => {
    const groups = TestBed.inject(GroupeServiceImpl);
    spyOn(TestBed.inject(NotifyService), 'success');
    const save = spyOn(groups, 'setFinalistes').and.returnValue(of({ message: '3 finaliste(s) enregistré(s)', data: 3 }));
    component.liste = 16;
    component.savedFinalIds = new Set([9]); component.finalIds = new Set([9]);
    component.groupResponse = { results: [{ id: 1, libelle: 'A' }, { id: 2, libelle: 'B' }], totalItems: 2, status: 200 };
    spyOnProperty(component, 'canSelectFinal').and.returnValue(true);
    component.selectShown();
    expect(component.finalChanged).toBeTrue();
    component.saveFinalists();
    expect(save).toHaveBeenCalledWith(16, [9, 1, 2]);
    expect(component.finalChanged).toBeFalse();
  });

  it('tells which groups are saved, to be saved or to be removed', () => {
    component.savedFinalIds = new Set([1, 2]);
    component.finalIds = new Set([2, 3]);
    expect(component.finalStatus(1)).toBe('retrait');
    expect(component.finalStatus(2)).toBe('retenu');
    expect(component.finalStatus(3)).toBe('ajout');
    expect(component.finalStatus(4)).toBeNull();
    expect(component.pendingCount).toBe(2);
    component.cancelFinalChanges();
    expect(component.finalChanged).toBeFalse();
  });

  it('describes the ranking actually shown, not the value being typed', () => {
    spyOn(TestBed.inject(GroupeServiceImpl), 'findClassement').and.returnValue(of({ results: [], totalItems: 0, status: 200 }));
    component.liste = 16; component.critereN = 9; component.critereRubrique = 'global';
    component.applyCriteria();
    component.critereN = 3;
    expect(component.description).toBe('Les 9 meilleurs groupes de la liste.');
  });
});
