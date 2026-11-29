import { Injectable } from '@angular/core';
import Swal, { SweetAlertIcon } from 'sweetalert2';

/**
 * Messages à l'utilisateur (remplace alert(), confirm() et les console.log/error).
 * - success : petit message en haut à droite, qui disparaît seul.
 * - info / warning : fenêtre à valider.
 * - error : fenêtre avec le message renvoyé par le serveur quand il existe.
 * - confirm : fenêtre Oui/Non, renvoie true si l'utilisateur confirme.
 */
@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly accent = '#103d3f'; // vert foncé (spécifications de la refonte §2.1)
  private readonly danger = '#dc2626';

  // Messages en bas à droite (PC) ou au-dessus de la barre du bas (mobile) : spécifications §2.4.
  private readonly toast = Swal.mixin({
    toast: true,
    position: 'bottom-end',
    showConfirmButton: false,
    timer: 3500,
    timerProgressBar: true,
  });

  success(message: string): void {
    void this.toast.fire({ icon: 'success', title: message });
  }

  /**
   * Succès d'une action réversible : le message propose « Annuler » pendant 8 s.
   * Renvoie true si l'utilisateur a cliqué sur « Annuler ».
   */
  async successUndo(message: string): Promise<boolean> {
    const result = await this.toast.fire({
      icon: 'success', title: message, timer: 8000,
      showConfirmButton: true, confirmButtonText: 'Annuler', confirmButtonColor: this.accent,
    });
    return result.isConfirmed;
  }

  /** Information discrète en haut à droite (ex. « traitement en cours »), sans bloquer l'écran. */
  notice(message: string): void {
    void this.toast.fire({ icon: 'info', title: message, timer: 6000 });
  }

  info(title: string, text?: string): Promise<void> {
    return this.dialog('info', title, text);
  }

  warning(title: string, text?: string): Promise<void> {
    return this.dialog('warning', title, text);
  }

  /** Accepte une erreur HTTP, une Error ou un texte ; fallback si rien d'exploitable. */
  error(error: unknown, fallback = 'Une erreur est survenue. Réessayez.'): Promise<void> {
    return this.dialog('error', 'Erreur', NotifyService.message(error, fallback));
  }

  /**
   * Échec d'un enregistrement (planche « Dialogues ») : connexion perdue → message en bas avec « Réessayer » ;
   * autre erreur → fenêtre habituelle. Renvoie true si l'utilisateur demande à réessayer.
   */
  async echecEnregistrement(error: unknown, fallback: string): Promise<boolean> {
    if ((error as { status?: number } | null)?.status === 0) {
      const r = await this.toast.fire({
        icon: 'error', title: 'Enregistrement impossible : connexion perdue. Vos saisies sont conservées.', timer: 12000,
        showConfirmButton: true, confirmButtonText: 'Réessayer', confirmButtonColor: this.accent,
      });
      return r.isConfirmed;
    }
    await this.error(error, fallback);
    return false;
  }

  async confirm(title: string, text?: string, confirmText = 'Confirmer', danger = false): Promise<boolean> {
    const result = await Swal.fire({
      icon: danger ? 'warning' : 'question',
      title, text,
      showCancelButton: true,
      confirmButtonText: confirmText,
      cancelButtonText: 'Annuler',
      confirmButtonColor: danger ? this.danger : this.accent,
      reverseButtons: true,
      focusCancel: danger,
    });
    return result.isConfirmed;
  }

  private async dialog(icon: SweetAlertIcon, title: string, text?: string): Promise<void> {
    await Swal.fire({ icon, title, text, confirmButtonText: 'Compris', confirmButtonColor: this.accent });
  }

  /** Message lisible : erreur renvoyée par l'API, serveur injoignable, ou texte par défaut. */
  static message(error: unknown, fallback: string): string {
    if (typeof error === 'string' && error.trim()) return error;
    const e = error as { status?: number; error?: { error?: unknown; message?: unknown } | null; message?: unknown } | null;
    const api = e?.error?.error ?? e?.error?.message;
    if (typeof api === 'string' && api.trim()) return api;
    if (e?.status === 0) return 'Le serveur est injoignable. Vérifiez votre connexion puis réessayez.';
    if (e?.status === 403) return 'Vous n’avez pas la permission d’effectuer cette action.';
    if (error instanceof Error && error.message && !/^Http failure/i.test(error.message)) return error.message;
    return fallback;
  }
}
