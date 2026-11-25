import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { GroupsComponent, rangerParCoach, initiales } from './groups.component';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { ThemeServiceImpl } from '../../services/impl/theme.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { EtudiantServiceImpl } from '../../services/impl/etudiant.service.impl';
import { NotifyService } from '../../services/notify.service';
import { Router } from '@angular/router';
import { ProjetExportService } from '../../services/projet-export.service';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { GroupeModel } from '../../models/groupe.model';

const etd = (id: number, nom: string, niveau = 'Licence 2') => ({ id, matricule: 'M' + id, nom, prenom: 'P', sexe: 'F', classe: 'L2 GL', niveau } as any);
const grp = (id: number, coach: string | undefined, salle: string | undefined, extra: Partial<GroupeModel> = {}): GroupeModel =>
  ({ id, libelle: `Groupe ${id}`, liste: 6, listeT: 'GEW', etudiants: [etd(id * 10, 'BA')], note: 0, coach, salle, ...extra });

describe('rangerParCoach', () => {
  const groupes = [
    grp(1, 'NDIAYE Cheikh', '201', { theme: 'Recrutement', etudiants: [etd(1, 'DIOP', 'Licence 3')] }),
    grp(2, 'DIOP Awa', '202'),
    grp(3, 'NDIAYE Cheikh', '201'),
    grp(4, undefined, undefined),
  ];
  const vide = { texte: '', niveau: '', salle: '', theme: '' };

  it('range les groupes par coach (ordre alphabétique, « Sans coach » à la fin)', () => {
    const b = rangerParCoach(groupes, vide, [{ id: 7, nom: 'NDIAYE', prenom: 'Cheikh' }]);
    expect(b.map(x => [x.nom, x.groupes.map(g => g.id)])).toEqual([['DIOP Awa', [2]], ['NDIAYE Cheikh', [1, 3]], ['Sans coach', [4]]]);
    expect(b[1].coachId).toBe(7);
    expect(b[1].salle).toBe('201');
  });

  it('cherche dans le coach, la salle, le groupe ou un membre (sans accents ni majuscules)', () => {
    expect(rangerParCoach(groupes, { ...vide, texte: 'diop' }).flatMap(b => b.groupes.map(g => g.id))).toEqual([2, 1]);
    expect(rangerParCoach(groupes, { ...vide, texte: '202' }).flatMap(b => b.groupes.map(g => g.id))).toEqual([2]);
    expect(rangerParCoach(groupes, { ...vide, texte: 'M1' }).flatMap(b => b.groupes.map(g => g.id))).toEqual([1]);
  });

  it('filtre par niveau, salle et thématique', () => {
    expect(rangerParCoach(groupes, { ...vide, niveau: 'Licence 3' }).flatMap(b => b.groupes.map(g => g.id))).toEqual([1]);
    expect(rangerParCoach(groupes, { ...vide, salle: '201' }).flatMap(b => b.groupes.map(g => g.id))).toEqual([1, 3]);
    expect(rangerParCoach(groupes, { ...vide, theme: 'Recrutement' }).flatMap(b => b.groupes.map(g => g.id))).toEqual([1]);
    expect(rangerParCoach(groupes, { ...vide, theme: '__aucune' }).flatMap(b => b.groupes.map(g => g.id))).toEqual([2, 3, 4]);
  });

  it('initiales du coach', () => {
    expect(initiales('NDIAYE Cheikh')).toBe('NC');
    expect(initiales('Awa')).toBe('A');
  });
});

