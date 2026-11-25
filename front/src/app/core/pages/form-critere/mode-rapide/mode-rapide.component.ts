import { Component, OnInit, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ListeServiceImpl } from '../../../services/impl/list.service.impl';
import { Brouillon, CreationProjetService } from '../../../services/creation-projet.service';

export type Choix = 'melanger' | 'regrouper' | 'ignorer';
export type ChoixSexe = 'equilibrer' | 'ignorer';
export type Dimension = 'filiere' | 'classe' | 'niveau';

export const DIMENSIONS: { cle: Dimension; titre: string; pluriel: string }[] = [
  { cle: 'filiere', titre: 'Filière (spécialité)', pluriel: 'filières' },
  { cle: 'classe', titre: 'Classe (département)', pluriel: 'classes' },
  { cle: 'niveau', titre: 'Niveau', pluriel: 'niveaux' },
];

/** F / M à partir de la valeur du fichier (mêmes équivalences que le serveur). */
export function sexeDe(valeur: unknown): 'F' | 'M' | null {
  const v = String(valeur ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (['f', 'feminin', 'feminine', 'female', 'femme'].includes(v)) return 'F';
  if (['m', 'masculin', 'masculine', 'male', 'homme'].includes(v)) return 'M';
  return null;
}

/** Nombre de filles attendu par groupe (bornes ⌊part⌋ et ⌈part⌉), pour l'affichage. */
export function partFilles(sexes: unknown[], taille: number): { min: number; max: number } | null {
  if (!sexes.length || taille < 1) return null;
  const part = taille * sexes.filter(x => sexeDe(x) === 'F').length / sexes.length;
  return { min: Math.floor(part), max: Math.ceil(part) };
}

/**
 * Mode « Mélanger ou regrouper (rapide) » — spécifications §7.2.
 * Traduit les choix dans ce que le serveur sait déjà faire (aucune évolution du back) :
 *  - Mélanger            → critère « Diversifier » (choix -1) de la section ;
 *  - Regrouper (classe)  → mode « Par classe » (state 1), sans autre critère ;
 *  - Regrouper (filière, niveau) → pas encore possible côté serveur : option désactivée avec la raison ;
 *  - Sexe « Équilibrer » → critère sexeEquilibre : le serveur place les filles au plus près de la proportion
 *    du fichier dans chaque groupe, sans jamais refuser (même si une classe n'a qu'un seul sexe) ;
 *  - « Équilibrer la taille des groupes » → mode « nombre de groupes », seul (le serveur l'exige).
 */
@Component({
  selector: 'app-mode-rapide',
  imports: [FormsModule, RouterLink],
  templateUrl: './mode-rapide.component.html',
  styleUrl: './mode-rapide.component.css',
})
export class ModeRapideComponent implements OnInit {
  private creation = inject(CreationProjetService);
  private listes = inject(ListeServiceImpl);

  /** Affiche le lien vers le mode précis (fenêtre ouverte depuis Nouveau projet). */
  readonly lienPrecis = input(false);

  readonly dimensions = DIMENSIONS;
  choix: Record<Dimension, Choix> = { filiere: 'ignorer', classe: 'ignorer', niveau: 'ignorer' };
  sexe: ChoixSexe = 'ignorer';
  equilibrerTaille = false;

  brouillon!: Brouillon;
  nom = '';
  homonyme = false;
  enCours = false;
  erreur = '';

  ngOnInit(): void {
    this.brouillon = this.creation.lireBrouillon();
    this.nom = this.brouillon.nom;
    if (this.nom.trim()) {
      this.listes.findAll(0, this.nom.trim(), 0, this.brouillon.ecole).subscribe({
        next: r => {
          this.homonyme = (r.results ?? []).some(p => p.libelle.trim().toLowerCase() === this.nom.trim().toLowerCase());
          if (this.homonyme) this.nom = `${this.brouillon.nom} (copie)`;
        },
        error: () => { /* aide seulement */ },
      });
    }
  }

  get taille(): number { return this.brouillon?.taille ?? 0; }
  get nbMembres(): number { return this.brouillon?.etudiants.length ?? 0; }
  get regrouperClasses(): boolean { return this.choix.classe === 'regrouper'; }
  get aDesCriteres(): boolean {
    return DIMENSIONS.some(d => this.choix[d.cle] !== 'ignorer') || this.sexe !== 'ignorer';
  }

  /**
   * Filles attendues par groupe complet (affichage seulement : le serveur fait le calcul). */
  get partSexe(): { min: number; max: number } | null {
    return partFilles(this.brouillon.etudiants.map(e => (e as unknown as Record<string, unknown>)['Sexe']), this.taille);
  }

  /** Raison d'une option désactivée ; '' si elle est disponible. */
  raison(d: Dimension, c: Choix): string {
    if (c === 'ignorer') return '';
    if (c === 'regrouper' && d !== 'classe') return 'Pas encore disponible : le serveur ne sait regrouper que par classe.';
    if (c === 'regrouper' && (DIMENSIONS.some(x => x.cle !== 'classe' && this.choix[x.cle] !== 'ignorer') || this.sexe !== 'ignorer'))
      return '« Regrouper » les classes ne se combine pas avec d’autres critères.';
    if (c === 'melanger' && this.regrouperClasses && d !== 'classe') return 'Incompatible avec « Regrouper » les classes.';
    return '';
  }

  raisonSexe(): string {
    return this.regrouperClasses ? 'Incompatible avec « Regrouper » les classes.' : '';
  }

  raisonTaille(): string {
    return this.aDesCriteres ? 'Disponible seulement sans autre critère (Ignorer partout).' : '';
  }

  choisir(d: Dimension, c: Choix): void {
    if (!this.raison(d, c)) this.choix[d] = c;
    if (this.aDesCriteres) this.equilibrerTaille = false;
  }

  choisirSexe(c: ChoixSexe): void {
    if (c === 'ignorer' || !this.raisonSexe()) this.sexe = c;
    if (this.aDesCriteres) this.equilibrerTaille = false;
  }

  /** Ce que Groopoo va faire, en clair. */
  get resume(): string[] {
    if (this.regrouperClasses) return ['Les membres d’une même classe sont mis ensemble, par groupes de ' + this.taille + '.'];
    const out = DIMENSIONS.filter(d => this.choix[d.cle] === 'melanger').map(d => `${d.titre} : ${d.pluriel} mélangées dans chaque groupe`.replace('niveaux mélangées', 'niveaux mélangés'));
    const p = this.partSexe;
    if (this.sexe === 'equilibrer' && p) {
      const filles = p.min === p.max ? `${p.min}` : `${p.min} ou ${p.max}`;
      out.push(`Sexe : ${filles} fille(s) par groupe de ${this.taille}, au plus près de la proportion du fichier`);
    }
    if (this.equilibrerTaille) {
      const g = Math.ceil(this.nbMembres / Math.max(1, this.taille));
      out.push(`${g} groupes de taille équilibrée (écart d’un membre au plus)`);
    }
    return out.length ? out : ['Aucune contrainte : Groopoo répartit au hasard, par groupes de ' + this.taille + '.'];
  }

  get raisonCreer(): string {
    if (this.taille < 2 || !this.nbMembres) return 'Complétez d’abord la configuration du projet.';
    if (!this.nom.trim()) return 'Donnez un nom au projet.';
    if (this.enCours) return 'Création en cours…';
    return '';
  }

  /** Brouillon envoyé au serveur selon les choix (format existant de l'API). */
  brouillonPour(): { b: Brouillon; state: number } {
    const b: Brouillon = { ...this.brouillon, nom: this.nom.trim(), useGroupCount: false, nombreGroupes: 0 };
    if (this.regrouperClasses) return { b: { ...b, criteres: [] }, state: 1 };
    if (this.equilibrerTaille && !this.aDesCriteres) {
      return { b: { ...b, criteres: [], useGroupCount: true, nombreGroupes: Math.ceil(this.nbMembres / this.taille) }, state: 0 };
    }
    const div = (d: Dimension) => this.choix[d] === 'melanger' ? [{ choix: '-1', taille: String(this.taille), ...(d === 'filiere' ? { niveau: [] } : {}) }] : [];
    const criteres = {
      filiere: div('filiere'), classe: div('classe'), niveau: div('niveau'), sexe: [],
      ...(this.sexe === 'equilibrer' ? { sexeEquilibre: true } : {}),
    };
    return { b: { ...b, criteres: this.aDesCriteres ? criteres : [] }, state: 0 };
  }

  creer(): void {
    if (this.raisonCreer) return;
    const { b, state } = this.brouillonPour();
    this.enCours = true;
    this.erreur = '';
    localStorage.setItem('nomGrp', b.nom);
    this.creation.creer(b, state).subscribe({
      next: () => this.enCours = false,
      error: e => { this.enCours = false; this.erreur = CreationProjetService.message(e) || 'La création des groupes a échoué. Réessayez.'; },
    });
  }
}
