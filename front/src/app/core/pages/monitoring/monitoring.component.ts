import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, debounceTime, finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RestResponse } from '../../models/rest.response';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ActionConnue, AuditLogRow, MonitoringFilters, MonitoringServiceImpl, MonitoringStats, Periode } from '../../services/impl/monitoring.service.impl';
import { NotifyService } from '../../services/notify.service';
import { dateHeure } from '../../models/jour-pointage';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { ActivationDevis, ActivationDevisResultat, DemandeDevisRecue, PublicService } from '../../services/public.service';
import { AbonnementService, Commande } from '../../services/abonnement.service';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { EcoleModel } from '../../models/ecole.model';
import * as XLSX from 'xlsx';

/** Messages techniques de l'API traduits pour l'affichage. */
const MESSAGES: Record<string, string> = {
  'Invalid credentials': 'Identifiants invalides',
  'Invalid JWT Token': 'Session invalide',
  'Expired JWT Token': 'Session expirée',
};

const PERIODES: { cle: Periode; label: string; court: string }[] = [
  { cle: '24h', label: '24 h', court: '24 h' },
  { cle: '7j', label: '7 jours', court: '7 j' },
  { cle: '30j', label: '30 jours', court: '30 j' },
];

/** Monitoring (§4.17), réservé à l'administrateur : actions, connexions et erreurs de l'API. */
@Component({
  selector: 'app-monitoring',
  imports: [FormsModule, DialogComponent],
  templateUrl: './monitoring.component.html',
  styleUrl: './monitoring.component.css',
})
export class MonitoringComponent implements OnInit {
  private notify = inject(NotifyService);
  private monitoring = inject(MonitoringServiceImpl);
  private auth = inject(AuthServiceImpl);
  private router = inject(Router);
  private publicApi = inject(PublicService);
  private offres = inject(AbonnementService);
  private ecolesApi = inject(EcoleServiceImpl);
  private recherche$ = new Subject<void>();

  readonly periodes = PERIODES;
  stats?: MonitoringStats;
  logs?: RestResponse<AuditLogRow[]>;
  actions: ActionConnue[] = [];
  filters: Required<MonitoringFilters> = { periode: '24h', route: '', statut: '', q: '' };
  limit = 25;
  loading = false;
  exporting = false;
  detail?: AuditLogRow;
  /** Demandes de devis envoyées depuis la page publique. */
  devis: DemandeDevisRecue[] = [];
  devisOuverts = false;
  get devisATraiter(): number { return this.devis.filter(d => !d.traitee).length; }

  /** Paiements de Pass Projet déclarés par les clients (phase 1 : vérification manuelle). */
  commandes: Commande[] = [];
  commandesOuvertes = true;
  aRefuser?: Commande;
  motifRefus = '';
  traitement = false;
  get aValider(): Commande[] { return this.commandes.filter(c => c.statut === 'declaree'); }
  get autresCommandes(): Commande[] { return this.commandes.filter(c => c.statut !== 'declaree').slice(0, 20); }

  /** « Activer une offre… » : licence Établissement après devis, ou Pass offert. */
  activation = false;
  ecoles: EcoleModel[] = [];
  offre = { ecole: 0, offre: 'etablissement' as 'pass' | 'etablissement', debut: '', fin: '', quota: 1000 as number | null, projets: null as number | null };
  erreurActivation = '';
  readonly dateHeure = dateHeure;
  /** Fuseau du navigateur : toutes les heures sont affichées dans celui-ci. */
  readonly fuseauLocal = Intl.DateTimeFormat().resolvedOptions().timeZone;

  get periodeCourte(): string { return PERIODES.find(p => p.cle === this.filters.periode)?.court ?? ''; }
  get filtresActifs(): boolean { return !!(this.filters.route || this.filters.statut || this.filters.q.trim()); }
  get page(): number { return this.logs?.currentPage ?? 0; }
  get nbPages(): number { return Math.max(1, this.logs?.totalPages ?? 1); }

