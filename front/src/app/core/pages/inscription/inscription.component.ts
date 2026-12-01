import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AbonnementService, Commande, MonAbonnement, PaiementInfos } from '../../services/abonnement.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { PublicService } from '../../services/public.service';
import { NotifyService } from '../../services/notify.service';
import { DialogComponent } from '../../ui/dialog/dialog.component';

export type Etape = 'compte' | 'offre' | 'paiement' | 'confirmation' | 'gratuit' | 'devis' | 'devis-ok';
export const MIN_MDP = 10;

/** Numéro sénégalais : 9 chiffres (le préfixe +221 est ajouté à l'affichage). */
export function telephoneValide(t: string): boolean {
  let d = (t ?? '').replace(/\D/g, '');
  if (d.startsWith('221') && d.length === 12) d = d.slice(3);
  return d.length === 9;
}

/**
 * Inscription et paiement (spécifications §6.2, §7.3) — phase 1 :
 * 1 Compte (compte + organisation) · 2 Offre · 3 Paiement par lien marchand, puis déclaration · 4 Confirmation.
 * Le Pass est activé quand l'administrateur a vérifié le paiement.
 */
@Component({
  selector: 'app-inscription',
  imports: [FormsModule, RouterLink, DialogComponent],
  templateUrl: './inscription.component.html',
  styleUrl: './inscription.component.css',
})
export class InscriptionComponent implements OnInit {
  private api = inject(AbonnementService);
  private auth = inject(AuthServiceImpl);
  private publicApi = inject(PublicService);
  private notify = inject(NotifyService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly min = MIN_MDP;
  etape: Etape = 'compte';
  envoi = false;
  erreur = '';
  texte: 'cgu' | 'confidentialite' | null = null;

  // 1. Compte
  compte = { nom: '', email: '', motDePasse: '', organisation: '', cgu: false };
  prenom = '';

  // 3. Paiement
  infos?: PaiementInfos;
  moyen: 'wave' | 'orange' = 'wave';
  commande?: Commande;
  telephone = '';
  transaction = '';
  etat?: MonAbonnement;

  // Devis
  devis = { etablissement: '', membres: null as number | null, contact: '' };

  get emailIncomplet(): boolean { return !!this.compte.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(this.compte.email.trim()); }
  get mdpCourt(): boolean { return !!this.compte.motDePasse && this.compte.motDePasse.length < MIN_MDP; }
  get raisonCompte(): string {
    if (this.compte.nom.trim().length < 2) return 'Indiquez votre nom et prénom.';
    if (!this.compte.email.trim() || this.emailIncomplet) return 'Indiquez une adresse e-mail complète.';
    if (this.compte.motDePasse.length < MIN_MDP) return 'Choisissez un mot de passe de 10 caractères au moins.';
    if (this.compte.organisation.trim().length < 2) return 'Indiquez le nom de votre école ou organisation.';
    if (!this.compte.cgu) return 'Acceptez les conditions d’utilisation pour continuer.';
    return '';
  }
  get numeroEtape(): number { return { compte: 1, offre: 2, paiement: 3, confirmation: 4, gratuit: 4, devis: 2, 'devis-ok': 4 }[this.etape]; }
  get montant(): string { return (this.infos?.pass.montant ?? 15000).toLocaleString('fr-FR').replace(/ | /g, ' '); }
  get lienMoyen(): string | null { return this.moyen === 'wave' ? this.infos?.wave_lien ?? null : null; }
  get numeroMoyen(): string | null { return this.moyen === 'wave' ? this.infos?.wave_numero ?? null : this.infos?.orange_numero ?? null; }
  get codeMoyen(): string | null { return this.moyen === 'orange' ? this.infos?.orange_code ?? null : null; }
  get moyenDisponible(): boolean { return !!(this.lienMoyen || this.numeroMoyen || this.codeMoyen); }
  get telOk(): boolean { return telephoneValide(this.telephone); }
  get raisonDeclaration(): string {
    if (!telephoneValide(this.telephone)) return 'Le numéro doit compter 9 chiffres.';
    if (!this.transaction.trim()) return 'Indiquez le numéro de transaction reçu par SMS.';
    return '';
  }

  ngOnInit(): void {
    this.api.paiementInfos().subscribe({ next: r => this.infos = r.results, error: () => {} });
    // Déjà connecté (ex. « Activer un Pass » depuis l'Accueil) : on reprend à l'offre ou à la commande en cours.
    if (this.auth.isLoggedIn()) {
      this.prenom = this.auth.getUser()?.username ?? '';
      this.chargerEtat(this.route.snapshot.queryParamMap.get('offre') === 'pass');
    }
  }

  private chargerEtat(versPaiement = false): void {
    this.api.monAbonnement().subscribe({
      next: r => {
        this.etat = r.results;
        const c = r.results.commande;
        if (c && (c.statut === 'declaree' || c.statut === 'refusee')) { this.commande = c; this.moyen = c.moyen; this.etape = c.statut === 'declaree' ? 'confirmation' : 'paiement'; }
        else if (c && c.statut === 'en_attente') { this.commande = c; this.moyen = c.moyen; this.etape = 'paiement'; }
        else this.etape = versPaiement ? 'paiement' : 'offre';
      },
      error: () => this.etape = 'offre',
    });
  }

  // ---- 1. Compte ----
  creerCompte(): void {
    if (this.raisonCompte || this.envoi) { this.erreur = this.raisonCompte; return; }
    this.envoi = true; this.erreur = '';
    const c = this.compte;
    this.api.inscrire({ nom: c.nom.trim(), email: c.email.trim(), motDePasse: c.motDePasse, organisation: c.organisation.trim(), cgu: c.cgu }).subscribe({
      next: r => {
        this.envoi = false;
        localStorage.setItem('jwtToken', r.token);
        this.auth.setToken(r.token);
        this.auth.setUser(r.user);
        this.auth.memoriserSession(true);
        if (r.user.ecole?.[0]) localStorage.setItem('ecoleListe', String(r.user.ecole[0]));
        this.prenom = c.nom.trim().split(' ')[0];
        // Venu de « Payer et activer » (page publique) : directement au paiement.
        this.etape = this.route.snapshot.queryParamMap.get('offre') === 'pass' ? 'paiement' : 'offre';
      },
      error: e => { this.envoi = false; this.erreur = NotifyService.message(e, 'La création du compte a échoué. Réessayez.'); },
    });
  }

  // ---- 2. Offre ----
  choisirPass(): void { this.erreur = ''; this.etape = 'paiement'; }
  choisirGratuit(): void { this.etape = 'gratuit'; }
  choisirDevis(): void { this.devis.etablissement = this.compte.organisation || this.etat?.organisation || ''; this.erreur = ''; this.etape = 'devis'; }

  // ---- 3. Paiement ----
  choisirMoyen(m: 'wave' | 'orange'): void {
    if (this.commande && this.commande.moyen !== m && this.commande.statut !== 'en_attente') return;
    this.moyen = m;
  }

  /** Crée (ou reprend) la commande pour afficher la référence à indiquer lors du paiement. */
  preparerPaiement(): void {
    if (this.envoi) return;
    this.envoi = true; this.erreur = '';
    this.api.commander(this.moyen).subscribe({
      next: r => { this.envoi = false; this.commande = r.data; },
      error: e => { this.envoi = false; this.erreur = NotifyService.message(e, 'Impossible de préparer le paiement.'); },
    });
  }

  declarer(): void {
    if (!this.commande || this.raisonDeclaration || this.envoi) { this.erreur = this.raisonDeclaration; return; }
    this.envoi = true; this.erreur = '';
    this.api.declarer(this.commande.reference, this.telephone, this.transaction.trim()).subscribe({
      next: r => { this.envoi = false; this.commande = r.data; this.etape = 'confirmation'; },
      error: e => { this.envoi = false; this.erreur = NotifyService.message(e, 'Impossible d’enregistrer votre déclaration.'); },
    });
  }

  actualiser(): void { this.chargerEtat(); }

  // ---- Devis ----
  envoyerDevis(): void {
    const d = this.devis;
    if (!d.etablissement.trim() || !d.membres || !d.contact.trim() || this.envoi) { this.erreur = 'Renseignez l’établissement, le nombre de membres et un contact.'; return; }
    this.envoi = true; this.erreur = '';
    this.publicApi.demanderDevis({ etablissement: d.etablissement.trim(), membres: Number(d.membres), contact: d.contact.trim() }).subscribe({
      next: () => { this.envoi = false; this.etape = 'devis-ok'; },
      error: e => { this.envoi = false; this.erreur = NotifyService.message(e, 'Envoi impossible. Réessayez.'); },
    });
  }

  accederGroopoo(): void { void this.router.navigateByUrl('/app'); }
}
