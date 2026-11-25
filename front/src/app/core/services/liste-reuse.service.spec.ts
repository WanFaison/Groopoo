import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../testing/providers';
import { ListeReuseService } from './liste-reuse.service';
import { ListeServiceImpl } from './impl/list.service.impl';
import { EtudiantServiceImpl } from './impl/etudiant.service.impl';

describe('ListeReuseService', () => {
  const student = (matricule: string, filiere = 'GLRS') => ({ Matricule: matricule, Nom: 'Doe', Prenom: 'Jane', Sexe: 'Féminin', Classe: 'L2-GLRS', Niveau: 'Licence 2', Filiere: filiere, Nationalite: null });

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: applicationTestProviders() });
  });

  it('keeps the list name, school, year and criteria instead of clearing them', () => {
    localStorage.setItem('tailleGrp', '6');
    spyOn(TestBed.inject(ListeServiceImpl), 'findById').and.returnValue(of({ status: 200, totalItems: 1, results: { id: 4, libelle: 'GEW 2026-2027', critere: [{ choix: 'L2', taille: 3 }], annee: 2, ecole: 'ISM', ecoleId: 6 } } as any));
    spyOn(TestBed.inject(EtudiantServiceImpl), 'findByListe').and.returnValue(of({ status: 200, totalItems: 2, results: [student('A'), student('B')] } as any));
    let problems: string[] | undefined;
    TestBed.inject(ListeReuseService).prepare(4).subscribe(p => problems = p);
    expect(problems).toEqual([]);
    expect(localStorage.getItem('nomGrp')).toBe('GEW 2026-2027');
    expect(localStorage.getItem('ecoleListe')).toBe('6');
    expect(localStorage.getItem('anneeListe')).toBe('2');
    expect(localStorage.getItem('tailleGrp')).toBe('6', 'réglage de taille conservé');
    expect(JSON.parse(localStorage.getItem('formData')!)).toEqual([{ choix: 'L2', taille: 3 }]);
    expect(JSON.parse(localStorage.getItem('etudiants')!).length).toBe(2);
  });

  it('names the students whose field is empty', () => {
    spyOn(TestBed.inject(ListeServiceImpl), 'findById').and.returnValue(of({ status: 200, totalItems: 1, results: { id: 4, libelle: 'L', critere: null, annee: 2, ecoleId: 6 } } as any));
    spyOn(TestBed.inject(EtudiantServiceImpl), 'findByListe').and.returnValue(of({ status: 200, totalItems: 2, results: [student('A'), student('ISM-42', '')] } as any));
    let problems: string[] = [];
    TestBed.inject(ListeReuseService).prepare(4).subscribe(p => problems = p);
    expect(problems).toEqual(['ISM-42 : filière vide(s)']);
    expect(localStorage.getItem('formData')).toBe('null', 'même format qu’avant');
  });
});
