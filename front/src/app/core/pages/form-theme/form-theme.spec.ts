import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { FormTheme } from './form-theme';

describe('FormTheme', () => {
  let component: FormTheme;
  let fixture: ComponentFixture<FormTheme>;
  let http: HttpTestingController;
  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('newListe', '6');
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [FormTheme] }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({role: 'ROLE_ADMIN', id: 1} as any);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FormTheme);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(req => req.url.includes('/liste-find')).flush({ results: { id: 6, libelle: 'Ma liste', isArchived: false, isComplet: false } });
    http.expectOne(req => req.url.endsWith('/theme-liste')).flush({results: [{id: 1, libelle: 'Incubateur'}, {id: 2, libelle: 'Recrutement'}]});
    http.expectOne(req => req.url.includes('/group-themes')).flush({results: [{id: 10, libelle: 'Groupe 1', themeId: null, theme: null}, {id: 11, libelle: 'Groupe 2', themeId: 1, theme: 'Incubateur'}]});
    fixture.detectChanges();
  });
  afterEach(() => { http.verify(); localStorage.clear(); });
  it('shows one thematic select for each group', () => {
    expect(fixture.nativeElement.querySelectorAll('tbody select').length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('Groupe 1');
    expect(fixture.nativeElement.textContent).toContain('Appliquer les thématiques');
  });
  it('saves the same theme for multiple groups without navigating away', () => {
    component.change(component.groups[0], 2);
    component.change(component.groups[1], 2);
    component.saveChanges();
    const request = http.expectOne(req => req.url.endsWith('/assign-theme'));
    expect(request.request.body).toEqual({liste: 6, assignments: [{groupe: 10, theme: 2}, {groupe: 11, theme: 2}]});
    request.flush({data: 0});
    expect(component.groups.map(group => group.themeId)).toEqual([2, 2]);
    expect(component.dirty).toBeFalse();
  });
  it('keeps pending choices after a server error', () => {
    component.change(component.groups[0], 2); component.saveChanges();
    http.expectOne(req => req.url.endsWith('/assign-theme')).flush({error: 'Liste verrouillée'}, {status: 403, statusText: 'Forbidden'});
    expect(component.value(component.groups[0])).toBe(2);
    expect(component.error).toBe('Liste verrouillée');
    expect(component.saving).toBeFalse();
  });
  it('applies selected themes randomly and reloads the saved assignments', () => {
    component.selected = [1,2]; component.applyRandom();
    const request = http.expectOne(req => req.url.endsWith('/assign-theme'));
    expect(request.request.body).toEqual({liste: 6, themes: [{id: 1}, {id: 2}]});
    request.flush({data: 0});
    http.expectOne(req => req.url.includes('/group-themes')).flush({results: [{id: 10, libelle: 'Groupe 1', themeId: 2, theme: 'Recrutement'}]});
    expect(component.groups[0].themeId).toBe(2);
    expect(component.saving).toBeFalse();
  });
  it('does not overwrite pending edits with a random assignment', () => {
    component.change(component.groups[0], 2); component.applyRandom();
    expect(component.dirty).toBeTrue();
    http.expectNone(req => req.url.endsWith('/assign-theme'));
  });
  it('keeps edits when searching or changing page', () => {
    component.change(component.groups[0], 2);
    component.keyword = 'Groupe 2';
    expect(component.filtered.length).toBe(1);
    component.keyword = ''; component.page = 1; component.page = 0;
    expect(component.value(component.visible[0])).toBe(2);
  });
  it('blocks changes to an archived list', async () => {
    component.details!.isArchived = true;
    component.change(component.groups[0], 2); component.applyRandom(); component.saveChanges();
    expect(component.dirty).toBeFalse();
    http.expectNone(req => req.url.endsWith('/assign-theme'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('tbody select').disabled).toBeTrue();
  });
});
