import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { Observable } from "rxjs";
import { environment } from "../../../../environments/environment";
import { RestResponse } from "../../models/rest.response";

export type AuditLogRow = {
    id: number, date: string, utilisateur: string | null, action: string, methode: string,
    chemin: string, statut: number, duree: number, ip: string | null, message: string | null
};

export type MonitoringStats = {
    compteurs: { total: number, erreurs: number, erreurs_serveur: number, connexions: number,
                 connexions_echouees: number, utilisateurs: number, duree_moyenne: number },
    top: { action: string, nombre: number }[],
    conservationJours: number,
    fuseauServeur?: string
};

export type MonitoringFilters = { user?: string, action?: string, errors?: boolean, from?: string, to?: string };

@Injectable({ providedIn: 'root' })
export class MonitoringServiceImpl {
    constructor(private http: HttpClient) {}

    logs(page: number, limit: number, filters: MonitoringFilters): Observable<RestResponse<AuditLogRow[]>> {
        const params: Record<string, string | number | boolean> = { page, limit };
        if (filters.user?.trim()) params['user'] = filters.user.trim();
        if (filters.action?.trim()) params['action'] = filters.action.trim();
        if (filters.errors) params['errors'] = 1;
        if (filters.from) params['from'] = filters.from;
        if (filters.to) params['to'] = filters.to;
        return this.http.get<RestResponse<AuditLogRow[]>>(`${environment.APIURL}/monitoring/logs`, { params });
    }

    stats(): Observable<RestResponse<MonitoringStats>> {
        return this.http.get<RestResponse<MonitoringStats>>(`${environment.APIURL}/monitoring/stats`);
    }
}
