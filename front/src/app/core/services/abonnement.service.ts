import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { LogUser } from '../models/user.model';

export type Pass = { montant: number; jours: number; membres: number; projets: number };
export type PaiementInfos = {
  wave_lien: string | null; wave_numero: string | null; orange_code: string | null; orange_numero: string | null;
  paiement_consignes: string | null; pass: Pass;
};
export type StatutCommande = 'en_attente' | 'declaree' | 'payee' | 'refusee' | 'expiree';
export type Commande = {
  id: number; reference: string; offre: string; montant: number; moyen: 'wave' | 'orange'; moyenLibelle: string; statut: StatutCommande;
  telephone: string | null; transaction: string | null; motif: string | null; creeLe: string; declareeLe: string | null;
  organisation: string; client: string; email: string | null;
};
export type Abonnement = { offre: 'pass' | 'etablissement'; debut: string; fin: string | null; quotaMembres: number | null; projetsRestants: number | null; reference: string | null };
export type MonAbonnement = {
  cliente: boolean; organisation?: string; actif: Abonnement | null; dernier: Abonnement | null; commande: Commande | null; pass: Pass;
};
export type Inscription = { nom: string; email: string; motDePasse: string; organisation: string; cgu: boolean };

/** Offres phase 1 : inscription, commande d'un Pass Projet (paiement par lien, validé par l'administrateur). */
@Injectable({ providedIn: 'root' })
export class AbonnementService {
  private http = inject(HttpClient);
  private api = environment.APIURL;

  inscrire(d: Inscription): Observable<{ token: string; user: LogUser }> { return this.http.post<{ token: string; user: LogUser }>(`${this.api}/public/inscription`, d); }
  paiementInfos(): Observable<{ results: PaiementInfos }> { return this.http.get<{ results: PaiementInfos }>(`${this.api}/public/paiement-infos`); }
  monAbonnement(): Observable<{ results: MonAbonnement }> { return this.http.get<{ results: MonAbonnement }>(`${this.api}/mon-abonnement`); }
  commander(moyen: 'wave' | 'orange'): Observable<{ data: Commande }> { return this.http.post<{ data: Commande }>(`${this.api}/commandes`, { moyen }); }
  declarer(reference: string, telephone: string, transaction: string): Observable<{ data: Commande }> {
    return this.http.patch<{ data: Commande }>(`${this.api}/commandes/declarer`, { reference, telephone, transaction });
  }
  // Administrateur de la plateforme
  commandes(): Observable<{ results: Commande[] }> { return this.http.get<{ results: Commande[] }>(`${this.api}/monitoring/commandes`); }
  valider(id: number): Observable<{ message: string; data: Commande }> { return this.http.patch<{ message: string; data: Commande }>(`${this.api}/monitoring/commande-valider`, { id }); }
  refuser(id: number, motif: string): Observable<{ data: Commande }> { return this.http.patch<{ data: Commande }>(`${this.api}/monitoring/commande-refuser`, { id, motif }); }
  activer(d: { ecole: number; offre: 'pass' | 'etablissement'; debut: string; fin: string; quota: number | null; projets: number | null }): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.api}/monitoring/abonnement-activer`, d);
  }
  enregistrerReglages(d: Partial<PaiementInfos>): Observable<{ message: string; data: PaiementInfos }> {
    return this.http.put<{ message: string; data: PaiementInfos }>(`${this.api}/reglages-paiement`, d);
  }
}
