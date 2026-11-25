import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { JuryComponent } from './jury.component';

describe('JuryComponent', () => {
  let component: JuryComponent;
  let fixture: ComponentFixture<JuryComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [JuryComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(JuryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
  it('displays each chosen theme with its groups, including groups without a theme', () => {
    const jury = {id: 1, libelle: 'Jury 1 - 201', coachs: [], groupes: [
      {id: 1, libelle: 'Groupe 1', theme: 'SIE Kids'},
      {id: 2, libelle: 'Groupe 2', theme: 'SIE Kids'},
      {id: 3, libelle: 'Groupe 3', theme: 'Incubateur'},
      {id: 4, libelle: 'Groupe 4', theme: null}
    ]};
    component.juryResponse = {results: [jury], totalItems: 1, status: 200};
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll('.jury-theme');
    expect(rows.length).toBe(3);
    expect(rows[0].textContent).toContain('SIE Kids');
    expect(rows[0].querySelectorAll('.badge').length).toBe(2);
    expect(rows[1].textContent).toContain('Incubateur');
    expect(rows[2].textContent).toContain('Aucune thématique attribuée');
    component.showJuryGroups(jury.groupes, jury.libelle);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#grpModal').textContent).toContain('Thématique : SIE Kids');
    expect(fixture.nativeElement.querySelector('#grpModal').textContent).toContain('Thématique : Incubateur');
  });

});
