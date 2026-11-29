import { Injectable } from "@angular/core";
import { CoachService } from "../coach.service";
import { Observable } from "rxjs";
import { CoachModel } from "../../models/coach.model";
import { RequestResponse, RestResponse } from "../../models/rest.response";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { environment } from "../../../../environments/environment";

@Injectable({
    providedIn: 'root'
})

export class CoachServiceImpl implements CoachService{
    constructor(private http:HttpClient){}

    /** Archive le compte du coach, ou le rétablit s'il est archivé (Paramètres > Coachs). */
    basculerArchive(coach: number): Observable<any> {
        return this.http.patch<any>(`${environment.APIURL}/user-modif?user=${coach}&motif=0`, null);
    }

    /** Supprime le compte du coach (même action que « Supprimer » dans Utilisateurs). */
    modifCoach(coach: number): Observable<any> {
        return this.http.patch<any>(`${environment.APIURL}/user-modif?user=${coach}&motif=1`, null);
    }

    findAllNotInListe(liste: number, final:number=0): Observable<RestResponse<CoachModel[]>> {
        return this.http.get<RestResponse<CoachModel[]>>(`${environment.APIURL}/coach-find-unaffected?liste=${liste}&final=${final}`);
    }

    transferCoach(coach: number, jury: number): Observable<RequestResponse> {
        return this.http.patch<RequestResponse>(`${environment.APIURL}/coach-transfer?coach=${coach}&jury=${jury}`, null);
    }

    findById(coach: number): Observable<RestResponse<CoachModel>> {
        return this.http.get<RestResponse<CoachModel>>(`${environment.APIURL}/coach-find?coach=${coach}`);
    }

    findAllExceptOne(groupe:number): Observable<RestResponse<CoachModel[]>> {
        return this.http.get<RestResponse<CoachModel[]>>(`${environment.APIURL}/except-one-coach?groupe=${groupe}`)
    }

    assignCoaches(data: any): Observable<any> {
        const headers = new HttpHeaders(environment.JSONHeaders);
        return this.http.post(`${environment.APIURL}/assign-coach`, data, {headers});
    }

    /** Coachs de l'école avec leur salle et leur nombre de groupes dans la liste. */
    findCoachsListe(liste: number): Observable<RestResponse<CoachModel[]>> {
        return this.http.get<RestResponse<CoachModel[]>>(`${environment.APIURL}/coachs-liste`, {params: {liste}});
    }

    /** Ajoute un 2e coach dans une salle : il reprend les groupes indiqués de cette salle. */
    ajouterCoachSalle(liste: number, salle: number, coach: number, groupes: number[]): Observable<{message: string; data: number}> {
        return this.http.post<{message: string; data: number}>(`${environment.APIURL}/ajouter-coach-salle`, {liste, salle, coach, groupes});
    }

    /** Remplace le coach d'une salle par un coach libre (groupes, salle et jurys). */
    remplacerCoach(liste: number, ancien: number, nouveau: number): Observable<{message: string; data: number}> {
        return this.http.patch<{message: string; data: number}>(`${environment.APIURL}/remplacer-coach`, {liste, ancien, nouveau});
    }

    /** Tous les coachs actifs d'une organisation (pour « Tout sélectionner »). */
    findAllByEcole(ecole: number): Observable<RestResponse<CoachModel[]>> {
        return this.http.get<RestResponse<CoachModel[]>>(`${environment.APIURL}/all-coach`, {params: {ecole}});
    }

    findByListe(liste: number): Observable<RestResponse<CoachModel[]>> {
        return this.http.get<RestResponse<CoachModel[]>>(`${environment.APIURL}/get-coach?liste=${liste}`);
    }

    /** Crée un compte coach (email unique) ou modifie le coach coachId. */
    addCoach(data: any, coachId:number = 0): Observable<any> {
        const headers = new HttpHeaders(environment.JSONHeaders);
        const ecole = Number(data.ecole) || 0;
        const fields = {nom: data.nom, prenom: data.prenom, email: data.email, telephone: data.tel ?? ''};
        if (coachId > 0) {
            return this.http.patch(`${environment.APIURL}/coach-update`, {...fields, id: coachId, ecole}, {headers});
        }
        return this.http.post(`${environment.APIURL}/add-user`, {...fields, profil: 'COACH', ecole: ecole ? [ecole] : []}, {headers});
    }

    findAllPg(page: number, keyword: string='', ecole: number, liste:number=0): Observable<RestResponse<CoachModel[]>> {
        return this.http.get<RestResponse<CoachModel[]>>(`${environment.APIURL}/liste-coach?page=${page}&keyword=${keyword}&ecole=${ecole}&liste=${liste}`);
    }
    
}