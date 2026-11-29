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
import { DemandeDevisRecue, PublicService } from '../../services/public.service';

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
  }

  chargerDevis(): void {
    this.publicApi.devisRecus().subscribe({ next: r => this.devis = r.results ?? [], error: () => this.devis = [] });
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
