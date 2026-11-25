import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { FootComponent } from '../../components/foot/foot.component';
import { RestResponse } from '../../models/rest.response';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { AuditLogRow, MonitoringFilters, MonitoringServiceImpl, MonitoringStats } from '../../services/impl/monitoring.service.impl';
import { NotifyService } from '../../services/notify.service';
import { PaginatorService } from '../../services/pagination.service';
import { dateHeure } from '../../models/jour-pointage';

/** Messages techniques de l'API traduits pour l'affichage. */
const MESSAGES: Record<string, string> = {
  'Invalid credentials': 'Identifiants invalides',
  'Invalid JWT Token': 'Session invalide',
  'Expired JWT Token': 'Session expirée',
};

/** Monitoring réservé à l'administrateur : actions, connexions et erreurs de l'API. */
@Component({
  selector: 'app-monitoring',
  imports: [CommonModule, FormsModule, FootComponent],
  templateUrl: './monitoring.component.html',
  styleUrl: './monitoring.component.css'
})
export class MonitoringComponent implements OnInit {
  private notify = inject(NotifyService);
  stats?: MonitoringStats;
  logs?: RestResponse<AuditLogRow[]>;
  filters: MonitoringFilters = { user: '', action: '', errors: false, from: '', to: '' };
  limit = 25;
  dateHeure = dateHeure;
  /** Fuseau du navigateur : toutes les heures sont affichées dans celui-ci. */
  fuseauLocal = Intl.DateTimeFormat().resolvedOptions().timeZone;
  loading = false;

  constructor(private monitoring: MonitoringServiceImpl, private authService: AuthServiceImpl, private router: Router, private paginator: PaginatorService) {}

  ngOnInit(): void {
    if (this.authService.getUser()?.role !== 'ROLE_ADMIN') {
      this.router.navigate(['/app/not-found']);
      return;
    }
    this.refresh();
  }

  refresh(): void {
    this.monitoring.stats().subscribe({ next: data => this.stats = data.results, error: error => this.notify.error(error, 'Impossible de charger les statistiques.') });
    this.load(this.logs?.currentPage ?? 0);
  }

  load(page = 0): void {
    this.loading = true;
    this.monitoring.logs(page, this.limit, this.filters).pipe(finalize(() => this.loading = false)).subscribe({
      next: data => this.logs = data,
      error: error => this.notify.error(error, 'Impossible de charger le journal.')
    });
  }

  applyFilters(): void { this.load(0); }

  resetFilters(): void {
    this.filters = { user: '', action: '', errors: false, from: '', to: '' };
    this.load(0);
  }

  /** Afficher seulement les erreurs (raccourci depuis l'indicateur « Erreurs »). */
  showErrors(): void {
    this.filters.errors = true;
    this.load(0);
  }

  paginate(page: number): void {
    const total = this.logs?.totalPages ?? 0;
    if (page >= 0 && page < total && page !== this.logs?.currentPage) this.load(page);
  }

  pages(): number[] {
    return this.paginator.getPageRange((this.logs?.currentPage ?? 0) + 1, this.logs?.totalPages ?? 0);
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
    return 'Réussi';
  }

  statusKind(status: number): 'ok' | 'refus' | 'erreur' {
    return status >= 500 ? 'erreur' : status >= 400 ? 'refus' : 'ok';
  }

  /** 1284 -> 1 284 ; 12900 -> 12,9 k. */
  compact(value: number | undefined): string {
    const n = value ?? 0;
    return n >= 10000 ? (n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' k' : n.toLocaleString('fr-FR');
  }
}
