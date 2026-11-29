import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export type DemandeDevis = { etablissement: string; membres: number; contact: string };
export type DemandeDevisRecue = DemandeDevis & { id: number; date: string; traitee: boolean };

/** Appels de la page publique (sans compte) et leur suivi par l'administrateur. */
@Injectable({ providedIn: 'root' })
export class PublicService {
  private http = inject(HttpClient);

  demanderDevis(d: DemandeDevis): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${environment.APIURL}/public/devis`, d);
  }

  /** Connexion › « Mot de passe oublié ? » : prévient l'administrateur (journal du Monitoring). */
  motDePasseOublie(identifiant: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${environment.APIURL}/public/mot-de-passe-oublie`, { identifiant });
  }

  devisRecus(): Observable<{ results: DemandeDevisRecue[]; totalItems: number }> {
    return this.http.get<{ results: DemandeDevisRecue[]; totalItems: number }>(`${environment.APIURL}/monitoring/devis`);
  }

  marquerTraitee(id: number, traitee: boolean): Observable<{ data: DemandeDevisRecue }> {
    return this.http.patch<{ data: DemandeDevisRecue }>(`${environment.APIURL}/monitoring/devis-traitee`, { id, traitee });
  }
}
