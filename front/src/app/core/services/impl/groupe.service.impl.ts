import { Injectable } from "@angular/core";
import { GroupeService } from "../groupe.service";
import { Observable } from "rxjs";
import { GroupeFinalModel, GroupeJourModel, GroupeModel, GroupeReqModel, ClassementRubrique } from "../../models/groupe.model";
import { RestResponse } from "../../models/rest.response";
import { HttpClient } from "@angular/common/http";
import { environment } from "../../../../environments/environment";

export type CoachRoomChangeResponse = {data: number; status: number; message: string; group: {id: number; coach: string; salle: string}; roomGroups?: {id: number; salle: string}[]};

@Injectable({
    providedIn: 'root'
})

export class GroupeServiceImpl implements GroupeService{
    private apiUrl=`${environment.APIURL}/liste-groupe`;
    constructor(private http:HttpClient){}

    getSalleSheet(liste:number, motif:string = 'salle'): Observable<any> {
        return this.http.get(`${environment.APIURL}/coach-export?liste=${liste}&motif=${motif}`, { responseType: 'blob' });
    }

    changerGrpCoach(groupe:number, coach:number, salle?:number): Observable<CoachRoomChangeResponse> {
        return this.http.patch<CoachRoomChangeResponse>(`${environment.APIURL}/change-groupe-coach?groupe=${groupe}&coach=${coach}${salle ? `&salle=${salle}` : ''}`, null);
    }

    findByJour(jour: number, coach: number, page: number=0, limit: number=1, groupe:number=0): Observable<RestResponse<GroupeJourModel[]>> {
        return this.http.get<RestResponse<GroupeJourModel[]>>(`${environment.APIURL}/etd-groupe?jour=${jour}&page=${page}&limit=${limit}&coach=${coach}&groupe=${groupe}`);
    }

    findAllReq(liste: number, coach: number): Observable<RestResponse<GroupeReqModel[]>> {
        return this.http.get<RestResponse<GroupeReqModel[]>>(`${environment.APIURL}/all-groupe?liste=${liste}&coach=${coach}`);
    }

    findAll(liste:number, page: number=0, limit:number =10, filters: {keyword?: string; salle?: number; coach?: number; groupe?: number} = {}): Observable<RestResponse<GroupeModel[]>> {
        const params: Record<string, string | number> = {liste, page, limit};
        if (filters.keyword?.trim()) params['keyword'] = filters.keyword.trim();
        if (filters.salle) params['salle'] = filters.salle;
        if (filters.coach) params['coach'] = filters.coach;
        if (filters.groupe) params['groupe'] = filters.groupe;
        return this.http.get<RestResponse<GroupeModel[]>>(this.apiUrl, {params})
    }

    /** Tous les groupes de la liste (destinations d'un transfert d'étudiant, y compris pour un coach). */
    /** Étape Groupes : tous les groupes du projet SANS leurs membres (léger) ; keyword cherche aussi dans les membres. */
    findParCoach(liste: number, keyword = ''): Observable<RestResponse<GroupeModel[]>> {
        return this.http.get<RestResponse<GroupeModel[]>>(`${environment.APIURL}/groupes-par-coach`, {params: {liste, keyword}});
    }

    findTransferTargets(liste: number): Observable<RestResponse<{id: number; libelle: string; coach: string | null}[]>> {
        return this.http.get<RestResponse<{id: number; libelle: string; coach: string | null}[]>>(`${environment.APIURL}/groupes-transfert`, {params: {liste}});
    }

    /** Coachs et salles présents dans la liste, pour filtrer les groupes. */
    findFilters(liste: number): Observable<RestResponse<{coachs: {id: number; libelle: string}[]; salles: {id: number; libelle: string}[]}>> {
        return this.http.get<RestResponse<{coachs: {id: number; libelle: string}[]; salles: {id: number; libelle: string}[]}>>(`${environment.APIURL}/liste-groupe-filtres`, {params: {liste}});
    }

    removeEmptyGroups(): Observable<any>{
        return this.http.delete<any>(`${environment.APIURL}/remove-empty-groups`);
    }

    findTop100(liste: number): Observable<RestResponse<GroupeFinalModel[]>>{
        return this.http.get<RestResponse<GroupeFinalModel[]>>(`${environment.APIURL}/top-100?liste=${liste}`)
    }

    findTop2PerCoach(liste: number): Observable<RestResponse<GroupeFinalModel[]>>{
        return this.http.get<RestResponse<GroupeFinalModel[]>>(`${environment.APIURL}/top-2?liste=${liste}`)
    }

    /** Top N global, top N par coach / thématique / jury, ou finalistes retenus. */
    findClassement(liste: number, rubrique: ClassementRubrique, n: number): Observable<RestResponse<GroupeFinalModel[]>> {
        return this.http.get<RestResponse<GroupeFinalModel[]>>(`${environment.APIURL}/classement`, {params: {liste, rubrique, n}});
    }

    /** La sélection envoyée remplace les finalistes précédents. */
    setFinalistes(liste: number, groupes: number[]): Observable<{message: string; data: number}> {
        return this.http.put<{message: string; data: number}>(`${environment.APIURL}/finalistes`, {liste, groupes});
    }

    getFinalisteSheet(liste: number, mode:string, number: number): Observable<any> {
        return this.http.get(`${environment.APIURL}/finaliste-export?liste=${liste}&mode=${mode}&number=${number}`, { responseType: 'blob' });
    }

}
