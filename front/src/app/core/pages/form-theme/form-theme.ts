import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, finalize } from 'rxjs';
import { ThemeServiceImpl, GroupTheme } from '../../services/impl/theme.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ThemeModel } from '../../models/theme.model';
import { ListeModel } from '../../models/liste.model';

@Component({
  selector: 'app-form-theme',
  imports: [CommonModule, FormsModule],
  templateUrl: './form-theme.html',
  styleUrl: './form-theme.css'
})
export class FormTheme implements OnInit {
  liste = 0;
  details?: ListeModel;
  groups: GroupTheme[] = [];
  themes: ThemeModel[] = [];
  selected: number[] = [];
  changes: Record<number, number | null> = {};
  keyword = '';
  page = 0;
  readonly pageSize = 20;
  loading = false;
  saving = false;
  error = '';
  success = '';
  private role = '';

  constructor(private themeService: ThemeServiceImpl, private listeService: ListeServiceImpl, private auth: AuthServiceImpl) {}

  ngOnInit(): void {
    this.liste = Number(localStorage.getItem('newListe') || 0);
    this.role = this.auth.getUser()?.role || '';
    if (!this.liste) { this.error = 'Sélectionnez une liste pour gérer ses thématiques.'; return; }
    this.loading = true;
    forkJoin({ list: this.listeService.findById(this.liste), themes: this.themeService.findAll(), groups: this.themeService.findGroups(this.liste) })
      .pipe(finalize(() => this.loading = false)).subscribe({
        next: data => {
          this.details = data.list.results;
          this.themes = data.themes.results;
          this.groups = data.groups.results;
          const assigned = new Set(this.groups.map(group => group.themeId));
          this.selected = this.themes.filter(theme => assigned.has(theme.id)).map(theme => theme.id);
          if (!this.selected.length) this.selected = this.themes.map(theme => theme.id);
        },
        error: err => this.error = err.error?.message || err.error?.error || 'Impossible de charger les thématiques.'
      });
  }

  get canEdit(): boolean {
    return ['ROLE_ADMIN', 'ROLE_ECOLE_ADMIN'].includes(this.role) && !!this.details && !this.details.isArchived && !this.details.isComplet;
  }
  get dirty(): boolean { return Object.keys(this.changes).length > 0; }
  get filtered(): GroupTheme[] {
    const term = this.keyword.trim().toLocaleLowerCase();
    return this.groups.filter(group => group.libelle.toLocaleLowerCase().includes(term));
  }
  get pages(): number { return Math.ceil(this.filtered.length / this.pageSize); }
  get visible(): GroupTheme[] { return this.filtered.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize); }
  value(group: GroupTheme): number | null { return Object.hasOwn(this.changes, group.id) ? this.changes[group.id] : group.themeId; }
  change(group: GroupTheme, theme: number | null): void {
    if (!this.canEdit || this.saving) return;
    if (theme === group.themeId) delete this.changes[group.id];
    else this.changes[group.id] = theme;
    this.success = '';
  }
  isActive(id: number): boolean { return this.themes.some(theme => theme.id === id); }
  toggle(id: number, checked: boolean): void {
    this.selected = checked ? [...this.selected, id] : this.selected.filter(value => value !== id);
  }
  applyRandom(): void {
    if (!this.canEdit || this.saving || this.dirty || !this.selected.length || !this.groups.length) return;
    this.save({ liste: this.liste, themes: this.selected.map(id => ({ id })) }, true);
  }
  saveChanges(): void {
    if (!this.canEdit || this.saving || !this.dirty) return;
    this.save({ liste: this.liste, assignments: Object.entries(this.changes).map(([id, theme]) => ({ groupe: Number(id), theme })) }, false);
  }
  private save(payload: object, random: boolean): void {
    this.saving = true; this.error = ''; this.success = '';
    this.themeService.assignThemes(payload).subscribe({
      next: response => {
        if (response.data !== 0) { this.error = response.message || 'Enregistrement impossible.'; this.saving = false; return; }
        if (!random) {
          for (const group of this.groups) {
            if (Object.hasOwn(this.changes, group.id)) {
              group.themeId = this.changes[group.id];
              group.theme = this.themes.find(theme => theme.id === group.themeId)?.libelle || null;
            }
          }
          this.changes = {};
          this.success = 'Les ajustements ont été enregistrés.';
          this.saving = false;
        } else {
          this.themeService.findGroups(this.liste).pipe(finalize(() => this.saving = false)).subscribe({
            next: data => { this.groups = data.results; this.success = 'Les thématiques ont été réparties aléatoirement.'; },
            error: () => this.error = 'Répartition enregistrée. Rechargez la page pour actualiser les groupes.'
          });
        }
      },
      error: err => { this.error = err.error?.message || err.error?.error || 'Impossible d’enregistrer les thématiques.'; this.saving = false; }
    });
  }
}