describe('GroupsComponent', () => {
  let component: GroupsComponent;
  let fixture: ComponentFixture<GroupsComponent>;
  const admin = { id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: [], ecoleT: [] } as any;

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('newListe', '6');
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [GroupsComponent] }).compileComponents();
    spyOn(TestBed.inject(ListeServiceImpl), 'findById').and.returnValue(of({ results: { id: 6, libelle: 'GEW', isArchived: false, isComplet: false } } as any));
    const legers = [grp(12, 'Ancien coach', '201', { coachId: 3, nbMembres: 4, etudiants: undefined as any }), grp(13, 'TALL Amadou', '202', { coachId: 4, nbMembres: 5, etudiants: undefined as any })];
    spyOn(TestBed.inject(GroupeServiceImpl), 'findParCoach').and.callFake((_l: number, k = '') =>
      of({ results: k ? legers.filter(g => g.coach!.includes(k)) : legers, totalItems: 2, status: 200 }));
    spyOn(TestBed.inject(CoachServiceImpl), 'findCoachsListe').and.returnValue(of({ results: [], totalItems: 0, status: 200 } as any));
    fixture = TestBed.createComponent(GroupsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.user = admin;
  });

  it('charge tous les groupes du projet en une requête légère (sans membres) et les range par coach', () => {
    expect(TestBed.inject(GroupeServiceImpl).findParCoach).toHaveBeenCalledWith(6);
    expect(component.nbMembres(component.groupes[0])).toBe(4);
    expect(component.blocs.map(b => b.nom)).toEqual(['Ancien coach', 'TALL Amadou']);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.list-count').textContent).toContain('2 coach(s)');
  });

  it('Compacte replie tout ; Détaillée déplie coachs et groupes ; « Déplier les coachs » n’ouvre que les coachs', () => {
    component.changerVue('detaillee');
    expect(component.ouvertsCoach.size).toBe(2);
    expect(component.ouvertsGroupe.size).toBe(2);
    component.changerVue('compacte');
    expect(component.ouvertsCoach.size + component.ouvertsGroupe.size).toBe(0);
    component.basculerCoachs();
    expect(component.ouvertsCoach.size).toBe(2);
    expect(component.ouvertsGroupe.size).toBe(0);
  });

  it('enregistre la thématique d’un groupe', () => {
    const g = component.groupes[0];
    const themes = TestBed.inject(ThemeServiceImpl);
    spyOn(themes, 'findAll').and.returnValue(of({ results: [{ id: 2, libelle: 'Recrutement' }] } as any));
    const save = spyOn(themes, 'assignThemes').and.returnValue(of({ data: 0 }));
    component.ouvrirTheme(g);
    component.themeChoice = 2;
    component.enregistrerTheme();
    expect(save).toHaveBeenCalledWith({ liste: 6, assignments: [{ groupe: 12, theme: 2 }] });
    expect(g.theme).toBe('Recrutement');
  });

  it('garde la thématique quand l’enregistrement échoue', () => {
    const g = { ...component.groupes[0], themeId: 1, theme: 'Incubateur' };
    spyOn(TestBed.inject(ThemeServiceImpl), 'findAll').and.returnValue(of({ results: [] } as any));
    component.ouvrirTheme(g);
    component.themeChoice = 2;
    spyOn(TestBed.inject(ThemeServiceImpl), 'assignThemes').and.returnValue(throwError(() => ({ error: { error: 'Liste verrouillée' } })));
    component.enregistrerTheme();
    expect(g.themeId).toBe(1);
    expect(component.erreur).toBe('Liste verrouillée');
  });

  it('change le coach et la salle ensemble, et met à jour les autres groupes de la salle', () => {
    spyOn(TestBed.inject(CoachServiceImpl), 'findAllExceptOne').and.returnValue(of({ results: [{ id: 4, nom: 'TALL', prenom: 'Amadou', salles: [{ id: 3, libelle: '203' }] }] } as any));
    const save = spyOn(TestBed.inject(GroupeServiceImpl), 'changerGrpCoach').and.returnValue(of({ data: 12, status: 200, message: 'OK',
      group: { id: 12, coach: 'TALL Amadou', salle: '203' }, roomGroups: [{ id: 12, salle: '203' }, { id: 13, salle: '203' }] }));
    const g = component.groupes[0];
    component.ouvrirCoach(g, 'coach');
    component.newCoach = 4;
    component.choisirCoach();
    expect(component.newCoachRoom).toBe(3);
    component.changerCoach();
    expect(save).toHaveBeenCalledWith(12, 4, 3);
    expect(g.coach).toBe('TALL Amadou');
    expect(component.groupes[1].salle).toBe('203');
  });

  it('demande la salle unique quand le coach en a plusieurs, et garde l’ancien coach si le serveur refuse', () => {
    spyOn(TestBed.inject(CoachServiceImpl), 'findAllExceptOne').and.returnValue(of({ results: [{ id: 4, nom: 'TALL', prenom: 'A', salles: [{ id: 2, libelle: '202' }, { id: 3, libelle: '203' }] }] } as any));
    const save = spyOn(TestBed.inject(GroupeServiceImpl), 'changerGrpCoach').and.returnValue(throwError(() => ({ error: { error: 'Ce coach n’a pas de salle.' } })));
    const g = component.groupes[0];
    component.ouvrirCoach(g, 'coach');
    component.newCoach = 4; component.choisirCoach();
    component.changerCoach();
    expect(save).not.toHaveBeenCalled();
    expect(component.erreur).toBe('Choisissez la salle unique du coach pour tous ses groupes.');
    component.newCoachRoom = 3;
    component.changerCoach();
    expect(g.coach).toBe('Ancien coach');
    expect(component.erreur).toBe('Ce coach n’a pas de salle.');
  });

  it('« Déplacer le groupe » par la salle : le coach de la salle suit', () => {
    spyOn(TestBed.inject(CoachServiceImpl), 'findAllExceptOne').and.returnValue(of({ results: [{ id: 4, nom: 'TALL', prenom: 'A', salles: [{ id: 3, libelle: '203' }] }, { id: 5, nom: 'FALL', prenom: 'B', salles: [{ id: 9, libelle: '101' }] }] } as any));
    component.ouvrirCoach(component.groupes[0], 'deplacer');
    component.deplacerPar = 'salle';
    expect(component.sallesAvecCoach.map(s => `${s.libelle} — ${s.coachNom}`)).toEqual(['101 — FALL B', '203 — TALL A']);
    component.newSalle = 3; component.choisirSalle();
    expect([component.newCoach, component.newCoachRoom]).toEqual([4, 3]);
  });

  it('propose tous les groupes du projet comme destination d’un membre, sauf le sien', () => {
    spyOn(TestBed.inject(GroupeServiceImpl), 'findTransferTargets').and.returnValue(of({ status: 200, totalItems: 3, results: [
      { id: 12, libelle: 'G12', coach: null }, { id: 13, libelle: 'G13', coach: 'TALL' }, { id: 14, libelle: 'G14', coach: null }] }));
    component.ouvrirTransfert(etd(55, 'BA'), component.groupes[0]);
    expect(component.transferTargets.map(g => g.id)).toEqual([13, 14]);
  });

  it('déplacer un membre propose « Annuler », qui le remet dans son groupe', async () => {
    spyOn(TestBed.inject(GroupeServiceImpl), 'findTransferTargets').and.returnValue(of({ status: 200, totalItems: 1, results: [{ id: 13, libelle: 'Groupe 13', coach: null }] }));
    const transfer = spyOn(TestBed.inject(EtudiantServiceImpl), 'transferEtudiant').and.returnValue(of({ data: 0, message: '', status: 200 }));
    const undo = spyOn(TestBed.inject(NotifyService), 'successUndo').and.resolveTo(true);
    component.ouvrirTransfert(etd(55, 'BA'), component.groupes[0]);
    component.transferDest = 13;
    component.transferer();
    await fixture.whenStable();
    expect(undo).toHaveBeenCalledWith('Membre déplacé vers Groupe 13.');
    expect(transfer.calls.allArgs()).toEqual([[55, 13], [55, 12]]);
  });

  it('la recherche est faite par le serveur (membres compris)', fakeAsync(() => {
    component.filtres.texte = 'TALL';
    component.rechercher();
    tick(300);
    expect(TestBed.inject(GroupeServiceImpl).findParCoach).toHaveBeenCalledWith(6, 'TALL');
    expect(component.blocs.map(b => b.nom)).toEqual(['TALL Amadou']);
    component.reinitialiser();
    expect(component.blocs.length).toBe(2);
  }));

  it('charge les membres à l’ouverture d’un groupe : tous les groupes du coach en une requête', () => {
    const findAll = spyOn(TestBed.inject(GroupeServiceImpl), 'findAll').and.returnValue(of({ results: [{ ...grp(12, 'Ancien coach', '201'), etudiants: [etd(1, 'DIOP'), etd(2, 'FALL')] }], totalItems: 1, status: 200 }));
    const bloc = component.blocs[0];
    component.basculerGroupe(bloc, bloc.groupes[0]);
    expect(findAll).toHaveBeenCalledWith(6, 0, 200, { coach: 3 });
    expect(component.membresDe(bloc.groupes[0]).map(m => m.nom)).toEqual(['DIOP', 'FALL']);
    component.basculerGroupe(bloc, bloc.groupes[0]);
    component.basculerGroupe(bloc, bloc.groupes[0]);
    expect(findAll).toHaveBeenCalledTimes(1);
  });

  it('menu ⋯ d’un coach : rotation, export de ses groupes, émargement d’une journée', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const exp = spyOn(TestBed.inject(ProjetExportService), 'exporterCoach');
    spyOn(TestBed.inject(JourServiceImpl), 'findAllListe').and.returnValue(of({ results: [{ id: 3, libelle: 'J1', date: '2026-11-18' }] } as any));
    const bloc = component.blocs[0];
    component.rotation(bloc);
    expect(navigate).toHaveBeenCalledWith(['/app/projets', 6, 'groupes', 'rotation'], { queryParams: { coach: 3 } });
    component.exporterCoach(bloc);
    expect(exp).toHaveBeenCalledWith(6, 3, 'GEW - Groupes de Ancien coach.xlsx');
    component.ouvrirEmargement(bloc);
    expect(component.jourChoisi).toBe(3);
    component.allerEmargement();
    expect(localStorage.getItem('jrListe')).toBe('3');
    expect(navigate).toHaveBeenCalledWith(['/app/projets', 6, 'journees', 'emargement'], { queryParams: { coach: 3 } });
  });
});
