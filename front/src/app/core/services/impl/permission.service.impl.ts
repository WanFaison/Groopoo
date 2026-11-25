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
}
