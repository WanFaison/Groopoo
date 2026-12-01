import { Component, computed, input, output, signal } from '@angular/core';

/** verrou : raison pour laquelle l'élément n'est pas modifiable (ex. thématique commune). */
export type ElementParametre = { id: number; libelle: string; verrou?: string };

/**
 * Une colonne de Paramètres (§4.15) : titre, sous-titre, bouton « Ajouter » avec infobulle,
 * filtre et lignes avec Modifier / Supprimer. En cascade, cliquer une ligne la sélectionne.
 */
@Component({
  selector: 'app-param-colonne',
  templateUrl: './colonne.component.html',
  styleUrl: './colonne.component.css',
})
export class ColonneComponent {
  readonly titre = input.required<string>();
  readonly sousTitre = input('');
  readonly items = input<ElementParametre[]>([]);
  readonly choisi = input(0);
  /** Les lignes se sélectionnent (Organisations, Étages). */
  readonly selectionnable = input(false);
  readonly ajoutTitre = input('Ajouter');
  readonly ajoutActif = input(true);
  /** Colonne en consultation seule (ex. organisations et années pour un Responsable d'école). */
  readonly lectureSeule = input(false);
  readonly chargement = input(false);
  /** Message quand la colonne attend une sélection à gauche. */
  readonly attente = input('');
  readonly vide = input('Aucun élément.');
  readonly icone = input('bi-dot');

  readonly choisir = output<ElementParametre>();
  readonly ajouter = output<void>();
  readonly modifier = output<ElementParametre>();
  readonly supprimer = output<ElementParametre>();

  readonly filtre = signal('');
  readonly visibles = computed(() => {
    const f = normaliser(this.filtre());
    return f ? this.items().filter(i => normaliser(i.libelle).includes(f)) : this.items();
  });
}

function normaliser(s: string): string {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
