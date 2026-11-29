import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { AccueilComponent, alertesProjet, resumerProjet } from './accueil.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { ThemeServiceImpl } from '../../services/impl/theme.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { PermissionServiceImpl } from '../../services/impl/permission.service.impl';
import { MonitoringServiceImpl } from '../../services/impl/monitoring.service.impl';
import { NotifyService } from '../../services/notify.service';
import { JourModel } from '../../models/jour.model';
import { ListeModel } from '../../models/liste.model';

const projet = (id: number, libelle: string, isImport = false): ListeModel =>
  ({ id, libelle, isImport, isArchived: false, isComplet: false, date: '20-11-2026', annee: 1, ecole: 'ISM', ecoleId: 1, count: 40, critere: null });
const pt = (faits: number, attendus: number) => ({ moi: { pointee: false, le: null }, attendus, faits, pointes: [] });
const jours: JourModel[] = [
  { id: 1, libelle: 'Journée 1', date: '2026-11-24', pointage: pt(4, 4) },
  { id: 2, libelle: 'Journée 2', date: '2026-11-26', pointage: pt(2, 4) },
  { id: 3, libelle: 'Journée 3', date: '2026-12-02', pointage: pt(0, 4) },
];
const groupes = [
  { id: 1, libelle: 'G1', coach: 'Awa', salle: '101', theme: 'Eau', note: 14 },
  { id: 2, libelle: 'G2', coach: 'Awa', salle: '101', theme: 'Eau', note: 0 },
] as any[];

describe('AccueilComponent', () => {
  let fixture: ComponentFixture<AccueilComponent>;
  let c: AccueilComponent;

  it('résume l’avancement et l’étape à ouvrir', () => {
    const p = resumerProjet(projet(7, 'GEW'), groupes, jours, 0, new Date(2026, 10, 26));
    expect(p.terminees).toBe(3);                     // groupes, coachs, thématiques
    expect(p.etape?.cle).toBe('journees');           // pointage incomplet : à surveiller
    const a = alertesProjet(p, new Date(2026, 10, 26));
    expect(a.map(x => x.texte)).toEqual(['Journée 2 : 2 coachs n’ont pas pointé', '1 groupe sans note']);
    expect(a[0].lien).toBe('/app/projets/7/journees/2');
    expect(a[1].lien).toBe('/app/projets/7/notes');
    expect(a[0].sous).toBe('GEW · 26-11-2026');
    expect(a[0].action).toBe('Voir l’émargement');
    expect(a[1].sous).toBe('GEW · étape 5');
  });

  it('pas d’alerte de notes avant la première journée', () => {
    const p = resumerProjet(projet(7, 'GEW'), groupes, jours, 0, new Date(2026, 10, 1));
    expect(alertesProjet(p, new Date(2026, 10, 1))).toEqual([]);
  });

  async function creer(role: string) {
    localStorage.clear();
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [AccueilComponent] }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: 1, username: 'admin', role, ecole: [], ecoleT: [] });
    spyOn(TestBed.inject(AuthServiceImpl), 'can').and.returnValue(true);
    spyOn(TestBed.inject(ListeServiceImpl), 'findAll').and.callFake(((...a: unknown[]) => of(a[6]
      ? { totalItems: 1, results: [{ ...projet(3, 'Ancien'), isArchived: true }] }
      : { totalItems: 2, results: [projet(7, 'GEW'), projet(8, 'Import L3', true)] })) as any);
    spyOn(TestBed.inject(GroupeServiceImpl), 'findParCoach').and.returnValue(of({ results: groupes } as any));
    spyOn(TestBed.inject(GroupeServiceImpl), 'findClassement').and.returnValue(of({ results: [] } as any));
    spyOn(TestBed.inject(JourServiceImpl), 'findAllListe').and.returnValue(of({ results: jours } as any));
    spyOn(TestBed.inject(JourServiceImpl), 'addJour').and.returnValue(of({ data: 0, message: 'ok' }));
    spyOn(TestBed.inject(EcoleServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 1, libelle: 'ISM', isArchived: false }, { id: 2, libelle: 'X', isArchived: true }] } as any));
    spyOn(TestBed.inject(AnneeServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 1, libelle: '2026-2027', isArchived: false }] } as any));
    spyOn(TestBed.inject(ThemeServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 1 }, { id: 2 }] } as any));
    spyOn(TestBed.inject(CoachServiceImpl), 'findAllPg').and.returnValue(of({ totalItems: 48, results: [] } as any));
    spyOn(TestBed.inject(UserServiceImpl), 'findAllPg').and.returnValue(of({ totalItems: 12, results: [] } as any));
    spyOn(TestBed.inject(UserServiceImpl), 'findDetails').and.returnValue(of({ results: { prenom: 'Salla' } } as any));
    spyOn(TestBed.inject(PermissionServiceImpl), 'roles').and.returnValue(of({ results: [{}, {}, {}, {}] } as any));
    spyOn(TestBed.inject(MonitoringServiceImpl), 'stats').and.returnValue(of({ results: { compteurs: { total: 23, erreurs: 7 } } } as any));
    spyOn(TestBed.inject(NotifyService), 'success');
    fixture = TestBed.createComponent(AccueilComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('administrateur : six cartes, projets en cours, alertes', async () => {
    await creer('ROLE_ADMIN');
    const t = fixture.nativeElement.textContent as string;
    expect(t).toContain('Bonjour Salla');
    expect(c.cartes.length).toBe(6);
    // L'API refuse les pages de plus de 250 éléments (« Pagination invalide »).
    expect((TestBed.inject(ListeServiceImpl).findAll as jasmine.Spy).calls.allArgs().every(a => (a[7] as number) <= 250)).toBeTrue();
    expect(c.cartes[0].precision).toBe('2 actifs · 1 archivé(s) · 2 générés · 1 importé(s)');
    expect(c.cartes[0].valeur).toBe(3);
    expect(c.cartes.find(x => x.cle === 'organisations')?.valeur).toBe(1);
    expect(c.cartes.find(x => x.cle === 'utilisateurs')?.precision).toBe('4 rôles');
    expect(c.enCours.length).toBe(2);
    expect(t).toContain('Activité des 24 h : 23 actions, 7 erreurs');
    expect(t).toContain('Voir l’émargement');
    expect(t).toContain('2 groupes · créé le 20-11-2026');
    expect(t).toContain('Visible par les administrateurs');
  });

  it('responsable : seulement la carte des projets, pas d’alerte d’activité', async () => {
    await creer('ROLE_ECOLE_ADMIN');
    expect(c.cartes.map(x => x.cle)).toEqual(['projets']);
    expect(c.alertes.some(a => a.lien === '/app/monitoring')).toBeFalse();
  });

  it('planifie une journée', async () => {
    await creer('ROLE_ADMIN');
    c.planifier();
    c.planProjet = 7;
    c.planDate = '2026-12-10';
    expect(c.nomPlanifie).toBe('Journée 4');
    c.enregistrerJournee();
    expect(TestBed.inject(JourServiceImpl).addJour).toHaveBeenCalledWith(7, { year: 2026, month: '12', day: '10' });
    expect(TestBed.inject(NotifyService).success).toHaveBeenCalledWith('Journée 4 créée dans GEW.');
  });
});
