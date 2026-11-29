import { Injectable, signal } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

/** Page qui peut avoir des modifications non enregistrées (spécifications §7.7, planche « Dialogues »). */
export interface ModifsEnAttente {
  /** Phrase décrivant ce qui serait perdu (« 3 notes modifiées »), ou null s'il n'y a rien. */
  modifsEnAttente(): string | null;
  /** Facultatif : enregistre puis rend true si tout est enregistré (bouton « Enregistrer et continuer »). */
  enregistrerModifs?(): Promise<boolean>;
}

type Demande = { texte: string; peutEnregistrer: boolean; resoudre: (choix: 'quitter' | 'rester' | 'enregistrer') => void };

/** Fenêtre commune « Quitter sans enregistrer ? », affichée par le cadre de l'application. */
@Injectable({ providedIn: 'root' })
export class QuitterService {
  readonly demande = signal<Demande | null>(null);

  demander(texte: string, peutEnregistrer: boolean): Promise<'quitter' | 'rester' | 'enregistrer'> {
    return new Promise(resoudre => this.demande.set({ texte, peutEnregistrer, resoudre }));
  }

  repondre(choix: 'quitter' | 'rester' | 'enregistrer'): void {
    const d = this.demande();
    this.demande.set(null);
    d?.resoudre(choix);
  }
}

/** Garde de route : confirme avant de quitter une page qui a des modifications non enregistrées. */
export function confirmerSortie(service: () => QuitterService): CanDeactivateFn<ModifsEnAttente> {
  return async composant => {
    const texte = composant?.modifsEnAttente?.();
    if (!texte) return true;
    const choix = await service().demander(texte, !!composant.enregistrerModifs);
    if (choix === 'quitter') return true;
    if (choix === 'enregistrer' && composant.enregistrerModifs) return composant.enregistrerModifs();
    return false;
  };
}
