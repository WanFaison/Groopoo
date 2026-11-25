import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MembresComponent } from './membres.component';
import { normalizeStudentDraft, parseGroupWorkbook } from '../../import/group-import';
import * as XLSX from 'xlsx';
import { ApiService } from '../../services/api.service';
import { Subject } from 'rxjs';

describe('MembresComponent', () => {
  let component: MembresComponent;
  let fixture: ComponentFixture<MembresComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [MembresComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(MembresComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('restores lowercase and accented draft fields into the preview and creation payload', () => {
    localStorage.setItem('etudiants', JSON.stringify([{
      matricule: 'ISM-001', nom: 'DIOP', 'Prénom': 'Aïda', sexe: 'Féminin',
      classe: 'L3-CPD', niveau: 'LICENCE 3', ' Filière ': 'CPD'
    }]));
    component.loadEtudiants();
    fixture.detectChanges();
    const row = fixture.nativeElement.querySelector('tbody tr');
    expect(row.textContent).toContain('ISM-001');
    expect(row.textContent).toContain('Aïda');
    expect(row.textContent).toContain('CPD');
    expect(JSON.parse(localStorage.getItem('etudiants')!)[0].Prenom).toBe('Aïda');
    expect(component.importError).toBe('');
  });

  it('reads reordered Excel columns with accents into the creation API format', () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['Nom', 'Prénom', 'Classe', 'Sexe', 'Niveau', 'Filière', 'Matricule'],
      ['DIOP', 'Aïda', 'L3-CPD', 'Féminin', 'LICENCE 3', 'CPD', 'ISM-001']
    ]), 'Étudiants');
    const students = normalizeStudentDraft(parseGroupWorkbook(workbook).groups.flatMap(group => group.etudiants));
    expect(students).toEqual([{
      Matricule: 'ISM-001', Nom: 'DIOP', Prenom: 'Aïda', Sexe: 'Féminin',
      Classe: 'L3-CPD', Niveau: 'LICENCE 3', Filiere: 'CPD'
    }]);
  });

  it('reports an unreadable draft without overwriting its stored data', () => {
    const draft = JSON.stringify([{ __EMPTY: 'ISM-001' }]);
    localStorage.setItem('etudiants', draft);
    component.loadEtudiants();
    fixture.detectChanges();
    expect(component.etudiants.length).toBe(0);
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Sélectionnez à nouveau');
    expect(localStorage.getItem('etudiants')).toBe(draft);
  });

  it('« Définir plutôt le nombre de groupes » change le libellé du même champ', async () => {
    await fixture.whenStable();
    const label = () => (fixture.nativeElement.querySelector('label[for=group-size]') as HTMLElement).textContent?.trim();
    expect(label()).toBe('Membres par groupe');
    const toggle: HTMLInputElement = fixture.nativeElement.querySelector('#use-group-count');
    toggle.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(label()).toBe('Nombre de groupes');
    toggle.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(label()).toBe('Membres par groupe');
  });

  it('liste ce qui manque et donne la raison des modes indisponibles', () => {
    expect(component.pret).toBeFalse();
    expect(component.raison('aleatoire')).toBe('Complétez d’abord la configuration.');
    expect(component.raison('mesure')).toBe('Nécessite un fichier importé.');
    component.etudiants = [{ Matricule: 'M1', Nom: 'BA', Prenom: 'Awa', Sexe: 'Féminin', Classe: 'L3 GL', Niveau: 'L3', Filiere: 'GL' }] as never;
    component.fileName = 'Projet';
    component.ecole = 1;
    component.annee = 2;
    component.tailleGrp = 4;
    expect(component.pointsConfiguration.every(p => p.ok)).toBeTrue();
    expect(component.raison('aleatoire')).toBe('');
    component.useGroupCount = true;
    component.nombreGroupes = 1;
    expect(component.raison('classe')).toBe('Indisponible quand vous fixez le nombre de groupes.');
    component.toutVider();
    expect(component.etudiants.length).toBe(0);
    expect(component.fileName).toBe('');
    expect(component.useGroupCount).toBeFalse();
  });

  it('previews an uneven balanced allocation and rejects impossible counts', () => {
    component.useGroupCount = true;
    component.etudiants = Array.from({ length: 89 }, () => ({Nom:'BA',Prenom:'Awa',Sexe:'Féminin',Niveau:'L3',Filiere:'CPD'}));
    component.nombreGroupes = 10;
    expect(component.groupCountSummary).toContain('9 groupe(s) de 9 et 1 groupe(s) de 8');
    for (const invalid of [0, -1, 90, 2.5]) {
      component.nombreGroupes = invalid;
      expect(component.allocationValid).toBeFalse();
    }
  });

  it('sends the selected number independently of the disabled group size and saved criteria', () => {
    component.useGroupCount = true;
    component.nombreGroupes = 2;
    component.tailleGrp = 0;
    component.ecole = component.annee = 1;
    component.fileName = 'Ma liste';
    component.etudiants = Array.from({length:5},(_,i)=>({Matricule:String(i),Nom:'BA',Prenom:'Awa',Sexe:'Féminin',Classe:'L3',Niveau:'L3',Filiere:'CPD'}));
    localStorage.setItem('formData', JSON.stringify({classe:[{choix:1,taille:2}]}));
    spyOn(window, 'alert');
    const send = spyOn(TestBed.inject(ApiService), 'sendDataToBackend').and.returnValue(new Subject());
    component.createGroups();
    expect(send).toHaveBeenCalledWith(jasmine.objectContaining({nombreGroupes:2,taille:0,criteres:[],state:0}));
    component.nombreGroupes = 6;
    component.createGroups();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('restores the count mode and number when returning to the draft', () => {
    component.saveGroupCountMode(true);
    component.saveGroupCount(10);
    component.useGroupCount = false;
    component.nombreGroupes = 0;
    component.loadProps();
    expect(component.useGroupCount).toBeTrue();
    expect(component.nombreGroupes).toBe(10);
  });
});
