import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../../../testing/providers';
import { ModeRapideComponent, partFilles, sexeDe } from './mode-rapide.component';
import { ListeServiceImpl } from '../../../services/impl/list.service.impl';
import { CreationProjetService } from '../../../services/creation-projet.service';

describe('ModeRapideComponent', () => {
  let c: ModeRapideComponent;
  let fixture: ComponentFixture<ModeRapideComponent>;
  const membre = (Sexe: string) => ({ Matricule: 'M', Nom: 'N', Prenom: 'P', Sexe, Classe: 'C', Niveau: 'L', Filiere: 'F' });

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('tailleGrp', '12');
    localStorage.setItem('nomGrp', 'GEW 2026');
    localStorage.setItem('ecoleListe', '1');
    localStorage.setItem('anneeListe', '2');
    // 72 filles, 36 garçons : 9 groupes de 12 → 8 F / 4 M chacun.
    localStorage.setItem('etudiants', JSON.stringify([...Array(72)].map(() => membre('Féminin')).concat([...Array(36)].map(() => membre('M')))));
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [ModeRapideComponent] }).compileComponents();
    spyOn(TestBed.inject(ListeServiceImpl), 'findAll').and.returnValue(of({ results: [], totalItems: 0, status: 200 }) as never);
    fixture = TestBed.createComponent(ModeRapideComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sans choix : répartition au hasard, sans critère', () => {
    expect(c.brouillonPour()).toEqual(jasmine.objectContaining({ state: 0 }));
    expect(c.brouillonPour().b.criteres).toEqual([]);
  });

  it('« Mélanger » devient le critère Diversifier du serveur, « Équilibrer » le critère sexeEquilibre', () => {
    c.choisir('filiere', 'melanger');
    c.choisirSexe('equilibrer');
    expect(c.brouillonPour().b.criteres).toEqual({
      filiere: [{ choix: '-1', taille: '12', niveau: [] }], classe: [], niveau: [], sexe: [], sexeEquilibre: true,
    });
    expect(c.resume).toContain('Sexe : 8 fille(s) par groupe de 12, au plus près de la proportion du fichier');
  });

  it('« Regrouper » les classes utilise le mode Par classe, seul', () => {
    c.choisir('classe', 'regrouper');
    expect(c.brouillonPour()).toEqual(jasmine.objectContaining({ state: 1 }));
    expect(c.brouillonPour().b.criteres).toEqual([]);
    expect(c.raison('filiere', 'melanger')).toBe('Incompatible avec « Regrouper » les classes.');
    expect(c.raisonSexe()).toBe('Incompatible avec « Regrouper » les classes.');
  });

  it('« Regrouper » filière ou niveau est désactivé avec la raison', () => {
    expect(c.raison('filiere', 'regrouper')).toBe('Pas encore disponible : le serveur ne sait regrouper que par classe.');
    c.choisir('niveau', 'regrouper');
    expect(c.choix.niveau).toBe('ignorer');
  });

  it('« Équilibrer la taille » n’est possible que seul, via le nombre de groupes', () => {
    c.equilibrerTaille = true;
    expect(c.brouillonPour().b).toEqual(jasmine.objectContaining({ useGroupCount: true, nombreGroupes: 9, criteres: [] }));
    c.choisir('niveau', 'melanger');
    expect(c.equilibrerTaille).toBeFalse();
    expect(c.raisonTaille()).toBe('Disponible seulement sans autre critère (Ignorer partout).');
  });

  it('crée les groupes avec le nom saisi', () => {
    const creer = spyOn(TestBed.inject(CreationProjetService), 'creer').and.returnValue(of({ data: 3 }));
    c.nom = 'GEW 2026 (copie)';
    c.choisir('classe', 'melanger');
    c.creer();
    expect(creer.calls.mostRecent().args[0].nom).toBe('GEW 2026 (copie)');
    expect(creer.calls.mostRecent().args[1]).toBe(0);
  });

  it('reconnaît le sexe comme le serveur', () => {
    expect(['F', 'Féminin', 'femme', 'M', 'Masculin', 'x'].map(sexeDe)).toEqual(['F', 'F', 'F', 'M', 'M', null]);
  });

  it('« Équilibrer » reste disponible quelle que soit la proportion (le serveur fait au mieux)', () => {
    const f = (n: number) => [...Array(n)].map(() => 'F');
    const m = (n: number) => [...Array(n)].map(() => 'M');
    expect(partFilles([...f(70), ...m(30)], 12)).toEqual({ min: 8, max: 9 });
    expect(partFilles([...f(60), ...m(60)], 12)).toEqual({ min: 6, max: 6 });
    expect(c.raisonSexe()).toBe('');
  });
});
