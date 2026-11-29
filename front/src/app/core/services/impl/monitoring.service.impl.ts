import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { Observable } from "rxjs";
import { environment } from "../../../../environments/environment";
import { RestResponse } from "../../models/rest.response";

export type AuditLogRow = {
    id: number, date: string, utilisateur: string | null, action: string, methode: string,
    chemin: string, statut: number, duree: number, ip: string | null, message: string | null,
    /** Projet touché par l'action (null : action hors projet, ou antérieure au suivi des projets). */
    projetId?: number | null, projet?: string | null
};

export type MonitoringStats = {
    compteurs: { total: number, erreurs: number, erreurs_serveur: number, connexions: number,
                 connexions_echouees: number, utilisateurs: number, duree_moyenne: number, projets?: number },
    top: { action: string, nombre: number }[],
    conservationJours: number,
    fuseauServeur?: string
};

export type Periode = '24h' | '7j' | '30j';

export type MonitoringFilters = {
    periode?: Periode,
    /** Code de route exact (filtre « Action »). */
    route?: string,
    statut?: '' | 'ok' | 'erreur',
    /** Utilisateur ou projet. */
    q?: string,
};

export type ActionConnue = { route: string, label: string };

@Injectable({ providedIn: 'root' })
export class MonitoringServiceImpl {
    constructor(private http: HttpClient) {}

    private params(filters: MonitoringFilters): Record<string, string> {
        const p: Record<string, string> = {};
        if (filters.periode) p['periode'] = filters.periode;
        if (filters.route) p['route'] = filters.route;
        if (filters.statut) p['statut'] = filters.statut;
        if (filters.q?.trim()) p['q'] = filters.q.trim();
        return p;
    }

    logs(page: number, limit: number, filters: MonitoringFilters): Observable<RestResponse<AuditLogRow[]>> {
        return this.http.get<RestResponse<AuditLogRow[]>>(`${environment.APIURL}/monitoring/logs`, { params: { page, limit, ...this.params(filters) } });
    }

    stats(periode: Periode = '24h'): Observable<RestResponse<MonitoringStats>> {
        return this.http.get<RestResponse<MonitoringStats>>(`${environment.APIURL}/monitoring/stats`, { params: { periode } });
    }

    actions(): Observable<RestResponse<ActionConnue[]>> {
        return this.http.get<RestResponse<ActionConnue[]>>(`${environment.APIURL}/monitoring/actions`);
    }

    /** « Exporter le journal » : CSV des entrées filtrées. */
    export(filters: MonitoringFilters): Observable<Blob> {
        return this.http.get(`${environment.APIURL}/monitoring/export`, { params: this.params(filters), responseType: 'blob' });
    }
}
