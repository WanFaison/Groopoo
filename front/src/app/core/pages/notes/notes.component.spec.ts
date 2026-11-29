import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { NotesComponent, lireNote, noteValide } from './notes.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { NotifyService } from '../../services/notify.service';

const g = (id: number, note: number, coachId: number, salleId: number) =>
  ({ id, libelle: 'Groupe ' + id, liste: 6, listeT: 'GEW', etudiants: [], note, coach: 'COACH ' + coachId, coachId, salle: String(200 + salleId), salleId });

describe('NotesComponent', () => {
  let fixture: ComponentFixture<NotesComponent>;
  let c: NotesComponent;
  let setNotes: jasmine.Spy;
  let role = 'ROLE_ADMIN';

  async function creer() {
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [NotesComponent] }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: role === 'ROLE_COACH' ? 7 : 1, username: 'u', role, ecole: [], ecoleT: [] });
    spyOn(TestBed.inject(AuthServiceImpl), 'can').and.returnValue(true);
    spyOn(TestBed.inject(ListeServiceImpl), 'findById').and.returnValue(of({ results: { id: 6, isComplet: false, isArchived: false } } as any));
    spyOn(TestBed.inject(GroupeServiceImpl), 'findParCoach').and.returnValue(of({ results: [g(1, 14, 7, 1), g(2, 0, 7, 1), g(3, 12, 8, 2)], totalItems: 3, status: 200 } as any));
    spyOn(TestBed.inject(JourServiceImpl), 'findAllListe').and.returnValue(of({ results: [
      { id: 4, libelle: 'Journée 1', date: '2026-11-17', pointage: { moi: { pointee: false, le: null }, attendus: 48, faits: 32, pointes: [] } }] } as any));
    setNotes = spyOn(TestBed.inject(ListeServiceImpl), 'setNotes').and.returnValue(of({}));
    spyOn(TestBed.inject(NotifyService), 'success');
    fixture = TestBed.createComponent(NotesComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => { localStorage.clear(); localStorage.setItem('newListe', '6'); localStorage.setItem('jwtToken', 'aaa.bbb.session-1'); });
  afterEach(() => { localStorage.clear(); role = 'ROLE_ADMIN'; });

  it('lit les notes saisies (virgule acceptée) et refuse hors de 0–20', () => {
    expect(lireNote('14,5')).toBe(14.5);
    expect(lireNote('')).toBeNull();
    expect([noteValide(0), noteValide(20), noteValide(20.5), noteValide(-1), noteValide(NaN)]).toEqual([true, true, false, false, false]);
  });

  it('affiche l’avertissement une seule fois par connexion', async () => {
    await creer();
    expect(c.avertissement).toBeTrue();
    c.fermerAvertissement();
    TestBed.resetTestingModule();
    await creer();
    expect(c.avertissement).toBeFalse();
    localStorage.setItem('jwtToken', 'aaa.bbb.session-2');
    TestBed.resetTestingModule();
    await creer();
    expect(c.avertissement).toBeTrue();
  });

  it('compte les groupes sans note et les filtre', async () => {
    await creer();
    expect(c.nbSansNote).toBe(1);
    c.vue = 'sans';
    expect(c.filtres.map(x => x.id)).toEqual([2]);
  });

  it('bloque l’enregistrement tant qu’une note est hors de 0–20, puis enregistre les modifiées', async () => {
    await creer();
    c.saisir(c.groupes[1], '15,5');
    c.saisir(c.groupes[2], '25');
    expect(c.nbModifs).toBe(2);
    expect(c.nbErreurs).toBe(1);
    await c.enregistrer();
    expect(setNotes).not.toHaveBeenCalled();
    c.saisir(c.groupes[2], '12');
    expect(c.nbModifs).toBe(1);
    await c.enregistrer();
    expect(setNotes).toHaveBeenCalledWith({ notes: [{ id: 2, note: 15.5 }] });
    expect(c.groupes[1].note).toBe(15.5);
    expect(c.nbModifs).toBe(0);
  });

  it('garde les saisies si le serveur refuse', async () => {
    await creer();
    setNotes.and.returnValue(throwError(() => ({ status: 403 })));
    spyOn(TestBed.inject(NotifyService), 'error').and.resolveTo();
    c.saisir(c.groupes[0], '16');
    expect(await c.enregistrer()).toBeFalse();
    expect(c.nbModifs).toBe(1);
  });

  it('demande confirmation avant de quitter avec des modifications', async () => {
    await creer();
    expect(c.peutQuitter()).toBeTrue();
    c.saisir(c.groupes[0], '16');
    const reponse = c.peutQuitter() as Promise<boolean>;
    expect(c.quitter).toBeTrue();
    c.repondreQuitter('quitter');
    expect(await reponse).toBeTrue();
    expect(c.nbModifs).toBe(0);
  });

  it('un coach voit d’abord ses propres groupes', async () => {
    role = 'ROLE_COACH';
    await creer();
    expect(c.coach).toBe(7);
    expect(c.filtres.map(x => x.id)).toEqual([1, 2]);
  });
});
