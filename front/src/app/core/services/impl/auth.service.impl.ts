import { Inject, Injectable, PLATFORM_ID } from "@angular/core";
import { AuthService } from "../auth.service";
import { environment } from "../../../../environments/environment";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { Observable } from "rxjs";
import { AuthResponse, RestResponse } from "../../models/rest.response";
import { LogUser } from "../../models/user.model";
import { isPlatformBrowser } from "@angular/common";

/** Anciens droits regroupés → droits par action (même table que App\\Enums\\Permission::ANCIENS). */
export const ANCIENS_DROITS: Record<string, string[]> = {
    LISTES_GENERER: ['LISTES_REGENERER'],
    LISTES_GERER: ['LISTES_RENOMMER', 'LISTES_VERROUILLER', 'LISTES_ARCHIVER', 'LISTES_SUPPRIMER', 'LISTES_DEPLACER'],
    GROUPES_MODIFIER: ['MEMBRES_AJOUTER', 'MEMBRES_RETIRER'],
    COACHS_JURYS: ['COACHS_AFFECTER', 'COACHS_CHANGER', 'JURYS'],
    JOURNEES: ['JOURNEES_AJOUTER', 'JOURNEES_DATE', 'JOURNEES_SUPPRIMER'],
    ABSENCES: ['POINTAGE', 'ROTATION'],
};

@Injectable({
    providedIn: 'root'
  })

export class AuthServiceImpl implements AuthService{
    private apiUrl=`${environment.APIURL}/login`;
    private token:string = '';
    private logUser:LogUser = {id:999, username:'unknown', role:'ROLE_VISITEUR', ecole:2, ecoleT:''};
    constructor(private http:HttpClient, @Inject(PLATFORM_ID) private platformId: Object) { 
    }

    login(username: string, password: string): Observable<AuthResponse> {
        const headers = new HttpHeaders(environment.JSONHeaders);
        const body = { username, password };
    
        return this.http.post<any>(this.apiUrl, body, { headers });
    }

    getToken() {
        return isPlatformBrowser(this.platformId) ? localStorage.getItem('jwtToken') : null;
        //return this.token;
        //return sessionStorage.getItem('jwtToken')
    }
    setToken(tk:any){
        this.token = tk;
        if (isPlatformBrowser(this.platformId)) {
            localStorage.setItem('jwtToken', tk);
        }
    }

    getUser(): LogUser{
        const user = isPlatformBrowser(this.platformId) ? localStorage.getItem('logUser') : null;
        if (user) {
            try {
                return JSON.parse(user) as LogUser;
            } catch {
                this.logout();
            }
        }
        return this.logUser;
    }
    setUser(loggedUser: any){
        this.logUser = loggedUser;
        if (isPlatformBrowser(this.platformId)) {
            localStorage.setItem('logUser', JSON.stringify(loggedUser));
        }
    }

    /** Vrai si le compte connecté dispose de la fonctionnalité (code de App\Enums\Permission). */
    can(permission: string, user: LogUser | undefined = this.getUser()): boolean {
        if (user?.role === 'ROLE_ADMIN') return true;
        const codes = user?.permissions ?? [];
        if (codes.includes(permission)) return true;
        // Session ouverte avant le découpage des droits par action : anciens codes regroupés.
        return Object.entries(ANCIENS_DROITS).some(([ancien, nouveaux]) => codes.includes(ancien) && nouveaux.includes(permission));
    }

    /** Session ouverte avant l'ajout des permissions : l'utilisateur doit se reconnecter une fois. */
    private hasLegacyUser(): boolean {
        const stored = localStorage.getItem('logUser');
        if (!stored) return false;
        try { return !Array.isArray(JSON.parse(stored).permissions); } catch { return true; }
    }

    /** Droits actuels du compte connecté (après un changement fait par l'administrateur). */
    fetchMyPermissions(): Observable<RestResponse<{username: string; role: string | null; permissions: string[]}>> {
        return this.http.get<RestResponse<{username: string; role: string | null; permissions: string[]}>>(`${environment.APIURL}/mes-permissions`);
    }

    logout(): void {
        this.token = '';
        if (typeof window !== 'undefined' && localStorage){
            localStorage.clear()
        }
        //this.logUser = undefined
    }
    
    /**
     * « Rester connecté » décoché : la session se termine à la fermeture du navigateur
     * (repère en sessionStorage, effacé par le navigateur à la fermeture).
     */
    memoriserSession(resterConnecte: boolean): void {
        if (!isPlatformBrowser(this.platformId)) return;
        try {
            if (resterConnecte) {
                localStorage.removeItem('sessionCourte');
            } else {
                localStorage.setItem('sessionCourte', '1');
                sessionStorage.setItem('sessionOuverte', '1');
            }
        } catch { /* stockage indisponible : session gardée */ }
    }

    private sessionExpiree(): boolean {
        try {
            return !!localStorage.getItem('sessionCourte') && !sessionStorage.getItem('sessionOuverte');
        } catch { return false; }
    }

    isLoggedIn(): boolean {
        if (isPlatformBrowser(this.platformId)){
            if (this.sessionExpiree()) { this.logout(); return false; }
            const token = this.getToken();
            if (!token) return false;
            try {
                const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
                if (typeof payload.exp === 'number' && payload.exp * 1000 > Date.now() && !this.hasLegacyUser()) return true;
            } catch {}
            this.logout();
        }
        return false;
        //return this.isAuth;
    }
}
