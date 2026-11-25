import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { NotifyService } from './notify.service';
import { AuthServiceImpl } from './impl/auth.service.impl';

/**
 * Tous les onglets d'un navigateur partagent la même session (localStorage).
 * Si un autre onglet se connecte avec un autre compte ou se déconnecte, cet onglet
 * agirait avec ce nouveau compte tout en affichant l'ancien : on prévient puis on recharge.
 */
@Injectable({ providedIn: 'root' })
export class SessionSyncService {
  private notify = inject(NotifyService);
  private router = inject(Router);
  private zone = inject(NgZone);
  private auth = inject(AuthServiceImpl);
  private current: string | null = null;
  private started = false;

  start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    this.current = SessionSyncService.username(localStorage.getItem('logUser'));
    window.addEventListener('storage', event => this.zone.run(() => this.onStorage(event)));
    this.refreshPermissions();
  }

  /**
   * Droits relus au démarrage : un changement fait par l'administrateur (rôle ou exception)
   * s'applique sans se reconnecter. Si les droits ont changé, on prévient puis on recharge les menus.
   */
  refreshPermissions(): void {
    if (!this.auth.isLoggedIn()) return;
    this.auth.fetchMyPermissions().subscribe({
      next: ({ results }) => {
        const user = this.auth.getUser();
        if (user.username !== results.username) return;
        const before = [...(user.permissions ?? [])].sort().join(',');
        const after = [...results.permissions].sort().join(',');
        if (before === after) return;
        this.auth.setUser({ ...user, permissions: results.permissions });
        void this.notify.info('Vos droits ont été mis à jour', 'Un administrateur a modifié vos fonctionnalités : la page va être rechargée.')
          .then(() => this.reload());
      },
      error: () => { /* hors ligne ou session expirée : le garde de route s'en charge */ }
    });
  }

  /** Appelé aussi par les tests. */
  onStorage(event: Pick<StorageEvent, 'key' | 'newValue'>): void {
    // key null : localStorage.clear() (déconnexion dans un autre onglet).
    if (event.key !== null && event.key !== 'logUser' && event.key !== 'jwtToken') return;
    const next = event.key === 'logUser' ? SessionSyncService.username(event.newValue)
      : SessionSyncService.username(localStorage.getItem('logUser'));
    if (next === this.current) return;
    const previous = this.current;
    this.current = next;
    if (!next) {
      void this.notify.info('Session fermée', 'Vous avez été déconnecté dans un autre onglet.')
        .then(() => this.router.navigateByUrl('/authentification/login'));
      return;
    }
    if (!previous) return; // première connexion : rien d'affiché à corriger
    void this.notify.warning('Compte changé dans un autre onglet',
      `Vous êtes maintenant connecté en tant que « ${next} » (au lieu de « ${previous} »). Toutes les actions de cet onglet seraient faites avec ce compte : la page va être rechargée.`)
      .then(() => this.reload());
  }

  reload(): void {
    window.location.reload();
  }

  private static username(raw: string | null): string | null {
    if (!raw) return null;
    try { return (JSON.parse(raw) as { username?: string }).username ?? null; } catch { return null; }
  }
}
