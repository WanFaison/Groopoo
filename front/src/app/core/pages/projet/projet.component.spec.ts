import { etatsEtapes, dateJour } from './projet.component';
import { GroupeModel } from '../../models/groupe.model';
import { JourModel } from '../../models/jour.model';
import { ANCIENS_ONGLETS } from '../../services/projet-nav.service';

const g = (extra: Partial<GroupeModel>): GroupeModel => ({ id: 1, libelle: 'G', liste: 1, listeT: 'P', etudiants: [], note: 0, ...extra });
const jour = (date: string, faits: number, attendus: number): JourModel =>
  ({ id: 1, libelle: 'J', date, pointage: { moi: { pointee: false, le: null }, attendus, faits, pointes: [] } });

describe('ProjetComponent — état des étapes', () => {
  const now = new Date(2026, 10, 24);

  it('Groupes, Coachs & salles, Thématiques, Notes', () => {
    const e = etatsEtapes([
      g({ coach: 'A', salle: 'S1', theme: 'T', note: 14 }),
      g({ coach: 'B', salle: 'S2', note: 0 }),
      g({}),
    ], [], 0, now);
    expect(e.groupes).toEqual(jasmine.objectContaining({ statut: 'fait', court: '3 groupes' }));
    expect(e.coachs).toEqual(jasmine.objectContaining({ statut: 'surveiller', court: '2/3' }));
    expect(e.thematiques).toEqual(jasmine.objectContaining({ statut: 'afaire', court: '1 réparties' }));
    expect(e.notes).toEqual(jasmine.objectContaining({ statut: 'afaire', court: '2 sans note' }));
    expect(e.finalistes).toEqual(jasmine.objectContaining({ statut: 'afaire', court: '0 retenus' }));
  });

  it('tout est terminé', () => {
    const e = etatsEtapes([g({ coach: 'A', salle: 'S', theme: 'T', note: 12 })], [jour('2026-11-20', 4, 4)], 2, now);
    expect([e.groupes, e.coachs, e.thematiques, e.journees, e.notes, e.finalistes].map(x => x.statut)).toEqual(['fait', 'fait', 'fait', 'fait', 'fait', 'fait']);
    expect(e.notes.court).toBe('complètes');
    expect(e.finalistes.court).toBe('2 retenus');
  });

  it('Journées : à surveiller si une journée passée a des coachs non pointés ; les journées futures ne comptent pas', () => {
    const e = etatsEtapes([], [jour('20-11-2026', 48, 48), jour('2026-11-21', 26, 48), jour('2026-12-01', 0, 48)], 0, now);
    expect(e.journees).toEqual(jasmine.objectContaining({ statut: 'surveiller', court: 'J2 : 26/48' }));
  });

  it('lit les formats de date des journées', () => {
    expect(dateJour('2026-11-20')?.getDate()).toBe(20);
    expect(dateJour('20/11/2026')?.getMonth()).toBe(10);
    expect(dateJour('n/a')).toBeNull();
  });

  it('les anciens onglets ont tous une adresse', () => {
    expect(Object.keys(ANCIENS_ONGLETS).map(Number)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(ANCIENS_ONGLETS[6]).toBe('journees/emargement');
  });
});
