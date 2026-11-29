import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiService } from '../../services/api.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { NotifyService } from '../../services/notify.service';
import { LogUser } from '../../models/user.model';
import { libelleRole } from '../../models/roles';

export const MIN_MOT_DE_PASSE = 10;

/** Force d'un mot de passe sur 4 segments (0 : trop court). */
export function forceMotDePasse(mdp: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!mdp) return { score: 0, label: '' };
  if (mdp.length < MIN_MOT_DE_PASSE) return { score: 0, label: `Trop court (${mdp.length}/${MIN_MOT_DE_PASSE})` };
  let s = 1;
  if (/[a-z]/.test(mdp) && /[A-Z]/.test(mdp)) s++;
  if (/\d/.test(mdp) && /[^A-Za-z0-9]/.test(mdp)) s++;
  if (mdp.length >= 14) s++;
  if (/^(.)\1+$/.test(mdp) || /^(?:0123456789|azertyuiop|qwertyuiop|motdepasse|password)/i.test(mdp)) s = 1;
  const score = Math.min(4, s) as 1 | 2 | 3 | 4;
  return { score, label: ['', 'Faible', 'Moyen', 'Bon', 'Excellent'][score] };
}

/** Mon profil (§4.18) : identifiant et mot de passe du compte connecté. */
@Component({
  selector: 'app-profil',
  imports: [FormsModule],
  templateUrl: './profil.component.html',
  styleUrl: './profil.component.css',
})
export class ProfilComponent implements OnInit {
  private auth = inject(AuthServiceImpl);
  private api = inject(ApiService);
  private notify = inject(NotifyService);
  private router = inject(Router);

  readonly min = MIN_MOT_DE_PASSE;
  user?: LogUser;
  username = '';
  actuel = '';
  nouveau = '';
  confirmation = '';
  voir = false;
  enCours = false;
  erreur = '';
  /** Champ en erreur, pour le message et le focus. */
  champ: '' | 'username' | 'actuel' | 'nouveau' | 'confirmation' = '';

  readonly annee = new Date().getFullYear();
  get force() { return forceMotDePasse(this.nouveau); }
  get roleLibelle(): string { return libelleRole(this.user?.role); }
  get ecoles(): string {
    const e = this.user?.ecoleT;
    return Array.isArray(e) ? e.join(', ') : (e || '');
  }
  get identifiantModifie(): boolean { return this.username.trim() !== (this.user?.username ?? ''); }
  /** Garde « Quitter sans enregistrer ? ». */
  modifsEnAttente(): string | null { return this.modifie && !this.enCours ? 'Les modifications de votre profil ne sont pas enregistrées' : null; }
  get modifie(): boolean { return this.identifiantModifie || !!this.nouveau; }
  /** Raison pour laquelle « Enregistrer » est désactivé (affichée en infobulle). */
  get raison(): string {
    if (!this.username.trim()) return 'Saisissez un nom d’utilisateur.';
    if (!this.modifie) return 'Modifiez votre nom d’utilisateur ou saisissez un nouveau mot de passe.';
    if (this.nouveau && this.nouveau.length < this.min) return `Le nouveau mot de passe doit contenir au moins ${this.min} caractères.`;
    if (this.nouveau && this.nouveau !== this.confirmation) return 'La confirmation ne correspond pas au nouveau mot de passe.';
    if (!this.actuel) return 'Saisissez votre mot de passe actuel.';
    return '';
  }

  ngOnInit(): void {
    this.user = this.auth.getUser();
    this.username = this.user?.username ?? '';
  }

  enregistrer(): void {
    if (this.enCours || !this.user) return;
    const raison = this.raison;
    if (raison) {
      this.erreur = raison;
      this.champ = !this.username.trim() ? 'username' : this.nouveau && this.nouveau.length < this.min ? 'nouveau'
        : this.nouveau !== this.confirmation ? 'confirmation' : !this.actuel ? 'actuel' : '';
      return;
    }
    this.enCours = true; this.erreur = ''; this.champ = '';
    this.api.sendModifUserToBack(this.user.id, { id: this.user.id, username: this.username.trim(), pswd1: this.actuel, pswd2: this.nouveau })
      .pipe(finalize(() => this.enCours = false))
      .subscribe({
        next: (r: { data: number; message: string }) => {
          if (r.data !== 0) { this.echec(r.data, r.message); return; }
          this.notify.success('Compte modifié. Reconnectez-vous avec vos nouveaux identifiants.');
          this.auth.logout();
          void this.router.navigate(['/authentification/login']);
        },
        error: e => this.echec(e?.error?.data, NotifyService.message(e, 'Impossible de modifier le compte.')),
      });
  }

  private echec(code: unknown, message: string): void {
    if (code === 2) { this.champ = 'actuel'; this.erreur = 'Mot de passe actuel incorrect.'; this.actuel = ''; return; }
    if (code === 1) { this.champ = 'username'; this.erreur = 'Ce nom d’utilisateur est déjà pris.'; return; }
    this.erreur = message;
  }

  annuler(): void {
    this.username = this.user?.username ?? ''; this.actuel = ''; this.nouveau = ''; this.confirmation = '';
    this.erreur = ''; this.champ = '';
  }
}
