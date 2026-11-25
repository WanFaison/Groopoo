import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { ProjetsComponent } from './projets.component';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { NotifyService } from '../../services/notify.service';
import { ListeReuseService } from '../../services/liste-reuse.service';
import { ListeModel } from '../../models/liste.model';
import { LogUser } from '../../models/user.model';

const projet = (id: number, libelle: string, extra: Partial<ListeModel> = {}): ListeModel => ({
  id, libelle, critere: null, annee: 1, ecole: 'ISM', ecoleId: 1, date: '20-11-2026', count: 10,
  isComplet: false, isArchived: false, ...extra,
});
const page = (items: ListeModel[], total = items.length) => ({ results: items, totalItems: total, totalPages: 1, currentPage: 0, status: 200 });

describe('ProjetsComponent', () => {
  let fixture: ComponentFixture<ProjetsComponent>;
  let component: ProjetsComponent;
  let el: HTMLElement;
  let listes: jasmine.SpyObj<ListeServiceImpl>;
  let notify: jasmine.SpyObj<NotifyService>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let user: LogUser;

  function create(u: LogUser, etat: string | null = null) {
    user = u;
    params = new BehaviorSubject(convertToParamMap(etat ? { etat } : {}));
    listes = jasmine.createSpyObj('ListeServiceImpl', ['findAll', 'modifListe', 'deleteListe', 'transferListe']);
    listes.findAll.and.callFake((_p, _k, _a, _e, _c, _co, archived) =>
      of(archived ? page([projet(9, 'Ancien', { isArchived: true })], 1) : page([projet(1, 'GEW 2026-2027', { isImport: true }), projet(2, 'Hackathon', { isComplet: true })])) as never);
    listes.modifListe.and.returnValue(of({}));
    listes.deleteListe.and.returnValue(of({ message: '', data: null, status: 200 }));
    notify = jasmine.createSpyObj('NotifyService', ['success', 'successUndo', 'error', 'warning']);
    notify.successUndo.and.resolveTo(false);
    TestBed.configureTestingModule({
      imports: [ProjetsComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
        { provide: ListeServiceImpl, useValue: listes },
        { provide: AnneeServiceImpl, useValue: { findAll: () => of({ results: [] }) } },
        { provide: EcoleServiceImpl, useValue: { findAll: () => of({ results: [{ id: 3, libelle: 'ISM Dakar' }] }) } },
        { provide: AuthServiceImpl, useValue: { getUser: () => user, can: (p: string, u?: LogUser) => u?.role === 'ROLE_ADMIN' || (u?.permissions ?? []).includes(p) } },
        { provide: NotifyService, useValue: notify },
        { provide: ListeReuseService, useValue: { prepare: () => of([]) } },
      ],
    });
    fixture = TestBed.createComponent(ProjetsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  const admin: LogUser = { id: 1, username: 'wan', role: 'ROLE_ADMIN', ecole: [], ecoleT: [] };
  const coach: LogUser = { id: 5, username: 'coach', role: 'ROLE_COACH', ecole: [], ecoleT: [], permissions: ['NOTES'] };

  it('affiche les projets avec le badge Importé, le statut et les compteurs Actifs / Archivés', () => {
    create(admin);
    expect(el.querySelector('h1')?.textContent).toContain('Projets');
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Importé');
    expect(rows[1].textContent).toContain('Verrouillé');
    const segment = el.querySelector('.segment')?.textContent?.replace(/\s+/g, ' ');
    expect(segment).toContain('Actifs 2');
    expect(segment).toContain('Archivés 1');
  });

  it('« Réinitialiser » reste visible et vide les filtres', () => {
    create(admin);
    const lien = el.querySelector('.btn-reset') as HTMLButtonElement;
    expect(lien.textContent?.trim()).toBe('Réinitialiser');
    component.keyword = 'gew';
    component.annee = 4;
    lien.click();
    expect(component.keyword).toBe('');
    expect(component.annee).toBe(0);
    expect(notify.success).toHaveBeenCalledWith('Filtres réinitialisés.');
  });

  it('montre la vue Archivés avec ?etat=archives', () => {
    create(admin, 'archives');
    expect(component.etat).toBe('archives');
    expect(el.querySelector('tbody tr')?.textContent).toContain('Ancien');
  });

  it('un coach ne voit ni le segment Archivés ni « Nouveau projet »', () => {
    create(coach, 'archives');
    expect(component.etat).toBe('actifs');
    expect(el.querySelector('.segment')).toBeNull();
    expect(el.textContent).not.toContain('Nouveau projet');
    expect(listes.findAll.calls.mostRecent().args.slice(4)).toEqual([1, 5, 0]);
  });

  it('filtre pendant la frappe après 300 ms', fakeAsync(() => {
    create(admin);
    listes.findAll.calls.reset();
    component.keyword = 'gew';
    component.rechercher();
    tick(299);
    expect(listes.findAll).not.toHaveBeenCalled();
    tick(1);
    expect(listes.findAll.calls.first().args[1]).toBe('gew');
  }));

  it('le menu ⋯ propose les actions dans l’ordre, Supprimer en dernier', () => {
    create(admin);
    (el.querySelector('.btn-dots') as HTMLButtonElement).click();
    fixture.detectChanges();
    const items = Array.from(el.querySelectorAll('.action-menu [role=menuitem]')).map(b => b.textContent?.replace(/\s+/g, ' ').trim());
    expect(items).toEqual(['Ouvrir', 'Réutiliser Nouveau projet avec ces membres', 'Déplacer vers… Autre organisation', 'Verrouiller…', 'Archiver', 'Supprimer…']);
  });

  it('la suppression exige le nom exact du projet', () => {
    create(admin);
    component.ouvrirDialogue('supprimer', projet(1, 'GEW 2026-2027'));
    fixture.detectChanges();
    const bouton = () => Array.from(el.querySelectorAll('app-dialog .btn-danger'))[0] as HTMLButtonElement;
    expect(bouton().disabled).toBeTrue();
    component.nomSaisi = 'GEW 2026';
    fixture.detectChanges();
    expect(bouton().disabled).toBeTrue();
    component.nomSaisi = 'GEW 2026-2027';
    fixture.detectChanges();
    expect(bouton().disabled).toBeFalse();
    bouton().click();
    expect(listes.deleteListe).toHaveBeenCalledWith(1);
  });

  it('archiver propose « Annuler », qui restaure le projet', async () => {
    create(admin);
    notify.successUndo.and.resolveTo(true);
    await component.basculerArchive(projet(1, 'GEW 2026-2027'));
    await fixture.whenStable();
    expect(notify.successUndo).toHaveBeenCalledWith('Projet « GEW 2026-2027 » archivé.');
    expect(listes.modifListe.calls.allArgs()).toEqual([[1, 'archive'], [1, 'archive']]);
  });

  it('ouvre le projet au clic sur la ligne', () => {
    create(admin);
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    (el.querySelector('tbody tr') as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith('/app/projets/1/groupes');
  });
});
