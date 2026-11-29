import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** /inscription : en attendant l'écran d'inscription et de paiement (§6.2). */
@Component({
  selector: 'app-inscription',
  imports: [RouterLink],
  template: `
    <main class="insc">
      <a routerLink="/" class="logo" aria-label="Groopoo — page d’accueil"><img src="assets/images/Groopoo.png" alt="Groopoo" /></a>
      <section class="carte">
        <span class="rond" aria-hidden="true"><i class="bi bi-hourglass-split"></i></span>
        <h1>Inscription bientôt disponible</h1>
        <p>La création de compte et le paiement du Pass Projet (Wave, Orange Money ou carte) arrivent très prochainement.</p>
        <p class="muted">Pour un établissement, demandez un devis depuis la page Tarifs : nous revenons vers vous sous 48 h.</p>
        <div class="actions">
          <a routerLink="/" fragment="tarifs" class="btn btn-secondary">Voir les tarifs</a>
          <a routerLink="/authentification/login" class="btn btn-primary">Se connecter</a>
        </div>
      </section>
    </main>`,
  styles: [`
    :host { display: block; min-height: 100vh; background: var(--color-bg); }
    .insc { max-width: 560px; margin: 0 auto; padding: 32px 16px; }
    .logo img { height: 36px; }
    .carte { margin-top: 32px; padding: 28px 24px; border: 1px solid var(--color-border); border-radius: 16px; background: var(--color-surface); text-align: center; }
    .rond { display: inline-grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: var(--color-accent-light); color: var(--color-accent); font-size: 1.25rem; }
    h1 { margin: 14px 0 8px; font-size: 1.5rem; font-weight: 800; }
    p { line-height: 1.6; }
    .muted { color: var(--color-text-secondary); font-size: .9rem; }
    .actions { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
    .actions .btn { min-height: 44px; display: inline-flex; align-items: center; }
  `],
})
export class InscriptionComponent {}
