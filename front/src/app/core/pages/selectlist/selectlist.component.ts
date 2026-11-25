import { Component, OnInit } from '@angular/core';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { Router, RouterLink } from '@angular/router';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { LogUser } from '../../models/user.model';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as XLSX from 'xlsx';
import { AnneeModel } from '../../models/annee.model';
import { EcoleModel } from '../../models/ecole.model';
import { RestResponse } from '../../models/rest.response';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { ImportedGroup, parseGroupWorkbook } from '../../import/group-import';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';

/** Même clé que le serveur (GroupImportCoachResolver::nameKey) : sans accents, casse, ponctuation ni ordre des mots. */
export function nameKey(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean).sort().join(' ');
}

export type CoachInconnu = { groupe: string; coach: string; ambigu: boolean };

@Component({
  selector: 'app-selectlist',
  imports: [FormsModule, CommonModule, RouterLink],
  templateUrl: './selectlist.component.html',
  styleUrl: './selectlist.component.css'
})
export class SelectlistComponent implements OnInit {
  ecoleResponse?: RestResponse<EcoleModel[]>;
  anneeResponse?: RestResponse<AnneeModel[]>;
  etudiantGroups: ImportedGroup[] = [];
  fileName = '';
  /** Nom du projet (prérempli avec le nom du fichier). */
  nomProjet = '';
  dragOver = false;
  /** Comptes coach de l'organisation choisie, par clé de nom ; null tant qu'ils ne sont pas chargés. */
  private coachKeys: Map<string, number> | null = null;
  private coachEcole = 0;
  annee = 0;
  ecole = 0;
  errorMessage = '';
  reading = false;
  submitting = false;
  groupedByClass = false;
  user?: LogUser;
  private selection = 0;

  constructor(private router: Router, private authService: AuthServiceImpl,
    private listeService: ListeServiceImpl, private ecoleService: EcoleServiceImpl,
    private anneeService: AnneeServiceImpl, private coachService: CoachServiceImpl) {}

  ngOnInit(): void {
    this.user = this.authService.getUser();
    if (!this.authService.can('LISTES_IMPORTER')) {
      this.router.navigate(['/app/not-found']);
      return;
    }
    this.ecole = Number(localStorage.getItem('ecoleListe')) || 0;
    this.annee = Number(localStorage.getItem('anneeListe')) || 0;
    this.ecoleService.findAll().subscribe({
      next: data => {
        this.ecoleResponse = data;
        if (!data.results.some(school => school.id === this.ecole)) {
          this.ecole = this.user?.role === 'ROLE_ECOLE_ADMIN' && data.results.length === 1 ? data.results[0].id : 0;
        }
        this.chargerCoachs();
      },
      error: () => this.errorMessage = 'Impossible de charger les organisations. Vérifiez votre connexion.'
    });
    this.anneeService.findAll().subscribe({
      next: data => {
        this.anneeResponse = data;
        if (!data.results.some(year => year.id === this.annee)) this.annee = 0;
      },
      error: () => this.errorMessage = 'Impossible de charger les années. Vérifiez votre connexion.'
    });
  }

  get isAdmin(): boolean {
    return this.user?.role === 'ROLE_ADMIN';
  }

  get studentCount(): number {
    return this.etudiantGroups.reduce((sum, group) => sum + group.etudiants.length, 0);
  }

  get hasAbsences(): boolean {
    return this.etudiantGroups.some(group => group.etudiants.some(etd => (etd.absences ?? 0) > 0));
  }
  absencesOf(group: ImportedGroup): number {
    return group.etudiants.reduce((sum, etd) => sum + (etd.absences ?? 0), 0);
  }

  get hasCoaches(): boolean {
    return this.etudiantGroups.some(group => !!group.coach);
  }

  /** Coachs écrits dans le fichier sans compte coach (ou avec plusieurs comptes homonymes) dans l'organisation. */
  get coachsInconnus(): CoachInconnu[] {
    if (!this.coachKeys) return [];
    return this.etudiantGroups.filter(g => !!g.coach?.trim()).flatMap(g => {
      const n = this.coachKeys!.get(nameKey(g.coach!)) ?? 0;
      return n === 1 ? [] : [{ groupe: g.groupName, coach: g.coach!.trim(), ambigu: n > 1 }];
    });
  }

