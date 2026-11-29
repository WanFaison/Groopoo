import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { AccueilPublicComponent } from './accueil-public.component';
import { CLE_ESSAIS, blocage, lireNoms, repartir, texteGroupes } from './repartition';
import { PublicService } from '../../services/public.service';
import { NotifyService } from '../../services/notify.service';

/** Hasard reproductible pour les tests. */
function graine(n = 1): () => number {
  let x = n;
  return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; };
}

describe('Outil gratuit (répartition)', () => {
  it('lit les noms : lignes, virgules, points-virgules, doublons retirés', () => {
    expect(lireNoms('Awa\nModou, Khady ; awa\n\n  Ibou  Ndiaye ')).toEqual(['Awa', 'Modou', 'Khady', 'Ibou Ndiaye']);
  });

  it('messages de blocage', () => {
    expect(blocage(['A'], 2, 0)).toBe('Saisissez au moins 2 noms.');
    expect(blocage(['A', 'B'], 3, 0)).toBe('Il faut au moins autant de membres que de groupes.');
    expect(blocage(Array.from({ length: 31 }, (_, i) => 'M' + i), 3, 0)).toBe('La version gratuite accepte 30 membres au maximum.');
    expect(blocage(['A', 'B'], 2, 2)).toBe('Vos 2 répartitions gratuites sont utilisées.');
    expect(blocage(['A', 'B'], 2, 1)).toBeNull();
  });

  it('groupes équilibrés, tout le monde placé une fois, rôles tournants', () => {
    const noms = Array.from({ length: 10 }, (_, i) => 'M' + i);
    const { groupes } = repartir(noms, 3, { roles: true }, graine(3));
    expect(groupes.map(g => g.membres.length)).toEqual([4, 3, 3]);
    expect(groupes.flatMap(g => g.membres.map(m => m.nom)).sort()).toEqual([...noms].sort());
    expect(groupes[0].membres.map(m => m.role)).toEqual(['Facilitateur', 'Rapporteur', 'Gardien du temps', 'Secrétaire']);
  });

  it('sépare toujours les deux personnes demandées', () => {
    const noms = ['A', 'B', 'C', 'D', 'E', 'F'];
    for (let s = 1; s < 60; s++) {
      const r = repartir(noms, 2, { separerA: 'a', separerB: 'B' }, graine(s));
      expect(r.separation).toBe('ok');
      expect(r.groupes.find(g => g.membres.some(m => m.nom === 'A'))).not.toBe(r.groupes.find(g => g.membres.some(m => m.nom === 'B')));
      expect(r.groupes.map(g => g.membres.length)).toEqual([3, 3]);
    }
    expect(repartir(noms, 2, { separerA: 'A', separerB: 'Zoé' }).separation).toBe('introuvable');
  });

  it('texte copié', () => {
    expect(texteGroupes([{ numero: 1, membres: [{ nom: 'A' }, { nom: 'B', role: 'Rapporteur' }] }])).toBe('Groupe 1 : A, B (Rapporteur)');
  });
});

describe('AccueilPublicComponent', () => {
  let fixture: ComponentFixture<AccueilPublicComponent>;
  let c: AccueilPublicComponent;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [AccueilPublicComponent] }).compileComponents();
    fixture = TestBed.createComponent(AccueilPublicComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('affiche les sections de la page', () => {
    const t = fixture.nativeElement.textContent as string;
    expect(t).toContain('Des groupes justes en 2');
    expect(t).toContain('Vous animez. Groopoo forme les équipes.');
    expect(t).toContain('Essayez maintenant, sans compte');
    expect(t).toContain('15 000');
    expect(t).toContain('Des offres simples, payables par mobile money');
    expect(t).toContain('POUR TOUTES VOS ACTIVITÉS DE GROUPE');
    expect(t).toContain('MEGA OCTET SOLUTION');
    expect(fixture.nativeElement.querySelectorAll('.usages li').length).toBe(6);
    expect(fixture.nativeElement.querySelectorAll('.faq details').length).toBe(5);
  });

  it('deux répartitions gratuites, puis la carte des offres', () => {
    c.texteNoms = 'A\nB\nC\nD';
    c.nbGroupes = 2;
    c.former();
    c.former();
    expect(localStorage.getItem(CLE_ESSAIS)).toBe('2');
    c.former();
    expect(c.messageBlocage).toBe('Vos 2 répartitions gratuites sont utilisées.');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Vous avez utilisé vos 2 répartitions gratuites.');
  });

  it('envoie la demande de devis', () => {
    const api = TestBed.inject(PublicService);
    const notify = spyOn(TestBed.inject(NotifyService), 'success');
    spyOn(api, 'demanderDevis').and.returnValue(of({ message: 'ok' }));
    c.ouvrirDevis();
    expect(c.devisRaison).toBe('Indiquez le nom de votre établissement.');
    c.devis = { etablissement: 'ISM', membres: 1200, contact: 'contact@ism.sn' };
    c.envoyerDevis();
    expect(api.demanderDevis).toHaveBeenCalledWith({ etablissement: 'ISM', membres: 1200, contact: 'contact@ism.sn' });
    expect(notify).toHaveBeenCalledWith('Demande envoyée : nous revenons vers vous sous 48 h.');
    expect(c.devisOuvert).toBeFalse();
  });

  it('affiche l’erreur du serveur', () => {
    spyOn(TestBed.inject(PublicService), 'demanderDevis').and.returnValue(throwError(() => ({ status: 422, error: { error: 'Trop de demandes envoyées : réessayez dans une heure.' } })));
    c.devis = { etablissement: 'ISM', membres: 10, contact: 'a@b.sn' };
    c.envoyerDevis();
    expect(c.devisErreur).toBe('Trop de demandes envoyées : réessayez dans une heure.');
  });
});
