import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, finalize, map } from 'rxjs';
import { ThemeServiceImpl } from '../../services/impl/theme.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { NotifyService } from '../../services/notify.service';
import { ThemeModel } from '../../models/theme.model';
import { ListeModel } from '../../models/liste.model';
import { DialogComponent } from '../../ui/dialog/dialog.component';

/** Un groupe et sa thématique (avec son coach, pour s'y retrouver). */
export type GroupeTheme = { id: number; libelle: string; coach: string | null; themeId: number | null; theme: string | null };

const normaliser = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Étape 3 — Thématiques (spécifications §4.10) : répartition aléatoire, puis ajustements groupe par groupe.
 */
@Component({
  selector: 'app-form-theme',
  imports: [FormsModule, RouterLink, DialogComponent],
  templateUrl: './form-theme.html',
  styleUrl: './form-theme.css',
})
export class FormTheme implements OnInit {
  private themeService = inject(ThemeServiceImpl);
  private listeService = inject(ListeServiceImpl);
  private groupeService = inject(GroupeServiceImpl);
  private auth = inject(AuthServiceImpl);
  private notify = inject(NotifyService);

  liste = 0;
  details?: ListeModel;
  groups: GroupeTheme[] = [];
  themes: ThemeModel[] = [];
  selected: number[] = [];
  changes: Record<number, number | null> = {};
  keyword = '';
  /** '' = toutes · '__aucune' = sans thématique · sinon identifiant de thématique. */
  filtre = '';
  page = 0;
  readonly pageSize = 20;
  loading = false;
  saving = false;
  error = '';
  confirmation = false;

  ngOnInit(): void {
    this.liste = Number(localStorage.getItem('newListe') || 0);
    if (!this.liste) { this.error = 'Sélectionnez un projet pour gérer ses thématiques.'; return; }
    this.loading = true;
    forkJoin({ list: this.listeService.findById(this.liste), themes: this.themeService.findAll(), groups: this.chargerGroupes() })
      .pipe(finalize(() => this.loading = false)).subscribe({
        next: data => {
          this.details = data.list.results;
          this.themes = data.themes.results;
          this.groups = data.groups;
          const assigned = new Set(this.groups.map(g => g.themeId));
          this.selected = this.themes.filter(t => assigned.has(t.id)).map(t => t.id);
          if (!this.selected.length) this.selected = this.themes.map(t => t.id);
        },
        error: err => this.error = err.error?.message || err.error?.error || 'Impossible de charger les thématiques.',
      });
  }

  /** Groupes du projet (réponse légère : coach et thématique, sans les membres). */
  private chargerGroupes() {
    return this.groupeService.findParCoach(this.liste).pipe(map(r => (r.results ?? []).map(g => ({
      id: g.id, libelle: g.libelle, coach: g.coach ?? null, themeId: g.themeId ?? null, theme: g.theme ?? null,
    }) as GroupeTheme)));
  }

  get canEdit(): boolean {
    return this.auth.can('THEMATIQUES', this.auth.getUser()) && !!this.details && !this.details.isArchived && !this.details.isComplet;
  }
  get nbChanges(): number { return Object.keys(this.changes).length; }
  /** Garde « Quitter sans enregistrer ? ». */
  modifsEnAttente(): string | null { return this.dirty ? `${this.nbChanges} ajustement${this.nbChanges > 1 ? 's' : ''} de thématique ${this.nbChanges > 1 ? 'ne sont pas enregistrés' : 'n’est pas enregistré'}` : null; }
  get dirty(): boolean { return this.nbChanges > 0; }
  get dejaAttribuees(): number { return this.groups.filter(g => g.themeId).length; }

  get filtered(): GroupeTheme[] {
    const t = normaliser(this.keyword);
    return this.groups.filter(g => {
      const theme = this.value(g);
      if (this.filtre === '__aucune' && theme !== null) return false;
      if (this.filtre && this.filtre !== '__aucune' && String(theme) !== this.filtre) return false;
      return !t || normaliser(g.libelle).includes(t) || normaliser(g.coach).includes(t);
    });
  }
  get pages(): number { return Math.ceil(this.filtered.length / this.pageSize); }
  get visible(): GroupeTheme[] { return this.filtered.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize); }
  /** Nombre de groupes par thématique (choix en cours compris). */
  compte(themeId: number | null): number { return this.groups.filter(g => this.value(g) === themeId).length; }

  value(g: GroupeTheme): number | null { return Object.hasOwn(this.changes, g.id) ? this.changes[g.id] : g.themeId; }
  change(g: GroupeTheme, theme: number | null): void {
    if (!this.canEdit || this.saving) return;
    if (theme === g.themeId) delete this.changes[g.id];
    else this.changes[g.id] = theme;
  }
  annulerAjustements(): void { this.changes = {}; }
  isActive(id: number): boolean { return this.themes.some(t => t.id === id); }
  toggle(id: number, checked: boolean): void {
    this.selected = checked ? [...this.selected, id] : this.selected.filter(v => v !== id);
  }

  /** Raison du bouton « Appliquer les thématiques » désactivé ; '' s'il est actif. */
  get raisonAppliquer(): string {
    if (!this.canEdit) return 'Projet en consultation seule.';
    if (!this.groups.length) return 'Ce projet n’a aucun groupe.';
    if (!this.selected.length) return 'Cochez au moins une thématique.';
    if (this.dirty) return 'Enregistrez ou annulez vos ajustements avant une nouvelle répartition.';
    return '';
  }

  /** « Appliquer les thématiques » : avertissement si des thématiques sont déjà attribuées. */
  demanderRepartition(): void {
    if (this.raisonAppliquer || this.saving) return;
    if (this.dejaAttribuees) this.confirmation = true;
    else this.applyRandom();
  }

  applyRandom(): void {
    this.confirmation = false;
    if (this.raisonAppliquer || this.saving) return;
    this.save({ liste: this.liste, themes: this.selected.map(id => ({ id })) }, true);
  }

  saveChanges(): void {
    if (!this.canEdit || this.saving || !this.dirty) return;
    this.save({ liste: this.liste, assignments: Object.entries(this.changes).map(([id, theme]) => ({ groupe: Number(id), theme })) }, false);
  }

  private save(payload: object, random: boolean): void {
    this.saving = true; this.error = '';
    this.themeService.assignThemes(payload).subscribe({
      next: response => {
        if (response.data !== 0) { this.error = response.message || 'Enregistrement impossible.'; this.saving = false; return; }
        if (!random) {
          const n = this.nbChanges;
          for (const g of this.groups) {
            if (Object.hasOwn(this.changes, g.id)) {
              g.themeId = this.changes[g.id];
              g.theme = this.themes.find(t => t.id === g.themeId)?.libelle || null;
            }
          }
          this.changes = {};
          this.saving = false;
          this.notify.success(`${n} ajustement(s) enregistré(s).`);
        } else {
          this.chargerGroupes().pipe(finalize(() => this.saving = false)).subscribe({
            next: groups => {
              this.groups = groups;
              this.notify.success(`Thématiques réparties sur ${groups.filter(g => g.themeId).length} groupes.`);
            },
            error: () => this.error = 'Répartition enregistrée. Rechargez la page pour actualiser les groupes.',
          });
        }
      },
      error: err => { this.error = err.error?.message || err.error?.error || 'Impossible d’enregistrer les thématiques.'; this.saving = false; },
    });
  }
}
