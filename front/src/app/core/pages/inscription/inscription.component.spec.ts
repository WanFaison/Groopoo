import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { applicationTestProviders } from '../../../../testing/providers';
import { InscriptionComponent, telephoneValide } from './inscription.component';
import { AbonnementService, Commande } from '../../services/abonnement.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';

const commande = (statut: Commande['statut']): Commande => ({ id: 1, reference: 'GRP-0001', offre: 'pass', montant: 15000, moyen: 'wave', moyenLibelle: 'Wave', statut,
  telephone: null, transaction: null, motif: null, creeLe: '', declareeLe: null, organisation: 'Lycée X', client: 'Awa Diop', email: 'a@x.sn' });

describe('InscriptionComponent', () => {
  let fixture: ComponentFixture<InscriptionComponent>;
  let c: InscriptionComponent;
  let api: AbonnementService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ providers: applicationTestProviders(), imports: [InscriptionComponent] }).compileComponents();
    api = TestBed.inject(AbonnementService);
    spyOn(api, 'paiementInfos').and.returnValue(of({ results: { wave_lien: 'https://pay.wave.com/m/X', wave_numero: null, orange_code: null, orange_numero: null,
      paiement_consignes: null, pass: { montant: 15000, jours: 60, membres: 400, projets: 1 } } }));
    spyOn(TestBed.inject(AuthServiceImpl), 'isLoggedIn').and.returnValue(false);
    fixture = TestBed.createComponent(InscriptionComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('numéro sénégalais à 9 chiffres', () => {
    expect(telephoneValide('77 123 45 67')).toBeTrue();
    expect(telephoneValide('+221 77 123 45 67')).toBeTrue();
    expect(telephoneValide('77 12')).toBeFalse();
  });

  it('étape Compte : raisons de blocage dans l’ordre', () => {
    expect(c.raisonCompte).toBe('Indiquez votre nom et prénom.');
    c.compte = { nom: 'Awa Diop', email: 'awa@', motDePasse: '', organisation: '', cgu: false };
    expect(c.raisonCompte).toBe('Indiquez une adresse e-mail complète.');
    c.compte.email = 'awa@lycee.sn'; c.compte.motDePasse = 'court';
    expect(c.raisonCompte).toContain('10 caractères');
    c.compte.motDePasse = 'motdepasse-long'; c.compte.organisation = 'Lycée X';
    expect(c.raisonCompte).toContain('conditions');
    c.compte.cgu = true;
    expect(c.raisonCompte).toBe('');
  });

  it('crée le compte puis propose les offres', () => {
    spyOn(api, 'inscrire').and.returnValue(of({ token: 'jwt', user: { id: 9, username: 'ADiop', role: 'ROLE_ECOLE_ADMIN', ecole: [4], ecoleT: [], permissions: [] } }));
    c.compte = { nom: 'Awa Diop', email: 'awa@lycee.sn', motDePasse: 'motdepasse-long', organisation: 'Lycée X', cgu: true };
    c.creerCompte();
    expect(api.inscrire).toHaveBeenCalled();
    expect(localStorage.getItem('jwtToken')).toBe('jwt');
    expect(c.etape).toBe('offre');
    expect(c.prenom).toBe('Awa');
  });

  it('affiche l’erreur du serveur (e-mail déjà utilisé)', () => {
    spyOn(api, 'inscrire').and.returnValue(throwError(() => ({ status: 422, error: { error: 'Un compte existe déjà avec cette adresse e-mail : connectez-vous.' } })));
    c.compte = { nom: 'Awa Diop', email: 'awa@lycee.sn', motDePasse: 'motdepasse-long', organisation: 'Lycée X', cgu: true };
    c.creerCompte();
    expect(c.erreur).toContain('existe déjà');
    expect(c.etape).toBe('compte');
  });

  it('paiement : référence, déclaration, puis confirmation', () => {
    spyOn(api, 'commander').and.returnValue(of({ data: commande('en_attente') }));
    spyOn(api, 'declarer').and.returnValue(of({ data: commande('declaree') }));
    c.choisirPass();
    c.preparerPaiement();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('GRP-0001');
    expect(c.lienMoyen).toBe('https://pay.wave.com/m/X');
    c.telephone = '77 12';
    expect(c.raisonDeclaration).toContain('9 chiffres');
    c.telephone = '77 123 45 67'; c.transaction = 'TX8F2K';
    c.declarer();
    expect(api.declarer).toHaveBeenCalledWith('GRP-0001', '77 123 45 67', 'TX8F2K');
    expect(c.etape).toBe('confirmation');
  });

  it('moyen sans lien ni numéro : « bientôt disponible »', () => {
    spyOn(api, 'commander').and.returnValue(of({ data: { ...commande('en_attente'), moyen: 'orange' } }));
    c.choisirPass(); c.choisirMoyen('orange'); c.preparerPaiement();
    fixture.detectChanges();
    expect(c.moyenDisponible).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('bientôt disponible');
  });
});
