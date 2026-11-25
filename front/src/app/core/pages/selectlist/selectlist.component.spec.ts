import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SelectlistComponent, nameKey } from './selectlist.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { HttpTestingController } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import * as XLSX from 'xlsx';
import { Router } from '@angular/router';

describe('SelectlistComponent', () => {
  let component: SelectlistComponent;
  let fixture: ComponentFixture<SelectlistComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [SelectlistComponent]
    })
    .compileComponents();

    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: 1, username: 'admin', role: 'ROLE_ADMIN', ecole: [], ecoleT: [] });
    fixture = TestBed.createComponent(SelectlistComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/ecole').flush({ results: [{ id: 1, libelle: 'ISM' }] });
    http.expectOne('/api/annee').flush({ results: [{ id: 2, libelle: '2026' }] });
  });

  async function selectWorkbook(): Promise<void> {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ['Matricule', 'Nom', 'Prénom', 'Sexe', 'Classe', 'Niveau', 'Filière'],
      [123, 'Doe', 'Jane', 'Féminin', 'L2-GLRS', 'Licence 2', 'GLRS']
    ]), 'Étudiants');
    const file = new File([XLSX.write(book, { type: 'array', bookType: 'xlsx' })], 'Etudiants Liste.xlsx', { type: '' });
    await component.onFileSelected({ target: { files: [file], value: '' } } as unknown as Event);
  }

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('reads an Excel file without a MIME type and enables import only with both selections', async () => {
    await selectWorkbook();
    expect(component.studentCount).toBe(1);
    expect(component.etudiantGroups[0].etudiants[0].matricule).toBe('123');
    expect(component.canImport).toBeFalse();
    component.saveEcole(1);
    component.saveAnnee(2);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBeFalse();
    expect(fixture.nativeElement.querySelector('.checks').textContent).toContain('1 membre(s)');
    expect(component.nomProjet).toBe('Etudiants Liste');
  });

  it('prevents requests without an organization and year', async () => {
    await selectWorkbook();
    const send = spyOn(TestBed.inject(ListeServiceImpl), 'importList');
    component.onSubmit();
    expect(send).not.toHaveBeenCalled();
    expect(component.errorMessage).toBe('Il manque une organisation, une année.');
  });

  it('submits the parsed students with numeric organization and year ids', async () => {
    await selectWorkbook();
    component.saveEcole(1);
    component.saveAnnee(2);
    const send = spyOn(TestBed.inject(ListeServiceImpl), 'importList').and.returnValue(of({ data: 42 }));
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.nomProjet = '  GEW 2026  ';
    component.onSubmit();
    expect(send.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ ecole: 1, annee: 2, fileName: 'GEW 2026' }));
    expect(send.calls.mostRecent().args[0].etudiantGroups[0].etudiants.length).toBe(1);
    expect(navigate).toHaveBeenCalledWith(['/app/projets']);
  });

  it('shows API errors without losing the parsed file', async () => {
    await selectWorkbook();
    component.saveEcole(1);
    component.saveAnnee(2);
    spyOn(TestBed.inject(ListeServiceImpl), 'importList').and.returnValue(throwError(() => ({ status: 422, error: { error: 'Année introuvable' } })));
    component.onSubmit();
    expect(component.errorMessage).toBe('Année introuvable');
    expect(component.studentCount).toBe(1);
    expect(component.submitting).toBeFalse();
  });

  it('imports absences without asking for a number of days', () => {
    component.ecole = 1; component.annee = 2; component.nomProjet = 'Projet';
    component.etudiantGroups = [{ groupName: 'G1', groupNote: 0, etudiants: [{ matricule: 'A', nom: 'N', prenom: 'P', sexe: 'F', classe: 'C', niveau: 'L2', filiere: 'F', absences: 5 }] }];
    expect(component.hasAbsences).toBeTrue();
    expect(component.canImport).toBeTrue();
  });

  it('signale avant l’import les coachs sans compte et bloque le bouton', () => {
    const http = TestBed.inject(HttpTestingController);
    component.saveEcole(1);
    http.expectOne(req => req.url === '/api/all-coach').flush({ results: [
      { id: 7, nom: 'NDINGA', prenom: 'Christ-Ferly' }, { id: 8, nom: 'DIOP', prenom: 'Awa' }, { id: 9, nom: 'Diop', prenom: 'Awa' },
    ] });
    component.annee = 2; component.nomProjet = 'Projet';
    const etd = { matricule: 'A', nom: 'N', prenom: 'P', sexe: 'F', classe: 'C', niveau: 'L2', filiere: 'F' };
    component.etudiantGroups = [
      { groupName: 'G1', groupNote: 0, coach: 'christ ferly NDINGA', etudiants: [etd] },
      { groupName: 'G2', groupNote: 0, coach: 'Moussa FALL', etudiants: [etd] },
      { groupName: 'G3', groupNote: 0, coach: 'Awa DIOP', etudiants: [etd] },
    ];
    expect(component.coachsInconnus).toEqual([
      { groupe: 'G2', coach: 'Moussa FALL', ambigu: false },
      { groupe: 'G3', coach: 'Awa DIOP', ambigu: true },
    ]);
    expect(component.canImport).toBeFalse();
    expect(component.raisonImport).toContain('pas de compte coach');
  });

  it('compare les noms comme le serveur', () => {
    expect(nameKey('NDINGA Christ-Ferly')).toBe(nameKey('christ ferly ndinga'));
    expect(nameKey('Élodie SÈNE')).toBe('elodie sene');
  });
});
