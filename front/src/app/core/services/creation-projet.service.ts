import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, throwError, tap } from 'rxjs';
import { ApiService } from './api.service';
import { NotifyService } from './notify.service';
import { ReturnResponse } from '../models/return.model';
import { EtudiantCreateXlsx } from '../models/etudiant.model';
import { normalizeStudentDraft, studentDraftProblems } from '../import/group-import';

/** Clés du brouillon « Nouveau projet » gardé dans le navigateur. */
export const BROUILLON = ['formData', 'tailleGrp', 'useGroupCount', 'nombreGroupes', 'etudiants', 'nomGrp', 'anneeListe'] as const;

export type Brouillon = {
  nom: string;
  ecole: number;
  annee: number;
  taille: number;
  useGroupCount: boolean;
  nombreGroupes: number;
  etudiants: EtudiantCreateXlsx[];
  criteres: unknown;
};

/**
 * Lance la création des groupes d'un nouveau projet à partir du brouillon (page Générer ou fenêtre
 * « Vos critères sont prêts »). Même requête qu'avant : POST de ReturnResponse vers l'API.
 */
@Injectable({ providedIn: 'root' })
export class CreationProjetService {
  private api = inject(ApiService);
  private notify = inject(NotifyService);
  private router = inject(Router);

  lireBrouillon(): Brouillon {
    const get = (k: string) => (typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null);
    let etudiants: EtudiantCreateXlsx[] = [];
    try { etudiants = normalizeStudentDraft(JSON.parse(get('etudiants') || '[]')); } catch { etudiants = []; }
    let criteres: unknown = [];
    try { criteres = JSON.parse(get('formData') || '[]'); } catch { criteres = []; }
    return {
      nom: get('nomGrp') ?? '',
      ecole: Number(get('ecoleListe')) || 0,
      annee: Number(get('anneeListe')) || 0,
      taille: Number(get('tailleGrp')) || 0,
      useGroupCount: get('useGroupCount') === 'true',
      nombreGroupes: Number(get('nombreGroupes')) || 0,
      etudiants,
      criteres,
    };
  }

  viderBrouillon(): void {
    BROUILLON.forEach(k => localStorage.removeItem(k));
  }

  /**
   * state : 0 = aléatoire ou critères, 1 = par classe.
   * En cas de succès : brouillon vidé, ouverture du projet créé.
   */
  creer(b: Brouillon, state = 0, avecCriteres = true): Observable<{ data: number }> {
    const problems = studentDraftProblems(b.etudiants);
    if (problems.length) {
      return throwError(() => new Error(`${problems.length} membre(s) incomplet(s) : ` + problems.slice(0, 8).join(' ; ')
        + (problems.length > 8 ? ' …' : '.') + ' Retirez-les de la liste ou corrigez le fichier.'));
    }
    const payload: ReturnResponse = {
      ecole: b.ecole,
      annee: b.annee,
      taille: b.useGroupCount ? 0 : b.taille,
      ...(b.useGroupCount ? { nombreGroupes: b.nombreGroupes } : {}),
      nom: b.nom.trim(),
      etudiants: b.etudiants,
      criteres: !b.useGroupCount && avecCriteres ? b.criteres : [],
      state,
      status: 200,
    };
    this.notify.notice('Création des groupes en cours : cela peut prendre un moment selon le nombre de membres.');
    return this.api.sendDataToBackend(payload).pipe(tap((response: { data: number }) => {
      this.viderBrouillon();
      void this.router.navigateByUrl(`/app/projets/${response.data}/groupes`);
    }));
  }

  /** Message lisible pour une erreur de création. */
  static message(error: unknown): string {
    if (error instanceof Error) return error.message;
    const e = error as { error?: { error?: unknown; message?: unknown } };
    const m = e?.error?.error ?? e?.error?.message;
    return typeof m === 'string' ? m : '';
  }
}
