import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { FormCritereComponent } from './form-critere.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { CreationProjetService } from '../../services/creation-projet.service';

describe('FormCritereComponent', () => {
  let component: FormCritereComponent;
  let fixture: ComponentFixture<FormCritereComponent>;

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('tailleGrp', '12');
    localStorage.setItem('nomGrp', 'GEW 2026');
    localStorage.setItem('ecoleListe', '1');
    localStorage.setItem('etudiants', JSON.stringify([{ Matricule: 'M1', Nom: 'BA', Prenom: 'Awa', Sexe: 'F', Classe: 'L3', Niveau: 'L3', Filiere: 'GL' }]));
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [FormCritereComponent] }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'can').and.returnValue(true);
    fixture = TestBed.createComponent(FormCritereComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('enregistre le critère de sexe au format attendu par le serveur', () => {
    component.addPair('sexe');
    component.sexe.at(0).setValue({ choix: 'F', taille: 6 });
    expect(component.points).toEqual([]);
    expect(JSON.parse(localStorage.getItem('formData')!).sexe).toEqual([{ choix: 'F', taille: 6 }]);
  });

  it('signale une ligne incomplète et une valeur choisie deux fois', () => {
    component.addPair('classe');
    expect(component.points).toEqual(['Classes (départements) : ligne 1 incomplète']);
    expect(component.erreursLigne['classe-0']).toBe('Choisissez une valeur et un effectif.');
    component.classe.at(0).setValue({ choix: '4', taille: '2' });
    component.addPair('classe');
    component.classe.at(1).setValue({ choix: '4', taille: '1' });
    expect(component.erreursLigne['classe-1']).toBe('Cette valeur est déjà utilisée dans une autre ligne.');
    expect(component.points.length).toBe(1);
  });

  it('signale un dépassement de la taille du groupe et le montre dans le compteur', () => {
    component.addPair('niveau');
    component.niveau.at(0).setValue({ choix: '1', taille: '10' });
    component.addPair('niveau');
    component.niveau.at(1).setValue({ choix: '2', taille: '5' });
    expect(component.erreursSection.niveau).toBe('Le total dépasse la taille d’un groupe (12). Réduisez un effectif.');
    expect(component.compteur('niveau')).toEqual(jasmine.objectContaining({ texte: 'Dépassement de 3', etat: 'depasse' }));
    expect(component.pretAEnregistrer).toBeFalse();
  });

  it('n’ajoute jamais de sous-ligne de niveau automatiquement, et en accepte deux au plus', () => {
    component.addPair('filiere');
    component.filiere.at(0).patchValue({ choix: '3', taille: '4' });
    expect(component.sousLignes(0).length).toBe(0);
    expect(component.points).toEqual([]);
    component.addNivPair(0); component.addNivPair(0); component.addNivPair(0);
    expect(component.sousLignes(0).length).toBe(2);
    component.sousLignes(0).setValue([{ choix: '1', taille: '3' }, { choix: '1', taille: '1' }]);
    expect(component.erreursLigne['filiere-0-1']).toBe('Niveau déjà utilisé pour cette filière.');
  });

  it('empêche de dépasser l’effectif de la filière au lieu d’afficher une erreur', () => {
    component.addPair('filiere');
    component.filiere.at(0).patchValue({ choix: '3', taille: '4' });
    component.addNivPair(0);
    component.sousLignes(0).at(0).setValue({ choix: '1', taille: '3' });
    // 2e niveau : seule 1 place reste proposée.
    component.addNivPair(0);
    expect(component.effectifs('sous', component.restantFiliere(0, 1))).toEqual([1]);
    component.sousLignes(0).at(1).setValue({ choix: '2', taille: '1' });
    expect(component.restantFiliere(0)).toBe(0);
    expect(component.raisonAffiner(0)).toBe('Nombre maximal de niveaux atteint pour cette filière.');
    // L'effectif de la filière ne peut plus descendre sous 4 (3 + 1).
    expect(component.effectifs('filiere', 12, component.sommeNiveaux(0))[0]).toBe(4);
    expect(component.erreursLigne['filiere-0-somme']).toBeUndefined();
  });

  it('désactive « Ajouter un critère » au maximum de lignes ou quand la section est pleine', () => {
    component.addPair('classe');
    component.classe.at(0).setValue({ choix: '1', taille: '12' });
    expect(component.raisonAjout('classe')).toBe('Les 12 places de cette section sont déjà réparties.');
    component.classe.at(0).setValue({ choix: '1', taille: '1' });
    component.addPair('classe'); component.addPair('classe');
    expect(component.raisonAjout('classe')).toBe('Nombre maximal de lignes atteint.');
  });

  it('garde la règle des deux sexes qui doivent remplir le groupe', () => {
    component.addPair('sexe'); component.addPair('sexe');
    component.sexe.setValue([{ choix: 'F', taille: 5 }, { choix: 'M', taille: 5 }]);
    expect(component.erreursSection.sexe).toBe('Les deux sexes renseignés doivent totaliser 12 membres.');
    component.sexe.setValue([{ choix: 'F', taille: 6 }, { choix: 'M', taille: 6 }]);
    expect(component.points).toEqual([]);
  });

  it('propose « (copie) » quand un projet porte déjà ce nom, puis lance la création', () => {
    spyOn(TestBed.inject(ListeServiceImpl), 'findAll').and.returnValue(of({ results: [{ libelle: 'GEW 2026' }], totalItems: 1, status: 200 }) as never);
    const creer = spyOn(TestBed.inject(CreationProjetService), 'creer').and.returnValue(of({ data: 9 }));
    component.onSubmit();
    expect(component.pretOuvert).toBeTrue();
    expect(component.homonyme).toBeTrue();
    expect(component.nomNouveau).toBe('GEW 2026 (copie)');
    component.appliquer();
    expect(creer.calls.mostRecent().args[0].nom).toBe('GEW 2026 (copie)');
    expect(localStorage.getItem('nomGrp')).toBe('GEW 2026 (copie)');
  });

  it('reprend un brouillon enregistré, y compris un effectif de sexe à 0', () => {
    localStorage.setItem('formData', JSON.stringify({ sexe: [{ choix: 'M', taille: 0 }], filiere: [{ choix: '3', taille: '4', niveau: [] }] }));
    component.loadForm();
    expect(component.sexe.at(0).value).toEqual({ choix: 'M', taille: 0 });
    expect(component.filiere.at(0).value).toEqual({ choix: '3', taille: '4', niveau: [] });
    expect(component.points).toEqual([]);
  });
});
