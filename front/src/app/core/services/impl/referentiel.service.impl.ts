import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { Observable } from "rxjs";
import { environment } from "../../../../environments/environment";
import { ReferentielImportResult, ReferentielKind, ReferentielRow } from "../../import/referentiel-import";

@Injectable({
    providedIn: 'root'
})
export class ReferentielServiceImpl {
    constructor(private http: HttpClient) {}

    import(type: ReferentielKind, rows: ReferentielRow[]): Observable<{message: string; data: ReferentielImportResult}> {
        return this.http.post<{message: string; data: ReferentielImportResult}>(`${environment.APIURL}/import-referentiel`, {type, rows});
    }
}
