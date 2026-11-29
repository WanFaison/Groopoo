import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { Observable } from "rxjs";
import { environment } from "../../../../environments/environment";
import { PermissionCatalogue, RolePermissions, UserPermissions } from "../../models/permission.model";
import { RequestResponse, RestResponse } from "../../models/rest.response";

@Injectable({
    providedIn: 'root'
})
export class PermissionServiceImpl {
    private apiUrl = `${environment.APIURL}/user-permissions`;
    constructor(private http: HttpClient) {}

    catalogue(): Observable<RestResponse<PermissionCatalogue>> {
        return this.http.get<RestResponse<PermissionCatalogue>>(`${environment.APIURL}/permissions-catalogue`);
    }

    roles(): Observable<RestResponse<RolePermissions[]>> {
        return this.http.get<RestResponse<RolePermissions[]>>(`${environment.APIURL}/role-permissions`);
    }

    /** permissions = null rétablit les droits d'origine du rôle. */
    saveRole(role: string, permissions: string[] | null): Observable<RequestResponse & {data: RolePermissions}> {
        return this.http.put<RequestResponse & {data: RolePermissions}>(`${environment.APIURL}/role-permissions`, {role, permissions});
    }

    findForUser(user: number): Observable<RestResponse<UserPermissions>> {
        return this.http.get<RestResponse<UserPermissions>>(`${this.apiUrl}?user=${user}`);
    }

    /** permissions = null rétablit les droits par défaut du rôle. */
    save(user: number, permissions: string[] | null): Observable<RequestResponse & {data: UserPermissions}> {
        return this.http.put<RequestResponse & {data: UserPermissions}>(this.apiUrl, {user, permissions});
    }

    /** Rôles personnalisés (§7.6). modele : ROLE_ECOLE_ADMIN, ROLE_COACH, ROLE_VISITEUR ou null (aucun droit). */
    creerRole(libelle: string, description: string, modele: string | null): Observable<RequestResponse & {data: RolePermissions}> {
        return this.http.post<RequestResponse & {data: RolePermissions}>(`${environment.APIURL}/roles-perso`, {libelle, description, modele});
    }

    modifierRole(code: string, libelle: string, description: string | null | undefined): Observable<RequestResponse & {data: RolePermissions}> {
        return this.http.patch<RequestResponse & {data: RolePermissions}>(`${environment.APIURL}/roles-perso`, {code, libelle, description});
    }

    dupliquerRole(code: string): Observable<RequestResponse & {data: RolePermissions}> {
        return this.http.post<RequestResponse & {data: RolePermissions}>(`${environment.APIURL}/roles-perso-dupliquer`, {code});
    }

    supprimerRole(code: string): Observable<RequestResponse> {
        return this.http.delete<RequestResponse>(`${environment.APIURL}/roles-perso`, {params: {code}});
    }
}
