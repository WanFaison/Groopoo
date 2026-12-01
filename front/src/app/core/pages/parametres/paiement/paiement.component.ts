import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AbonnementService, PaiementInfos } from '../../../services/abonnement.service';
import { NotifyService } from '../../../services/notify.service';

type Champs = Pick<PaiementInfos, 'wave_lien' | 'wave_numero' | 'orange_code' | 'orange_numero' | 'paiement_consignes'>;

/** Paramètres › Paiement : liens et numéros marchands affichés aux clients à l'étape « Paiement » de l'inscription. */
@Component({
  selector: 'app-param-paiement',
  imports: [FormsModule],
  template: `
    <section class="card bloc">
      <h2>Moyens de paiement du Pass Projet</h2>
      <p class="muted">Affichés au client à l’étape « Paiement » de l’inscription. Un moyen sans lien ni numéro est annoncé « bientôt disponible ».
        Le client paie, puis déclare son paiement : vous le validez dans <strong>Monitoring › Paiements à valider</strong>.</p>
      <div class="grille">
        <fieldset>
          <legend>Wave</legend>
          <label class="form-label" for="pp-wl">Lien de paiement Wave Business</label>
          <input id="pp-wl" class="form-control" [(ngModel)]="c.wave_lien" placeholder="https://pay.wave.com/…" />
          <label class="form-label" for="pp-wn">Numéro marchand Wave</label>
          <input id="pp-wn" class="form-control" [(ngModel)]="c.wave_numero" placeholder="Ex. 77 000 00 00" />
        </fieldset>
        <fieldset>
          <legend>Orange Money</legend>
          <label class="form-label" for="pp-oc">Code marchand</label>
          <input id="pp-oc" class="form-control" [(ngModel)]="c.orange_code" placeholder="Ex. 123456" />
          <label class="form-label" for="pp-on">Numéro marchand Orange Money</label>
          <input id="pp-on" class="form-control" [(ngModel)]="c.orange_numero" placeholder="Ex. 77 000 00 00" />
        </fieldset>
      </div>
      <label class="form-label" for="pp-cs">Consignes affichées au client (facultatif)</label>
      <textarea id="pp-cs" class="form-control" rows="2" [(ngModel)]="c.paiement_consignes" maxlength="500"
                placeholder="Ex. Indiquez la référence GRP-… dans le motif du paiement."></textarea>
      @if (erreur) { <p class="field-error" role="alert">{{ erreur }}</p> }
      <div class="bas"><button type="button" class="btn btn-primary" (click)="enregistrer()" [disabled]="envoi">{{ envoi ? 'Enregistrement…' : 'Enregistrer' }}</button></div>
    </section>`,
  styles: [`
    .bloc { padding: 20px; border-radius: 16px; display: flex; flex-direction: column; gap: 10px; }
    h2 { margin: 0; font-size: 1.125rem; font-weight: 700; }
    .muted { color: var(--color-text-secondary); margin: 0 0 6px; font-size: .875rem; }
    .grille { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    fieldset { border: 1px solid var(--color-border); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
    legend { float: none; width: auto; padding: 0 6px; margin: 0; font-size: .75rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: var(--color-text-secondary); }
    .bas { display: flex; justify-content: flex-end; }
    @media (max-width: 767px) { .grille { grid-template-columns: 1fr; } }
  `],
})
export class ParamPaiementComponent implements OnInit {
  private api = inject(AbonnementService);
  private notify = inject(NotifyService);
  c: Champs = { wave_lien: '', wave_numero: '', orange_code: '', orange_numero: '', paiement_consignes: '' };
  envoi = false;
  erreur = '';

  ngOnInit(): void {
    this.api.paiementInfos().subscribe({
      next: r => this.c = { wave_lien: r.results.wave_lien ?? '', wave_numero: r.results.wave_numero ?? '', orange_code: r.results.orange_code ?? '',
        orange_numero: r.results.orange_numero ?? '', paiement_consignes: r.results.paiement_consignes ?? '' },
      error: () => {},
    });
  }

  enregistrer(): void {
    if (this.envoi) return;
    this.envoi = true; this.erreur = '';
    this.api.enregistrerReglages(this.c).subscribe({
      next: r => { this.envoi = false; this.notify.success(r.message || 'Réglages enregistrés.'); },
      error: e => { this.envoi = false; this.erreur = NotifyService.message(e, 'Enregistrement impossible.'); },
    });
  }
}