  constructor() {
    this.recherche$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => this.load(0));
  }

  ngOnInit(): void {
    if (this.auth.getUser()?.role !== 'ROLE_ADMIN') { void this.router.navigate(['/app/not-found']); return; }
    this.monitoring.actions().subscribe({ next: r => this.actions = r.results ?? [], error: () => this.actions = [] });
    this.refresh();
    this.chargerDevis();
    this.chargerCommandes();
  }

  chargerCommandes(): void {
    this.offres.commandes().subscribe({ next: r => this.commandes = r.results ?? [], error: () => this.commandes = [] });
  }

  validerCommande(c: Commande): void {
    if (this.traitement) return;
    this.traitement = true;
    this.offres.valider(c.id).subscribe({
      next: r => { this.traitement = false; this.notify.success(`${c.reference} : ${r.message}`); this.chargerCommandes(); },
      error: e => { this.traitement = false; this.notify.error(e, 'Validation impossible.'); },
    });
  }

  refuserCommande(): void {
    const c = this.aRefuser;
    if (!c || this.traitement) return;
    this.traitement = true;
    this.offres.refuser(c.id, this.motifRefus).subscribe({
      next: () => { this.traitement = false; this.aRefuser = undefined; this.notify.success(`${c.reference} refusée : le client peut déclarer à nouveau.`); this.chargerCommandes(); },
      error: e => { this.traitement = false; this.notify.error(e, 'Refus impossible.'); },
    });
  }

  ouvrirActivation(): void {
    const auj = new Date(); const fin = new Date(auj); fin.setFullYear(fin.getFullYear() + 1); fin.setDate(fin.getDate() - 1);
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    this.offre = { ecole: 0, offre: 'etablissement', debut: iso(auj), fin: iso(fin), quota: 1000, projets: null };
    this.erreurActivation = '';
    this.activation = true;
    if (!this.ecoles.length) this.ecolesApi.findAll().subscribe({ next: r => this.ecoles = r.results ?? [], error: () => {} });
  }

  activerOffre(): void {
    if (!this.offre.ecole) { this.erreurActivation = 'Choisissez l’organisation.'; return; }
    if (this.traitement) return;
    this.traitement = true;
    this.offres.activer({ ...this.offre, ecole: +this.offre.ecole, quota: this.offre.quota || null, projets: this.offre.projets ?? null }).subscribe({
      next: r => { this.traitement = false; this.activation = false; this.notify.success(r.message || 'Offre activée.'); },
      error: e => { this.traitement = false; this.erreurActivation = NotifyService.message(e, 'Activation impossible.'); },
    });
  }

  chargerDevis(): void {
    this.publicApi.devisRecus().subscribe({ next: r => this.devis = r.results ?? [], error: () => this.devis = [] });
  }

  // ---- « Activer » une demande d'établissement ----
  aActiver?: DemandeDevisRecue;
  activ: ActivationDevis = { id: 0, organisation: '', debut: '', fin: '', quota: null, projets: null, compte: false };
  erreurDevis = '';
  resultat?: ActivationDevisResultat;
  static estEmail(v: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((v ?? '').trim()); }
  get contactEmail(): boolean { return !!this.aActiver && MonitoringComponent.estEmail(this.aActiver.contact); }

  ouvrirActivationDevis(d: DemandeDevisRecue): void {
    const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const debut = new Date(); const fin = new Date(debut); fin.setFullYear(fin.getFullYear() + 1); fin.setDate(fin.getDate() - 1);
    this.aActiver = d; this.erreurDevis = '';
    this.activ = { id: d.id, organisation: d.etablissement, debut: iso(debut), fin: iso(fin), quota: d.membres, projets: null, compte: MonitoringComponent.estEmail(d.contact) };
  }

  activerDevis(): void {
    const d = this.aActiver;
    if (!d || this.traitement) return;
    if (this.activ.organisation.trim().length < 2) { this.erreurDevis = 'Indiquez le nom de l’organisation.'; return; }
    if (!this.activ.debut || !this.activ.fin || this.activ.fin <= this.activ.debut) { this.erreurDevis = 'La date de fin doit suivre la date de début.'; return; }
    this.traitement = true; this.erreurDevis = '';
    this.publicApi.activerDevis({ ...this.activ, organisation: this.activ.organisation.trim(), compte: this.activ.compte && this.contactEmail }).subscribe({
      next: r => {
        this.traitement = false; Object.assign(d, r.data.demande); this.aActiver = undefined; this.resultat = r.data;
        this.notify.success(`${r.data.organisation.libelle} : offre Établissement activée.`);
      },
      error: e => { this.traitement = false; this.erreurDevis = NotifyService.message(e, 'Activation impossible.'); },
    });
  }

  copierIdentifiants(): void {
    const c = this.resultat?.compte;
    if (!c?.motDePasse) return;
    void navigator.clipboard?.writeText(`Groopoo — ${window.location.origin}/login\nIdentifiant : ${c.username}\nMot de passe initial : ${c.motDePasse}`)
      .then(() => this.notify.success('Identifiants copiés.'));
  }

  /** Fichier Excel des identifiants du responsable, à transmettre à l'établissement. */
  telechargerIdentifiants(): void {
    const r = this.resultat; const c = r?.compte;
    if (!r || !c?.motDePasse) return;
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Organisation', 'Profil', 'Email', 'Identifiant', 'Mot de passe initial', 'Adresse de connexion'],
      [r.organisation.libelle, 'Responsable d’école', c.email, c.username, c.motDePasse, `${window.location.origin}/login`],
    ]);
    sheet['!cols'] = [{ wch: 32 }, { wch: 20 }, { wch: 32 }, { wch: 20 }, { wch: 24 }, { wch: 40 }];
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Identifiants');
    const nom = r.organisation.libelle.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'organisation';
    XLSX.writeFile(book, `Groopoo_identifiants_${nom}.xlsx`);
  }

  basculerTraitee(d: DemandeDevisRecue): void {
    this.publicApi.marquerTraitee(d.id, !d.traitee).subscribe({
      next: r => { Object.assign(d, r.data); this.notify.success(d.traitee ? 'Demande marquée comme traitée.' : 'Demande remise à traiter.'); },
      error: e => this.notify.error(e, 'Impossible de mettre à jour la demande.'),
    });
  }

  refresh(): void {
    this.monitoring.stats(this.filters.periode).subscribe({
      next: r => this.stats = r.results,
      error: e => this.notify.error(e, 'Impossible de charger les indicateurs.'),
    });
    this.load(0);
  }

  load(page = 0): void {
    this.loading = true;
    this.monitoring.logs(page, this.limit, this.filters).pipe(finalize(() => this.loading = false)).subscribe({
      next: r => this.logs = r,
      error: e => this.notify.error(e, 'Impossible de charger le journal.'),
    });
  }

  choisirPeriode(p: Periode): void { if (this.filters.periode !== p) { this.filters.periode = p; this.refresh(); } }
  rechercher(): void { this.recherche$.next(); }
  appliquer(): void { this.load(0); }

  /** Raccourci depuis l'indicateur « Erreurs ». */
  showErrors(): void { this.filters.statut = 'erreur'; this.load(0); }

  resetFilters(): void {
    this.filters = { ...this.filters, route: '', statut: '', q: '' };
    this.load(0);
  }

  paginate(page: number): void {
    if (page >= 0 && page < this.nbPages && page !== this.page) this.load(page);
  }

  message(row: AuditLogRow): string {
    return row.message ? (MESSAGES[row.message] ?? row.message) : '';
  }

  /** Libellé de statut : jamais la couleur seule. */
  statusLabel(status: number): string {
    if (status >= 500) return 'Erreur serveur';
    if (status === 401) return 'Refusé (identifiants)';
    if (status === 403) return 'Refusé (droits)';
    if (status >= 400) return 'Refusé';
    return 'Réussie';
  }

  estErreur(status: number): boolean { return status >= 400; }

  /** 1284 -> 1 284 ; 12900 -> 12,9 k. */
  compact(value: number | undefined): string {
    const n = value ?? 0;
    return n >= 10000 ? (n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' k' : n.toLocaleString('fr-FR');
  }

  texteDetail(r: AuditLogRow): string {
    return [
      `Action : ${r.action}`,
      `Date : ${dateHeure(r.date)} (${this.fuseauLocal})`,
      `Utilisateur : ${r.utilisateur ?? '—'}`,
      `Projet : ${r.projet ?? '—'}`,
      `Statut : ${this.statusLabel(r.statut)} (HTTP ${r.statut})`,
      `Message : ${this.message(r) || '—'}`,
      `Durée : ${r.duree} ms`,
      `Adresse IP : ${r.ip ?? '—'}`,
      `Requête : ${r.methode} ${r.chemin}`,
    ].join('\n');
  }

  copier(): void {
    if (!this.detail) return;
    const texte = this.texteDetail(this.detail);
    const ok = () => this.notify.success('Détail copié.');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(texte).then(ok, () => this.notify.error(null, 'Copie impossible : sélectionnez le texte à la main.'));
    }
  }

  exporter(): void {
    if (this.exporting) return;
    this.exporting = true;
    this.monitoring.export(this.filters).pipe(finalize(() => this.exporting = false)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Groopoo_journal_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
      },
      error: e => this.notify.error(e, 'Export du journal impossible.'),
    });
  }
}
