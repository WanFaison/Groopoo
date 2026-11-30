import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { NotifyService } from '../../services/notify.service';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JuryServiceImpl } from '../../services/impl/jury.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { FinalistComponent } from './finalist.component';

describe('FinalistComponent', () => {
  let component: FinalistComponent;
  let fixture: ComponentFixture<FinalistComponent>;
  let groupes: GroupeServiceImpl;

  const vide = { status: 200, totalItems: 0, results: [] as any[] };

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [FinalistComponent] }).compileComponents();
    groupes = TestBed.inject(GroupeServiceImpl);
    fixture = TestBed.createComponent(FinalistComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.liste = 6;
    component.projet = { id: 6, libelle: 'Projet', isArchived: false, isComplet: false } as any;
    spyOn(TestBed.inject(AuthServiceImpl), 'can').and.returnValue(true);
  });

  it('affiche le top 100, même sans coach, avec le classement global', () => {
    const cl = spyOn(groupes, 'findClassement').and.returnValue(of({ status: 200, totalItems: 1, results: [{ id: 1, libelle: 'Groupe L3-CPD', note: 12 }] }));
    component.afficher('top');
    fixture.detectChanges();
    expect(cl).toHaveBeenCalledWith(6, 'global', 100);
    expect(fixture.nativeElement.textContent).toContain('Groupe L3-CPD');
    expect(fixture.nativeElement.textContent).toContain('Sans coach');
  });

  it('« Meilleurs par coach » applique le nombre choisi et refuse un nombre invalide', () => {
    const cl = spyOn(groupes, 'findClassement').and.returnValue(of(vide));
    component.n = 4;
    component.afficher('coach');
    expect(cl).toHaveBeenCalledWith(6, 'coach', 4);
    expect(component.description).toBe('Les 4 meilleurs groupes de chaque coach.');
    component.n = 0;
    component.afficher('coach');
    expect(component.erreur).toContain('entre 1 et 200');
    expect(component.nAffiche).toBe(4);
  });

  it('« Meilleurs par » : thématique ou jury au choix', () => {
    const cl = spyOn(groupes, 'findClassement').and.returnValue(of(vide));
    component.n = 2;
    component.par = 'theme';
    component.afficher('coach');
    expect(cl).toHaveBeenCalledWith(6, 'theme', 2);
    expect(component.description).toBe('Les 2 meilleurs groupes de chaque thématique.');
    component.par = 'jury';
    component.afficher('coach');
    expect(cl).toHaveBeenCalledWith(6, 'jury', 2);
  });

  it('montre les erreurs du classement', () => {
    spyOn(groupes, 'findClassement').and.returnValue(throwError(() => ({ error: { error: 'Classement indisponible' } })));
    component.afficher('top');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Classement indisponible');
  });

  it('affiche l’encadré « Classement provisoire » quand des groupes n’ont pas de note', () => {
    component.nbSansNote = 3;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Classement provisoire — 3 groupes n’ont pas encore de note.');
  });

  it('coche les groupes affichés puis enregistre toute la sélection', () => {
    spyOn(TestBed.inject(NotifyService), 'success');
    const save = spyOn(groupes, 'setFinalistes').and.returnValue(of({ message: '3 finaliste(s) enregistré(s)', data: 3 }));
    component.savedFinalIds = new Set([9]); component.finalIds = new Set([9]);
    component.groupes = [{ id: 1, libelle: 'A' }, { id: 2, libelle: 'B' }];
    component.cocherAffiches();
    expect(component.nbModifs).toBe(2);
    expect(component.tousCoches).toBeTrue();
    void component.enregistrer();
    expect(save).toHaveBeenCalledWith(6, [9, 1, 2]);
    expect(component.nbModifs).toBe(0);
  });

  it('montre le badge « Retenu » seulement pour les finalistes enregistrés', () => {
    component.chargement = false;
    component.groupes = [{ id: 1, libelle: 'A' }, { id: 2, libelle: 'B' }, { id: 3, libelle: 'C' }];
    component.savedFinalIds = new Set([1, 2]);
    component.finalIds = new Set([2, 3]);
    fixture.detectChanges();
    const lignes = [...fixture.nativeElement.querySelectorAll('tbody tr')].map((tr: any) => tr.textContent);
    expect(lignes[0]).toContain('sera retiré');
    expect(lignes[1]).toContain('Retenu');
    expect(lignes[2]).toContain('à enregistrer');
    expect(component.nbModifs).toBe(2);
    component.annuler();
    expect(component.nbModifs).toBe(0);
  });

  it('demande confirmation avant de quitter avec des modifications', async () => {
    expect(component.peutQuitter()).toBeTrue();
    component.finalIds = new Set([5]);
    const r = component.peutQuitter() as Promise<boolean>;
    expect(component.quitter).toBeTrue();
    component.repondreQuitter('quitter');
    expect(await r).toBeTrue();
  });

  it('exporte les finalistes selon la vue affichée', () => {
    const pending = new Subject<Blob>();
    const exp = spyOn(groupes, 'getFinalisteSheet').and.returnValue(pending);
    component.vue = 'coach'; component.nAffiche = 3;
    component.exporterFinalistes();
    expect(exp).toHaveBeenCalledWith(6, 'coach', 3);
    pending.complete();
  });

  it('compose le jury final depuis la fenêtre', () => {
    const jury = TestBed.inject(JuryServiceImpl);
    spyOn(jury, 'finalJury').and.returnValue(of({ status: 200, totalItems: 1, results: [{ id: 4, libelle: 'Jury Finaliste', coachs: [] }] } as any));
    spyOn(TestBed.inject(NotifyService), 'success');
    component.jury = { id: 4, libelle: 'Jury Finaliste', coachs: [{ id: 8, nom: 'Ba', prenom: 'Awa' } as any] };
    const retirer = spyOn(jury, 'removeCoach').and.returnValue(of({}));
    component.retirerDuJury(component.jury.coachs![0]);
    expect(retirer).toHaveBeenCalledWith(8, 4);
  });
});
