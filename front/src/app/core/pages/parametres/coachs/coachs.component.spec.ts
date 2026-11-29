import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { applicationTestProviders } from '../../../../../testing/providers';
import { ParamCoachsComponent, telephone } from './coachs.component';
import { CoachServiceImpl } from '../../../services/impl/coach.service.impl';
import { EcoleServiceImpl } from '../../../services/impl/ecole.service.impl';
import { NotifyService } from '../../../services/notify.service';

describe('ParamCoachsComponent', () => {
  let fixture: ComponentFixture<ParamCoachsComponent>;
  let c: ParamCoachsComponent;
  let coachs: CoachServiceImpl;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [ParamCoachsComponent] }).compileComponents();
    coachs = TestBed.inject(CoachServiceImpl);
    spyOn(TestBed.inject(EcoleServiceImpl), 'findAll').and.returnValue(of({ results: [{ id: 1, libelle: 'ISM', isArchived: false }] } as any));
    spyOn(coachs, 'findAllPg').and.returnValue(of({ results: [{ id: 3, nom: 'DIOP', prenom: 'Awa', tel: 'xx-xxx-xx-xx', email: 'awa@ism.sn', ecole: 'ISM' }], totalItems: 1, totalPages: 1, currentPage: 0 } as any));
    spyOn(TestBed.inject(NotifyService), 'success');
    fixture = TestBed.createComponent(ParamCoachsComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('affiche « — » pour un téléphone vide', () => {
    expect(telephone('xx-xxx-xx-xx')).toBe('—');
    expect(telephone('')).toBe('—');
    expect(telephone('77 123 45 67')).toBe('77 123 45 67');
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('—');
  });

  it('ajoute un coach et montre ses identifiants une seule fois', () => {
    spyOn(coachs, 'addCoach').and.returnValue(of({ data: { username: 'adiop', initialPassword: 'x1' } }));
    c.ouvrirFiche();
    c.form = { nom: 'DIOP', prenom: 'Awa', tel: '', email: 'awa@ism.sn', ecole: 1 };
    c.enregistrer();
    expect(coachs.addCoach).toHaveBeenCalledWith(jasmine.objectContaining({ email: 'awa@ism.sn', ecole: 1 }), 0);
    expect(c.cree?.username).toBe('adiop');
    expect(c.fenetre).toBe('fiche');
  });

  it('refuse une fiche incomplète', () => {
    c.ouvrirFiche();
    c.form = { nom: 'DIOP', prenom: '', tel: '', email: 'awa', ecole: 0 };
    expect(c.ficheValide).toBeFalse();
  });

  it('archive un coach avec « Annuler »', async () => {
    const arch = spyOn(coachs, 'basculerArchive').and.returnValue(of({}));
    spyOn(TestBed.inject(NotifyService), 'successUndo').and.resolveTo(true);
    c.ouvrirSuppression({ id: 3, nom: 'DIOP', prenom: 'Awa' });
    c.archiver();
    await fixture.whenStable();
    expect(arch).toHaveBeenCalledTimes(2);
  });
});
