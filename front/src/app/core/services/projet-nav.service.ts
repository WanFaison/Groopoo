import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

/** Les six étapes d'un projet (spécifications §1.1 et §3.2). */
export type EtapeCle = 'groupes' | 'coachs' | 'thematiques' | 'journees' | 'notes' | 'finalistes';

export type Etape = {
  cle: EtapeCle;
  num: number;
  label: string;
  /** Droit nécessaire pour voir l'étape (null = tout le monde). */
  droits: string[] | null;
};

export const ETAPES: Etape[] = [
  { cle: 'groupes', num: 1, label: 'Groupes', droits: null },
  { cle: 'coachs', num: 2, label: 'Coachs & salles', droits: ['COACHS_AFFECTER', 'COACHS_CHANGER', 'JURYS'] },
  { cle: 'thematiques', num: 3, label: 'Thématiques', droits: ['THEMATIQUES'] },
  { cle: 'journees', num: 4, label: 'Journées & émargement', droits: ['JOURNEES_AJOUTER', 'JOURNEES_DATE', 'JOURNEES_SUPPRIMER', 'ABSENCES', 'POINTAGE'] },
  { cle: 'notes', num: 5, label: 'Notes', droits: ['NOTES'] },
  { cle: 'finalistes', num: 6, label: 'Finalistes & jury', droits: ['FINALISTES'] },
];

/**
 * Anciens numéros d'onglet de l'écran « liste » → adresse relative au projet.
 * 0 groupes · 1 journées · 2 notes · 3 coachs · 4 finalistes · 5 jurys · 6 émargement · 7 salles · 8 thématiques
 */
export const ANCIENS_ONGLETS: Record<number, string> = {
  0: 'groupes', 1: 'journees', 2: 'notes', 3: 'coachs', 4: 'finalistes',
  5: 'coachs/jurys', 6: 'journees/emargement', 7: 'coachs/salles', 8: 'thematiques',
};

/** Projet affiché (identifiant lu par les pages des étapes). */
export function projetCourant(): number {
  return typeof localStorage !== 'undefined' ? Number(localStorage.getItem('newListe')) || 0 : 0;
}

/** Navigation entre les écrans d'un projet : une adresse par étape (/app/projets/{id}/{étape}). */
@Injectable({ providedIn: 'root' })
export class ProjetNavService {
  private router = inject(Router);

  lien(projet: number, chemin = 'groupes'): string {
    return `/app/projets/${projet}/${chemin}`;
  }

  ouvrir(projet: number, chemin = 'groupes'): Promise<boolean> {
    localStorage.setItem('newListe', String(projet));
    return this.router.navigateByUrl(this.lien(projet, chemin));
  }

  /** Remplace l'ancien « changeState(n) + rechargement de la page ». */
  allerA(onglet: number | string, projet = projetCourant()): Promise<boolean> {
    const chemin = ANCIENS_ONGLETS[Number(onglet)] ?? 'groupes';
    return this.router.navigateByUrl(this.lien(projet, chemin));
  }
}
