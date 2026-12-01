import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import * as XLSX from 'xlsx';
import { finalize } from 'rxjs';
import { ImportedCredentials, ImportedUser, parseUserWorkbook } from '../../import/user-import';
import { REFERENTIELS, ReferentielKind, ReferentielRow, parseReferentielWorkbook, referentielTemplate } from '../../import/referentiel-import';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { ReferentielServiceImpl } from '../../services/impl/referentiel.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';

export type ExcelImportKind = ReferentielKind | 'coach';

/**
 * Panneau « Importer Excel » des rubriques de Base de données.
 * Le bouton d'ouverture est dans la barre de la page : (click)="excelImport.toggle()".
 */
@Component({
  selector: 'app-excel-import',
  imports: [CommonModule],
  templateUrl: './excel-import.component.html',
  styleUrl: './excel-import.component.css'
})
export class ExcelImportComponent {
  @Input({ required: true }) kind!: ExcelImportKind;
  @Output() imported = new EventEmitter<void>();

  open = false;
  fileName = '';
  rows: ReferentielRow[] = [];
  users: ImportedUser[] = [];
  credentials: ImportedCredentials[] = [];
  reading = false;
  saving = false;
  templateLoading = false;
  error = '';
  success = '';

  constructor(private referentielService: ReferentielServiceImpl, private userService: UserServiceImpl, private ecoleService: EcoleServiceImpl, private auth: AuthServiceImpl) {}

  /** Responsable d'école : sans organisation indiquée, le coach est rattaché à la sienne. */
  private get estResponsable(): boolean { return this.auth.getUser()?.role === 'ROLE_ECOLE_ADMIN'; }

  get isCoach(): boolean { return this.kind === 'coach'; }
  get title(): string { return this.isCoach ? 'coachs' : REFERENTIELS[this.kind as ReferentielKind].title; }
  get count(): number { return this.isCoach ? this.users.length : this.rows.length; }
  get columns(): { key: string; header: string }[] {
    return this.isCoach
      ? [{ key: 'nom', header: 'Nom' }, { key: 'prenom', header: 'Prénom' }, { key: 'email', header: 'Email' }, { key: 'organisations', header: 'Organisations' }]
      : REFERENTIELS[this.kind as ReferentielKind].columns.map(c => ({ key: c.key, header: c.header }));
  }
  get preview(): Record<string, unknown>[] {
    return (this.isCoach ? this.users : this.rows) as unknown as Record<string, unknown>[];
  }

  toggle(): void {
    this.open = !this.open;
  }

  downloadTemplate(): void {
    if (this.templateLoading) return;
    this.templateLoading = true; this.error = '';
    const needsSchools = this.isCoach || this.kind === 'etage' || this.kind === 'salle';
    if (!needsSchools) {
      this.save(referentielTemplate(this.kind as ReferentielKind));
      this.templateLoading = false;
      return;
    }
    this.ecoleService.findAll().pipe(finalize(() => this.templateLoading = false)).subscribe({
      next: data => {
        const schools = (data.results ?? []).map(e => ({ id: e.id, libelle: e.libelle }));
        this.save(this.isCoach ? this.coachTemplate(schools) : referentielTemplate(this.kind as ReferentielKind, schools));
      },
      error: () => { this.error = 'Impossible de charger les organisations pour préparer le modèle.'; this.open = true; }
    });
  }

