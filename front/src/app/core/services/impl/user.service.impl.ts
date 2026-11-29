import { ImportedUser, ImportedCredentials } from '../../import/user-import';
import { Injectable } from "@angular/core";
import { UserService } from "../user.service";
import { Observable } from "rxjs";
import { RestResponse } from "../../models/rest.response";
import { UserDetails, UserModel } from "../../models/user.model";
import { HttpClient } from "@angular/common/http";
import { environment } from "../../../../environments/environment";

@Injectable({
    providedIn: 'root'
})

export class UserServiceImpl implements UserService{
    private apiUrlPg=`${environment.APIURL}/lister-users`;
    private apiUrlModif=`${environment.APIURL}/user-modif`;
    constructor(private http:HttpClient){}

    resetPassword(user: number): Observable<{data: {username: string; email: string; initialPassword: string}}> {
        return this.http.post<{data: {username: string; email: string; initialPassword: string}}>(`${environment.APIURL}/reset-user-password`, {user});
    }

    getImportTemplate(): Observable<Blob> {
        return this.http.get(`${environment.APIURL}/users-import-template`, {responseType: 'blob'});
    }
    importUsers(users: ImportedUser[]): Observable<{message: string; data: ImportedCredentials[]}> {
        return this.http.post<{message: string; data: ImportedCredentials[]}>(`${environment.APIURL}/import-users`, {users});
    }

    findAllArchived(page: number, keyword: string, ecole: number, role = ''): Observable<RestResponse<UserModel[]>> {
        return this.http.get<RestResponse<UserModel[]>>(`${this.apiUrlPg}?page=${page}&keyword=${keyword}&ecole=${ecole}&role=${role}&arch=${true}`);
    }

    /** Création d'un compte ; profil : COACH, ECOLE_ADMIN, VISITEUR, ADMIN ou code d'un rôle personnalisé. */
    addUser(data: {nom: string; prenom: string; email: string; telephone: string; profil: string; ecole: number[]}): Observable<{message: string; data: {username: string; initialPassword: string}}> {
        return this.http.post<{message: string; data: {username: string; initialPassword: string}}>(`${environment.APIURL}/add-user`, data);
    }

    modifUser(user: number, motif:number = 0): Observable<any> {
        return this.http.patch<any>(`${this.apiUrlModif}?user=${user}&motif=${motif}`, null);
    }

    /** Fiche complète pour le formulaire de modification (administrateurs). */
    findDetails(user: number): Observable<RestResponse<UserDetails>> {
        return this.http.get<RestResponse<UserDetails>>(`${environment.APIURL}/user-details?user=${user}`);
    }

    /** Identité et organisations ; les organisations envoyées remplacent les anciennes. */
    updateUser(data: {id: number; nom: string; prenom: string; email: string; telephone: string; ecoles: number[]; profil?: string}): Observable<any> {
        return this.http.patch<any>(`${environment.APIURL}/user-update`, data);
    }

    findAllPg(page: number=0, keyword: string='', ecole: number=0, role:string = ''): Observable<RestResponse<UserModel[]>> {
        return this.http.get<RestResponse<UserModel[]>>(`${this.apiUrlPg}?page=${page}&keyword=${keyword}&ecole=${ecole}&role=${role}`);
    }

}
