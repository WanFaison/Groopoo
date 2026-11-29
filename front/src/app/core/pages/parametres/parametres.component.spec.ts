import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { ParametresComponent } from './parametres.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { EtageServiceImpl } from '../../services/impl/etage.service.impl';
import { SalleServiceImpl } from '../../services/impl/salle.service.impl';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { ThemeServiceImpl } from '../../services/impl/theme.service.impl';
import { ParametreService } from '../../services/parametre.service';
import { NotifyService } from '../../services/notify.service';

describe('ParametresComponent', () => {
  let fixture: ComponentFixture<ParametresComponent>;
  let c: ParametresComponent;
  let data: BehaviorSubject<Record<string, unknown>>;
  let params: ParametreService;
  let notify: NotifyService;

  beforeEach(async () => {
    localStorage.clear();
    data = new BehaviorSubject<Record<string, unknown>>({ onglet: 'lieux' });
    await TestBed.configureTestingModule({
      providers: [...applicationTestProviders(), { provide: ActivatedRoute, useValue: { data } }],
      imports: [ParametresComponent],
    }).compileComponents();
    spyOn(TestBed.inject(AuthServiceImpl), 'getUser').and.returnValue({ id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: [], ecoleT: [] });
    spyOn(TestBed.inject(EcoleServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 1, libelle: 'Ecole de management', isArchived: false }, { id: 2, libelle: 'ISM', isArchived: false }] } as any));
    spyOn(TestBed.inject(EtageServiceImpl), 'findAllByEcole').and.returnValue(of({ results: [{ id: 10, libelle: 'Etage 1', ecole: 'Ecole de management' }, { id: 11, libelle: 'Etage 2', ecole: '' }] } as any));
    spyOn(TestBed.inject(SalleServiceImpl), 'findByEcole').and.returnValue(of({ results: [
      { id: 100, libelle: '101', etage: 'Etage 1', ecole: '', etageId: 10 },
      { id: 101, libelle: '201', etage: 'Etage 2', ecole: '', etageId: 11 },
    ] } as any));
    spyOn(TestBed.inject(AnneeServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 5, libelle: '2026-2027' }] } as any));
    spyOn(TestBed.inject(ThemeServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 7, libelle: 'Recrutement' }] } as any));
    params = TestBed.inject(ParametreService);
    notify = TestBed.inject(NotifyService);
    spyOn(notify, 'success');
    fixture = TestBed.createComponent(ParametresComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  const texte = () => fixture.nativeElement.textContent as string;

  it('affiche Organisations → Étages → Salles en cascade', () => {
    expect(c.ecole?.id).toBe(1);
    expect(c.etage?.id).toBe(10);
    expect(c.sallesEtage.map(s => s.libelle)).toEqual(['101']);
    c.choisirEtage({ id: 11, libelle: 'Etage 2' });
    expect(c.sallesEtage.map(s => s.libelle)).toEqual(['201']);
    fixture.detectChanges();
    expect(texte()).toContain('Etage 2 · Ecole de management');
    const ajout = [...fixture.nativeElement.querySelectorAll('button[title]')].map((b: HTMLElement) => b.getAttribute('title'));
    expect(ajout).toContain('Ajouter une salle à « Etage 2 » (Ecole de management)');
  });

  it('ajoute une salle à l’étage choisi', () => {
    const add = spyOn(TestBed.inject(SalleServiceImpl), 'addSalle').and.returnValue(of({ data: 0 }));
    c.ouvrirSaisie('salle');
    c.libelle = ' 102 ';
    c.enregistrer();
    expect(add).toHaveBeenCalledWith({ libelle: '102', etage: 10 });
    expect(c.fenetre).toBeNull();
    expect(notify.success).toHaveBeenCalledWith('« 102 » ajouté.');
  });

  it('signale un doublon sans fermer la fenêtre', () => {
    spyOn(TestBed.inject(EcoleServiceImpl), 'addEcole').and.returnValue(of({ data: 1 }));
    c.ouvrirSaisie('ecole');
    c.libelle = 'ISM';
    c.enregistrer();
    expect(c.fenetre).toBe('saisie');
    expect(c.erreur).toContain('existe déjà');
  });

  it('élément utilisé : liste les dépendances et ne permet qu’« Archiver »', () => {
    spyOn(params, 'dependances').and.returnValue(of({ utilise: true, dependances: ['3 projets', '2 étages ou salles rattachés'] }));
    const del = spyOn(params, 'supprimer');
    c.ouvrirSuppression('ecole', { id: 1, libelle: 'Ecole de management' });
    fixture.detectChanges();
    expect(texte()).toContain('3 projets · 2 étages ou salles rattachés');
    const boutons = [...document.querySelectorAll('button')].map(b => b.textContent?.trim());
    expect(boutons).toContain('Archiver');
    // « Supprimer » reste visible mais désactivé (planche Dialogues : suppression impossible).
    const sup = [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Supprimer') as HTMLButtonElement;
    expect(sup.disabled).toBeTrue();
    c.supprimer();
    expect(del).not.toHaveBeenCalled();
  });

  it('élément libre : suppression définitive', () => {
    spyOn(params, 'dependances').and.returnValue(of({ utilise: false, dependances: [] }));
    const del = spyOn(params, 'supprimer').and.returnValue(of({ message: '', data: 0 }));
    c.ouvrirSuppression('salle', { id: 100, libelle: '101' });
    fixture.detectChanges();
    expect(texte()).toContain('La suppression est définitive.');
    c.supprimer();
    expect(del).toHaveBeenCalledWith('salle', 100);
    expect(notify.success).toHaveBeenCalledWith('« 101 » supprimé.');
  });

  it('archive puis rétablit avec « Annuler »', async () => {
    spyOn(params, 'dependances').and.returnValue(of({ utilise: true, dependances: ['1 projet'] }));
    const arch = spyOn(params, 'archiver').and.returnValue(of({ message: '', data: 0 }));
    spyOn(notify, 'successUndo').and.resolveTo(true);
    c.ouvrirSuppression('theme', { id: 7, libelle: 'Recrutement' });
    c.archiver();
    await fixture.whenStable();
    expect(notify.successUndo).toHaveBeenCalledWith('Élément archivé : il n’apparaît plus dans les nouveaux projets.');
    expect(arch.calls.allArgs()).toEqual([['theme', 7], ['theme', 7, false]]);
  });

  it('onglet Pédagogie : années et thématiques', () => {
    data.next({ onglet: 'pedagogie' });
    fixture.detectChanges();
    expect(texte()).toContain('2026-2027');
    expect(texte()).toContain('Recrutement');
  });
});
