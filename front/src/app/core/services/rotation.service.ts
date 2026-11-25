import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { RestResponse } from '../models/rest.response';

export type RotationEnregistree = {
  id: number;
  coachId: number;
  coach: string;
  salle: string | null;
  jourId: number;
  jour: string;
  date: string | null;
  parametres: { taille: number; regle: 'strict' | 'moins'; separes: [number, number][] };
  /** seances[s][g] = identifiants des membres. */
  seances: number[][][];
  enregistreLe: string;
};

/** Rotations sans répétition enregistrées (une par coach et par journée). */
@Injectable({ providedIn: 'root' })
export class RotationService {
  private http = inject(HttpClient);

  lister(liste: number, coach = 0): Observable<RestResponse<RotationEnregistree[]>> {
    return this.http.get<RestResponse<RotationEnregistree[]>>(`${environment.APIURL}/rotations`, { params: { liste, coach } });
  }

  enregistrer(data: { liste: number; coach: number; jour: number; parametres: RotationEnregistree['parametres']; seances: number[][][] }): Observable<{ message: string; data: RotationEnregistree }> {
    return this.http.put<{ message: string; data: RotationEnregistree }>(`${environment.APIURL}/rotation`, data);
  }

  supprimer(rotation: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${environment.APIURL}/rotation`, { params: { rotation } });
  }
}
