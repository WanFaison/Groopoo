import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Éléments gérés dans Paramètres > Lieux et Pédagogie. */
export type TypeParametre = 'ecole' | 'etage' | 'salle' | 'annee' | 'theme';

export type Dependances = { utilise: boolean; dependances: string[] };

/** Paramètres (§4.15) : dépendances, suppression définitive, archivage réversible. */
@Injectable({ providedIn: 'root' })
export class ParametreService {
  private http = inject(HttpClient);
  private api = environment.APIURL;

  dependances(type: TypeParametre, id: number): Observable<Dependances> {
    return this.http.get<Dependances>(`${this.api}/parametre-dependances`, { params: { type, id } });
  }

  supprimer(type: TypeParametre, id: number): Observable<{ message: string; data: number }> {
    return this.http.delete<{ message: string; data: number }>(`${this.api}/parametre`, { params: { type, id } });
  }

  /** archive = false : rétablit l'élément (bouton « Annuler »). */
  archiver(type: TypeParametre, id: number, archive = true): Observable<{ message: string; data: number }> {
    return this.http.patch<{ message: string; data: number }>(`${this.api}/parametre-archive`, { type, id, archive });
  }
}
