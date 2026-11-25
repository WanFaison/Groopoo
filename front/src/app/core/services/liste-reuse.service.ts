import { Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { studentDraftProblems } from '../import/group-import';
import { EtudiantServiceImpl } from './impl/etudiant.service.impl';
import { ListeServiceImpl } from './impl/list.service.impl';

/**
 * « Réutiliser » une liste : prépare la page « Générer des groupes » avec les étudiants,
 * le nom, l'organisation, l'année et les critères de la liste d'origine.
 * Les réglages de taille ou de nombre de groupes déjà choisis restent inchangés.
 */
@Injectable({ providedIn: 'root' })
export class ListeReuseService {
  constructor(private listeService: ListeServiceImpl, private etudiantService: EtudiantServiceImpl) {}

  /** Renvoie les problèmes détectés sur les étudiants (vide si tout est complet). */
  prepare(listeId: number): Observable<string[]> {
    return forkJoin({ liste: this.listeService.findById(listeId), etudiants: this.etudiantService.findByListe(listeId) }).pipe(
      map(({ liste, etudiants }) => {
        // Stockés tels que renvoyés par l'API, comme avant : la page Générer les normalise à son ouverture.
        const students = etudiants.results ?? [];
        const source = liste.results;
        localStorage.setItem('etudiants', JSON.stringify(students));
        // Exactement le format d'avant (lu tel quel par la page Générer).
        localStorage.setItem('formData', JSON.stringify(source.critere ?? null));
        if (source.libelle) localStorage.setItem('nomGrp', source.libelle);
        if (source.ecoleId) localStorage.setItem('ecoleListe', String(source.ecoleId));
        if (source.annee) localStorage.setItem('anneeListe', String(source.annee));
        localStorage.setItem('homeMenu', '2');
        return studentDraftProblems(students);
      })
    );
  }
}