  /** Raison du bouton « Importer les groupes » désactivé ; '' quand l'import est possible. */
  get raisonImport(): string {
    if (this.reading) return 'Lecture du fichier en cours…';
    if (this.submitting) return 'Import en cours…';
    const manque = [!this.studentCount && 'un fichier', !this.ecole && 'une organisation', !this.annee && 'une année',
      !this.nomProjet.trim() && 'un nom de projet'].filter(Boolean);
    if (manque.length) return `Il manque ${manque.join(', ')}.`;
    if (this.coachsInconnus.length) return 'Des coachs du fichier n’ont pas de compte coach dans cette organisation.';
    return '';
  }

  get canImport(): boolean {
    return !this.raisonImport;
  }

  saveEcole(value: number): void {
    this.ecole = Number(value);
    localStorage.setItem('ecoleListe', String(this.ecole));
    this.chargerCoachs();
  }

  /** Charge les comptes coach de l'organisation pour vérifier les coachs du fichier avant l'import. */
  private chargerCoachs(): void {
    if (!this.ecole || this.coachEcole === this.ecole) return;
    const ecole = this.ecole;
    this.coachEcole = ecole;
    this.coachKeys = null;
    this.coachService.findAllByEcole(ecole).subscribe({
      next: r => {
        if (this.ecole !== ecole) return;
        const keys = new Map<string, number>();
        for (const c of r.results ?? []) {
          const k = nameKey(`${c.nom ?? ''} ${c.prenom ?? ''}`);
          keys.set(k, (keys.get(k) ?? 0) + 1);
        }
        this.coachKeys = keys;
      },
      error: () => { this.coachKeys = null; this.coachEcole = 0; },
    });
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = false;
    const file = event.dataTransfer?.files?.[0];
    if (file && !this.submitting) void this.lireFichier(file);
  }

  saveAnnee(value: number): void {
    this.annee = Number(value);
    localStorage.setItem('anneeListe', String(this.annee));
  }

  printTemplate(): void {
    this.listeService.getTemplate(1).subscribe({
      next: (data: Blob) => {
        const url = URL.createObjectURL(data);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'Groopoo import template.xlsx';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
      },
      error: error => this.errorMessage = this.serverError(error)
    });
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) await this.lireFichier(file, input);
  }

  async lireFichier(file: File, input?: HTMLInputElement): Promise<void> {
    const selection = ++this.selection;
    this.etudiantGroups = [];
    this.groupedByClass = false;
    this.errorMessage = '';
    this.fileName = file.name;
    this.nomProjet = file.name.replace(/\.[^/.]+$/, '');
    this.reading = false;
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      this.errorMessage = 'Choisissez un fichier Excel au format .xlsx ou .xls.';
      if (input) input.value = '';
      return;
    }
    this.reading = true;
    try {
      const buffer = await file.arrayBuffer();
      if (selection !== this.selection) return;
      const result = parseGroupWorkbook(XLSX.read(buffer, { type: 'array' }));
      this.etudiantGroups = result.groups;
      this.groupedByClass = result.groupedByClass;
    } catch (error) {
      if (selection === this.selection) {
        this.errorMessage = error instanceof Error ? error.message : 'Impossible de lire ce fichier Excel.';
        if (input) input.value = '';
      }
    } finally {
      if (selection === this.selection) this.reading = false;
    }
  }

  onSubmit(): void {
    if (!this.canImport) {
      this.errorMessage = this.raisonImport;
      return;
    }
    this.submitting = true;
    this.errorMessage = '';
    this.listeService.importList({
      ecole: this.ecole,
      annee: this.annee,
      fileName: this.nomProjet.trim(),
      etudiantGroups: this.etudiantGroups
    }).subscribe({
      next: () => {
        this.submitting = false;
        this.router.navigate(['/app/projets']);
      },
      error: error => {
        this.submitting = false;
        this.errorMessage = this.serverError(error);
      }
    });
  }

  private serverError(error: any): string {
    const message = error.error?.error || error.error?.message;
    return typeof message === 'string' ? message : error.status === 0
      ? 'Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.'
      : 'L’import a échoué. Vérifiez le fichier, l’organisation et l’année sélectionnées.';
  }
}
