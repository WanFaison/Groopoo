import { Component, HostListener, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NotifyService } from '../../services/notify.service';
import { ProjetNavService } from '../../services/projet-nav.service';
import { ProjetExportService } from '../../services/projet-export.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { JourModel } from '../../models/jour.model';
import { ListeModel } from '../../models/liste.model';
import { LogUser } from '../../models/user.model';
import { quand } from '../../models/jour-pointage';
import { DialogComponent } from '../../ui/dialog/dialog.component';

/** « 2026-11-18 » → « 18-11-2026 ». */
export function dateFr(d?: string | null): string {
  const m = (d ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : (d ?? '');
}

/** Journée passée (ou du jour) dont des coachs n'ont pas pointé : la plus récente. */
export function journeeAVerifier(jours: JourModel[], aujourdhui = new Date()): JourModel | undefined {
  const limite = aujourdhui.toISOString().slice(0, 10);
  return [...jours].filter(j => (j.date ?? '') <= limite && j.pointage && j.pointage.faits < j.pointage.attendus)
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0];
}

type Fenetre = 'ajouter' | 'date' | 'supprimer' | null;

/**
 * Étape 4 — Journées & émargement (spécifications §4.11).
 */
@Component({
  selector: 'app-jours',
  imports: [FormsModule, DialogComponent],
  templateUrl: './jours.component.html',
  styleUrl: './jours.component.css',
})
export class JoursComponent implements OnInit {
  private projetNav = inject(ProjetNavService);
  private notify = inject(NotifyService);
  private exports = inject(ProjetExportService);
  private auth = inject(AuthServiceImpl);
  private jourService = inject(JourServiceImpl);
  private listeService = inject(ListeServiceImpl);
  private router = inject(Router);

  readonly quand = quand;
  readonly dateFr = dateFr;
  user?: LogUser;
  liste = 0;
  projet?: ListeModel;
  jours: JourModel[] = [];
  chargement = true;
  pointageBusy = 0;
  menu = 0;

  fenetre: Fenetre = null;
  cible?: JourModel;
  date = '';
  erreur = '';
  enCours = false;

  get modifiable(): boolean { return !!this.projet && !this.projet.isArchived && !this.projet.isComplet; }
  get peutAjouter(): boolean { return this.modifiable && this.auth.can('JOURNEES_AJOUTER', this.user); }
  get peutChangerDate(): boolean { return this.modifiable && this.auth.can('JOURNEES_DATE', this.user); }
  get peutSupprimer(): boolean { return this.modifiable && this.auth.can('JOURNEES_SUPPRIMER', this.user); }
  get peutPointer(): boolean { return this.modifiable && this.auth.can('POINTAGE', this.user); }
  get peutAppel(): boolean { return this.auth.can('ABSENCES', this.user); }
  get aVerifier(): JourModel | undefined { return journeeAVerifier(this.jours); }

  ngOnInit(): void {
    this.user = this.auth.getUser();
    if (this.user?.role === 'ROLE_VISITEUR') { void this.projetNav.allerA(0); return; }
    this.liste = parseInt(localStorage.getItem('newListe') || '0', 10);
    this.listeService.findById(this.liste).subscribe(r => this.projet = r.results);
    this.charger();
  }

  charger(): void {
    this.jourService.findAllListe(this.liste).subscribe({
      next: r => { this.jours = r.results ?? []; this.chargement = false; },
      error: e => { this.chargement = false; this.notify.error(e, 'Impossible de charger les journées.'); },
    });
  }

  infoPointage(j: JourModel): string {
    const p = j.pointage;
    return p?.pointes.length ? 'Ont pointé : ' + p.pointes.map(x => x.nom).join(', ') : 'Personne n’a encore pointé.';
  }

  pct(j: JourModel): number {
    const p = j.pointage;
    return p && p.attendus ? Math.round(100 * Math.min(p.faits, p.attendus) / p.attendus) : 0;
  }

  // ---- Actions ----
  faireAppel(j: JourModel): void {
    localStorage.setItem('jrListe', String(j.id));
    void this.router.navigate(['/app/projets', this.liste, 'journees', j.id]);
  }

  attribuerNotes(): void { void this.projetNav.allerA(2); }
  exporterFeuilles(): void { this.menu = 0; this.exports.exporter('emargement', this.liste, this.projet?.libelle ?? 'Projet'); }

  togglePointage(j: JourModel): void {
    if (this.pointageBusy || !this.peutPointer) return;
    const pointee = !j.pointage?.moi.pointee;
    this.pointageBusy = j.id;
    this.jourService.setPointage(j.id, pointee).subscribe({
      next: r => {
        j.pointage = r.data;
        this.pointageBusy = 0;
        this.notify.success(pointee ? 'Votre pointage est enregistré.' : 'Votre pointage est annulé.');
      },
      error: e => { this.pointageBusy = 0; this.notify.error(e, 'Impossible de modifier le pointage.'); },
    });
  }

  basculerMenu(id: number, e: Event): void { e.stopPropagation(); this.menu = this.menu === id ? 0 : id; }
  @HostListener('document:click') @HostListener('document:keydown.escape') fermerMenu(): void { this.menu = 0; }

  ouvrir(f: Exclude<Fenetre, null>, j?: JourModel): void {
    this.menu = 0; this.erreur = ''; this.enCours = false; this.cible = j;
    this.date = f === 'date' ? (j?.date ?? '') : f === 'ajouter' ? new Date().toISOString().slice(0, 10) : '';
    this.fenetre = f;
  }
  fermer(): void { if (!this.enCours) this.fenetre = null; }

  ajouter(): void {
    const m = this.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m || this.enCours) { this.erreur = 'Choisissez une date.'; return; }
    this.enCours = true;
    this.jourService.addJour(this.liste, { year: +m[1], month: m[2], day: m[3] }).subscribe({
      next: r => {
        this.enCours = false;
        if (r.data !== 0) { this.erreur = r.message || 'Impossible d’ajouter la journée.'; return; }
        this.fenetre = null;
        this.notify.success(r.message || 'Journée ajoutée.');
        this.charger();
      },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Impossible d’ajouter la journée.'); },
    });
  }

  changerDate(): void {
    if (!this.cible || !/^\d{4}-\d{2}-\d{2}$/.test(this.date) || this.enCours) { this.erreur = 'Choisissez une date.'; return; }
    this.enCours = true;
    this.jourService.changerDate(this.cible.id, this.date).subscribe({
      next: () => { this.enCours = false; this.fenetre = null; this.notify.success('Date de la journée modifiée.'); this.charger(); },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Impossible de modifier la date.'); },
    });
  }

  supprimer(): void {
    if (!this.cible || this.enCours) return;
    const nom = this.cible.libelle;
    this.enCours = true;
    this.jourService.modifJr(this.cible.id).subscribe({
      next: () => { this.enCours = false; this.fenetre = null; this.notify.success(`${nom} supprimée.`); this.charger(); },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Impossible de supprimer la journée.'); },
    });
  }
}
