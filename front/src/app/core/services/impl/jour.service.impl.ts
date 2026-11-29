import { Injectable } from "@angular/core";
import { JourService } from "../jour.service";
import { Observable } from "rxjs";
import { JourModel, JourPointage } from "../../models/jour.model";
import { FindRequestResponse, RestResponse } from "../../models/rest.response";
import { environment } from "../../../../environments/environment";
import { HttpClient, HttpHeaders } from "@angular/common/http";

@Injectable({
    providedIn: 'root'
})

export class JourServiceImpl implements JourService{
    private apiUrlFind=`${environment.APIURL}/lister-jour`;
    constructor(private http:HttpClient){}

    /** Le compte connecté signale (ou annule) son pointage pour la journée. */
    setPointage(jour: number, pointee: boolean): Observable<{message: string; data: JourPointage}> {
        return this.http.patch<{message: string; data: JourPointage}>(`${environment.APIURL}/jour-pointage`, {jour, pointee});
    }

    findJour(jour: any): Observable<FindRequestResponse<JourModel>> {
        return this.http.get<FindRequestResponse<JourModel>>(`${environment.APIURL}/find-jour?jour=${jour}`);
    }

    /** « Modifier la date… » (date au format AAAA-MM-JJ). */
    changerDate(jour: number, date: string): Observable<{message: string; data: number}> {
        return this.http.patch<{message: string; data: number}>(`${environment.APIURL}/jour-date`, {jour, date});
    }

    modifJr(jour: any): Observable<any> {
        return this.http.patch<any>(`${environment.APIURL}/jour-modif?jour=${jour}`, null);
    }

    addJour(liste: any, date: any): Observable<any> {
        const headers = new HttpHeaders(environment.JSONHeaders);
        return this.http.post<any>(`${environment.APIURL}/add-jour/${liste}`, date, {headers});
    }

    findAllListe(liste: any): Observable<RestResponse<JourModel[]>> {
        return this.http.get<RestResponse<JourModel[]>>(`${this.apiUrlFind}?liste=${liste}`);
    }
    
}
