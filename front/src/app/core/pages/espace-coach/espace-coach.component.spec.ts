import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { EspaceCoachComponent, journeeEnCours, nomSalle } from './espace-coach.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { SalleServiceImpl } from '../../services/impl/salle.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { AbsenceImplService } from '../../services/impl/absence.service.impl';
import { NotifyService } from '../../services/notify.service';
import { JourModel } from '../../models/jour.model';

const pointage = (moi: boolean) => ({ moi: { pointee: moi, le: moi ? '2026-11-26T08:05:00+01:00' : null }, attendus: 2, faits: moi ? 1 : 0, pointes: moi ? [{ id: 4, nom: 'Awa', le: '2026-11-26T08:05:00+01:00', coach: true }] : [] });
const jours: JourModel[] = [
  { id: 1, libelle: 'Journée 1', date: '2026-11-24', pointage: pointage(true) },
  { id: 2, libelle: 'Journée 2', date: '2026-11-26', pointage: pointage(false) },
  { id: 3, libelle: 'Journée 3', date: '2026-11-28', pointage: pointage(false) },
];

describe('EspaceCoachComponent', () => {
  let fixture: ComponentFixture<EspaceCoachComponent>;
  let c: EspaceCoachComponent;

  async function creer(role: string) {
    localStorage.clear();
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [EspaceCoachComponent] }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: 4, username: 'adiop', role, ecole: [], ecoleT: [] });
    spyOn(TestBed.inject(AuthServiceImpl), 'can').and.returnValue(true);
    spyOn(TestBed.inject(ListeServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 7, libelle: 'GEW', isArchived: false, isComplet: false }] } as any));
    spyOn(TestBed.inject(CoachServiceImpl), 'findCoachsListe').and.returnValue(of({ results: [
      { id: 4, nom: 'Diop', prenom: 'Awa', salles: [{ id: 9, libelle: '101' }], nbGroupes: 2 },
      { id: 5, nom: 'Fall', prenom: 'Modou', salles: [], nbGroupes: 1 }] } as any));
    spyOn(TestBed.inject(SalleServiceImpl), 'findByList').and.returnValue(of({ results: [{ id: 9, libelle: '101', etage: 'Etage 1', ecole: 'Ecole de management' }] } as any));
    spyOn(TestBed.inject(JourServiceImpl), 'findAllListe').and.returnValue(of({ results: jours.map(j => ({ ...j })) } as any));
    spyOn(TestBed.inject(GroupeServiceImpl), 'findAll').and.returnValue(of({ results: [
      { id: 11, libelle: 'G1', note: 14, salle: '101', etudiants: [{ id: 1, nom: 'Seck', prenom: 'Khady', matricule: 'M1', classe: 'L2' }] },
      { id: 12, libelle: 'G2', note: 0, salle: '101', etudiants: [] }] } as any));
    spyOn(TestBed.inject(GroupeServiceImpl), 'findByJour').and.returnValue(of({ results: [
      { id: 11, libelle: 'G1', etudiants: [{ id: 1, nom: 'Seck', prenom: 'Khady', matricule: 'M1', classe: 'L2', groupe: 11, emargement1: true, emargement2: false }] }] } as any));
    spyOn(TestBed.inject(NotifyService), 'success');
    fixture = TestBed.createComponent(EspaceCoachComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('choisit la journée du jour, sinon la dernière passée', () => {
    expect(journeeEnCours(jours, new Date(2026, 10, 26))?.id).toBe(2);
    expect(journeeEnCours(jours, new Date(2026, 10, 27))?.id).toBe(2);
    expect(journeeEnCours(jours, new Date(2026, 10, 1))?.id).toBe(1);
    expect(nomSalle('Salle 101')).toBe('Salle 101');
  });

  it('coach : salle, groupes et journée en cours', async () => {
    await creer('ROLE_COACH');
    const t = fixture.nativeElement.textContent as string;
    expect(t).toContain('Bonjour Awa Diop');
    expect(t).toContain('Salle 101');
    expect(t).toContain('Etage 1 · Ecole de management');
    expect(c.groupes.length).toBe(2);
    expect(c.coachs.map(x => x.id)).toEqual([4]);
    expect(c.nbAbsences).toBe(1);
  });

  it('enregistre l’appel « Tous présents »', async () => {
    await creer('ROLE_COACH');
    c.jour = c.jours.find(j => j.id === 2);
    const send = spyOn(TestBed.inject(AbsenceImplService), 'sendAbsences').and.returnValue(of({}));
    spyOn(TestBed.inject(JourServiceImpl), 'findJour').and.returnValue(of({ result: jours[1] } as any));
    c.tousPresents();
    expect(c.nbAbsences).toBe(0);
    c.enregistrerAppel();
    expect(send).toHaveBeenCalledWith({ jour: 2, absences: [{ id: 1, emargement1: true, emargement2: true }] });
  });

  it('pointe la présence du coach', async () => {
    await creer('ROLE_COACH');
    c.jour = c.jours.find(j => j.id === 2);
    const set = spyOn(TestBed.inject(JourServiceImpl), 'setPointage').and.returnValue(of({ message: '', data: pointage(true) }));
    c.pointer();
    expect(set).toHaveBeenCalledWith(2, true);
    expect(c.pointe.ok).toBeTrue();
  });

  it('enregistre les notes et refuse une note hors barème', async () => {
    await creer('ROLE_COACH');
    const save = spyOn(TestBed.inject(ListeServiceImpl), 'setNotes').and.returnValue(of({}));
    c.saisirNote(c.groupes[1], '25');
    expect(c.nbNotesErreur).toBe(1);
    c.enregistrerNotes();
    expect(save).not.toHaveBeenCalled();
    c.saisirNote(c.groupes[1], '15,5');
    c.enregistrerNotes();
    expect(save).toHaveBeenCalledWith({ notes: [{ id: 12, note: 15.5 }] });
    expect(c.groupes[1].note).toBe(15.5);
  });

  it('administrateur : démonstration en lecture seule', async () => {
    await creer('ROLE_ADMIN');
    expect(c.demo).toBeTrue();
    expect(c.peutAppel).toBeFalse();
    expect(c.peutNoter).toBeFalse();
    expect(c.coachs.map(x => x.id)).toEqual([4, 5]);
    expect(fixture.nativeElement.textContent).toContain('Démonstration');
  });
});