  readFile(event: Event): void {
    if (this.saving || this.reading) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.reset();
    if (file.size > 10 * 1024 * 1024) { this.error = 'Le fichier ne doit pas dépasser 10 Mo.'; input.value = ''; return; }
    this.reading = true;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const book = XLSX.read(reader.result, { type: 'array' });
        if (this.isCoach) this.users = parseUserWorkbook(book, { onlyCoach: true, orgFacultative: this.estResponsable });
        else this.rows = parseReferentielWorkbook(this.kind as ReferentielKind, book);
        this.fileName = file.name;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Fichier Excel illisible.';
      } finally {
        this.reading = false; input.value = '';
      }
    };
    reader.onerror = () => { this.reading = false; input.value = ''; this.error = 'Impossible de lire le fichier.'; };
    reader.readAsArrayBuffer(file);
  }

  submit(): void {
    if (this.saving || this.reading || !this.count) return;
    this.saving = true; this.error = ''; this.success = '';
    if (this.isCoach) {
      this.userService.importUsers(this.users).pipe(finalize(() => this.saving = false)).subscribe({
        next: response => {
          this.credentials = [...this.credentials, ...response.data];
          this.success = `${response.data.length} coach(s) créé(s). Téléchargez leurs identifiants avant de quitter la page.`;
          this.users = []; this.fileName = ''; this.imported.emit();
        },
        error: error => this.error = this.failure(error)
      });
      return;
    }
    const kind = this.kind as ReferentielKind;
    this.referentielService.import(kind, this.rows).pipe(finalize(() => this.saving = false)).subscribe({
      next: ({ data }) => {
        const parts = [`${data.created} ${REFERENTIELS[kind].plural} créé(s)`];
        if (data.etagesCreated) parts.push(`${data.etagesCreated} étage(s) créé(s) automatiquement`);
        if (data.skipped) parts.push(`${data.skipped} déjà existant(s) ignoré(s)${data.skippedLabels.length ? ' : ' + data.skippedLabels.join(', ') + (data.skipped > data.skippedLabels.length ? '…' : '') : ''}`);
        this.success = parts.join(' · ') + '.';
        this.rows = []; this.fileName = ''; this.imported.emit();
      },
      error: error => this.error = this.failure(error)
    });
  }

  downloadCredentials(): void {
    if (!this.credentials.length) return;
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Nom', 'Prénom', 'Email', 'Identifiant', 'Mot de passe initial'],
      ...this.credentials.map(user => [user.nom, user.prenom, user.email, user.username, user.initialPassword])
    ]);
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Identifiants');
    XLSX.writeFile(book, 'Groopoo_identifiants_coachs.xlsx');
  }

  cell(row: Record<string, unknown>, key: string): string {
    return String(row[key] ?? '');
  }

  private reset(): void {
    this.error = ''; this.success = ''; this.rows = []; this.users = []; this.fileName = '';
  }

  private coachTemplate(schools: { id: number; libelle: string }[]): XLSX.WorkBook {
    const book = XLSX.utils.book_new();
    const data = XLSX.utils.aoa_to_sheet([['Nom', 'Prénom', 'Email', this.estResponsable ? 'Organisations (facultatif)' : 'Organisations', 'Téléphone (facultatif)']]);
    data['!cols'] = [{ wch: 20 }, { wch: 24 }, { wch: 32 }, { wch: 16 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(book, data, 'Coachs');
    const ref = XLSX.utils.aoa_to_sheet([['N°', 'Organisation'], ...schools.map(s => [s.id, (s.libelle ?? '').trim()])]);
    ref['!cols'] = [{ wch: 8 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(book, ref, 'Organisations');
    const help = XLSX.utils.aoa_to_sheet([
      ['Importer des coachs'], [''],
      ['Seule la première feuille (« Coachs ») est lue. Une ligne par coach. Exemple : DIOP | Awa | awa.diop@exemple.sn'],
      [this.estResponsable ? 'Organisations : laissez vide pour votre organisation, ou indiquez le N° de la feuille « Organisations » (plusieurs : 6;7).' : 'Organisations : N° de la feuille « Organisations » (ou son nom exact). Plusieurs : séparez par un point-virgule, ex. 6;7.'],
      ['Chaque coach reçoit un identifiant et un mot de passe initial, à télécharger après l’import.'],
      ['Les emails déjà utilisés bloquent l’import : aucun compte n’est créé tant que le fichier contient une erreur.'],
      ['200 coachs maximum par fichier. Comptez environ 1 seconde par coach.'],
    ]);
    help['!cols'] = [{ wch: 110 }];
    XLSX.utils.book_append_sheet(book, help, 'Instructions');
    return book;
  }

  private save(book: XLSX.WorkBook): void {
    XLSX.writeFile(book, `Groopoo_modele_${this.kind}.xlsx`);
  }

  private failure(error: any): string {
    const message = error?.error?.error ?? error?.error?.message;
    if (typeof message === 'string' && message) return message;
    if (error?.status === 0) return 'Le serveur est injoignable. Rien n’a été créé.';
    return 'Le serveur a interrompu l’import (délai dépassé ou erreur interne). Rien n’a été créé. Réessayez, ou importez le fichier en plusieurs parties.';
  }
}
