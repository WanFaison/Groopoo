import { Component, OnInit, inject } from '@angular/core';
import { FormGroup, FormBuilder, FormArray, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RestResponse } from '../../models/rest.response';
import { NiveauModel } from '../../models/niveau.model';
import { FiliereModel } from '../../models/filiere.model';
import { ClasseModel } from '../../models/classe.model';
import { NiveauServiceImpl } from '../../services/impl/niveau.service.impl';
import { FiliereServiceImpl } from '../../services/impl/filiere.service.impl';
import { ClasseServiceImpl } from '../../services/impl/classe.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { CreationProjetService } from '../../services/creation-projet.service';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { FootComponent } from '../../components/foot/foot.component';
import { ModeRapideComponent } from './mode-rapide/mode-rapide.component';

export type Section = 'filiere' | 'classe' | 'niveau' | 'sexe';

/** Nombre maximal de lignes par section (prototype : 3, point ouvert du document — à confirmer). */
export const MAX_LIGNES = 3;
/** Sous-lignes « Affiner par niveau » sous une filière. */
export const MAX_SOUS_LIGNES = 2;
export const DIVERSIFIER = '-1';

const NOMS: Record<Section, { titre: string; pluriel: string }> = {
  filiere: { titre: 'Filières (spécialités)', pluriel: 'filières (spécialités)' },
  classe: { titre: 'Classes (départements)', pluriel: 'classes (départements)' },
  niveau: { titre: 'Niveaux', pluriel: 'niveaux' },
  sexe: { titre: 'Sexe', pluriel: 'sexes' },
};
const SEXES: Record<string, string> = { F: 'Féminin', M: 'Masculin' };

type Ligne = { choix: string; taille: string | number; niveau?: Ligne[] };

/**
 * Critères sur mesure — mode « Effectifs par groupe (précis) » (spécifications §4.6 / §7.2).
 * Le format enregistré (localStorage « formData ») est inchangé : c'est celui attendu par le serveur.
 */
@Component({
  selector: 'app-form-critere',
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink, DialogComponent, FootComponent, ModeRapideComponent],
  templateUrl: './form-critere.component.html',
  styleUrl: './form-critere.component.css',
})
export class FormCritereComponent implements OnInit {
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private auth = inject(AuthServiceImpl);
  private niveauService = inject(NiveauServiceImpl);
  private filiereService = inject(FiliereServiceImpl);
  private classeService = inject(ClasseServiceImpl);
  private listes = inject(ListeServiceImpl);
  private creation = inject(CreationProjetService);

  readonly sections: Section[] = ['filiere', 'classe', 'niveau', 'sexe'];
  readonly noms = NOMS;
  readonly sexes = SEXES;
  readonly maxLignes = MAX_LIGNES;
  readonly maxSousLignes = MAX_SOUS_LIGNES;
  readonly diversifier = DIVERSIFIER;

  nivResponse?: RestResponse<NiveauModel[]>;
  filResponse?: RestResponse<FiliereModel[]>;
  classeResponse?: RestResponse<ClasseModel[]>;
  form: FormGroup = this.fb.group({
    niveau: this.fb.array([]),
    filiere: this.fb.array([]),
    classe: this.fb.array([]),
    sexe: this.fb.array([]),
  });
  ecole = 0;
  /** Onglet affiché : « précis » (effectifs) ou « rapide » (mélanger / regrouper), dans l'adresse (?mode=rapide). */
  mode: 'precis' | 'rapide' = 'precis';
  tailleGrp = 0;
  nomProjet = '';
  nbMembres = 0;

  /** Points à corriger (liste) et messages par ligne, recalculés à chaque modification. */
  points: string[] = [];
  erreursLigne: Record<string, string> = {};
  erreursSection: Partial<Record<Section, string>> = {};

  // Fenêtre « Vos critères sont prêts »
  pretOuvert = false;
  nomNouveau = '';
  homonyme = false;
  enCreation = false;
  erreurCreation = '';

  get niveau(): FormArray { return this.form.get('niveau') as FormArray; }
  get filiere(): FormArray { return this.form.get('filiere') as FormArray; }
  get classe(): FormArray { return this.form.get('classe') as FormArray; }
  get sexe(): FormArray { return this.form.get('sexe') as FormArray; }
  arr(section: Section): FormArray { return this.form.get(section) as FormArray; }
  sousLignes(i: number): FormArray { return this.filiere.at(i).get('niveau') as FormArray; }

  ngOnInit(): void {
    if (!this.auth.can('LISTES_GENERER')) {
      void this.router.navigate(['/app/not-found']);
      return;
    }
    this.route.queryParamMap.subscribe(p => this.mode = p.get('mode') === 'rapide' ? 'rapide' : 'precis');
    const b = this.creation.lireBrouillon();
    this.ecole = b.ecole;
    this.tailleGrp = b.taille;
    this.nomProjet = b.nom;
    this.nbMembres = b.etudiants.length;
    this.niveauService.findAll().subscribe(data => this.nivResponse = data);
    this.filiereService.findAll(this.ecole).subscribe(data => this.filResponse = data);
    this.classeService.findAllByEcoleOrListe(this.ecole).subscribe(data => this.classeResponse = data);
    this.loadForm();
    this.analyser();
    this.form.valueChanges.subscribe(() => {
      localStorage.setItem('formData', JSON.stringify(this.form.value));
      this.analyser();
    });
  }

  changerMode(mode: 'precis' | 'rapide'): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { mode: mode === 'rapide' ? 'rapide' : null }, replaceUrl: true });
  }

  // ---- Lignes ----
  private ligne(v: Partial<Ligne> = {}, avecNiveau = false): FormGroup {
    const g: Record<string, unknown> = { choix: [v.choix ?? ''], taille: [v.taille ?? ''] };
    if (avecNiveau) g['niveau'] = this.fb.array((v.niveau ?? []).map(n => this.ligne(n)));
    return this.fb.group(g);
  }

  loadForm(): void {
    for (const s of this.sections) this.arr(s).clear({ emitEvent: false });
    const raw = localStorage.getItem('formData');
    if (!raw) return;
    let data: Partial<Record<Section, Ligne[]>>;
    try { data = JSON.parse(raw); } catch { return; }
    for (const s of this.sections) {
      for (const l of data?.[s] ?? []) this.arr(s).push(this.ligne(l, s === 'filiere'), { emitEvent: false });
    }
    this.analyser();
  }

  raisonAjout(s: Section): string {
    const max = s === 'sexe' ? 2 : MAX_LIGNES;
    if (this.arr(s).length >= max) return 'Nombre maximal de lignes atteint.';
    if (s !== 'sexe' && this.utilisees(s) >= this.tailleGrp) return `Les ${this.tailleGrp} places de cette section sont déjà réparties.`;
    return '';
  }

  addPair(s: Section): void {
    if (this.raisonAjout(s)) return;
    this.arr(s).push(this.ligne({}, s === 'filiere'));
  }

  removePair(s: Section, i: number): void {
    this.arr(s).removeAt(i);
  }

  /** « Affiner par niveau » : jamais ajouté automatiquement (cause du blocage de l'ancienne version). */
  addNivPair(i: number): void {
    if (!this.raisonAffiner(i)) this.sousLignes(i).push(this.ligne());
  }

  removeNivPair(i: number, j: number): void {
    this.sousLignes(i).removeAt(j);
  }

  /** Effectifs proposés : 1..taille (0..taille pour le sexe, où 0 réserve toutes les places à l'autre). */
  effectifs(s: Section | 'sous', max = this.tailleGrp, min = s === 'sexe' ? 0 : 1): number[] {
    const debut = Math.max(min, s === 'sexe' ? 0 : 1);
    return Array.from({ length: Math.max(0, max - debut + 1) }, (_, k) => k + debut);
  }

  // ---- Calculs ----
  private lignes(s: Section): Ligne[] { return (this.arr(s).value ?? []) as Ligne[]; }

  utilisees(s: Section): number {
    return this.lignes(s).reduce((t, l) => t + (Number(l.taille) || 0), 0);
  }

  compteur(s: Section): { texte: string; etat: 'ok' | 'plein' | 'depasse'; pct: number } {
    const u = this.utilisees(s);
    const t = this.tailleGrp || 1;
    if (u > this.tailleGrp) return { texte: `Dépassement de ${u - this.tailleGrp}`, etat: 'depasse', pct: 100 };
    return { texte: `${u} / ${this.tailleGrp} places · ${this.tailleGrp - u} libre(s)`, etat: u === this.tailleGrp ? 'plein' : 'ok', pct: Math.round(u / t * 100) };
  }

  /** Places de la filière i encore libres pour la sous-ligne j (les autres sous-lignes déduites). */
  restantFiliere(i: number, j = -1): number {
    const total = Number(this.filiere.at(i).get('taille')?.value) || 0;
    const autres = (this.sousLignes(i).value as Ligne[]).reduce((t, l, k) => k === j ? t : t + (Number(l.taille) || 0), 0);
    return Math.max(0, total - autres);
  }

  /** Raison de « Affiner par niveau » désactivé ; '' s'il est disponible. */
  raisonAffiner(i: number): string {
    if (this.sousLignes(i).length >= MAX_SOUS_LIGNES) return 'Nombre maximal de niveaux atteint pour cette filière.';
    if (!(Number(this.filiere.at(i).get('taille')?.value) > 0)) return 'Choisissez d’abord l’effectif de la filière.';
    if (this.restantFiliere(i) === 0) return 'Tous les membres de cette filière sont déjà répartis par niveau.';
    return '';
  }

  sommeNiveaux(i: number): number {
    return (this.sousLignes(i).value as Ligne[]).reduce((t, l) => t + (Number(l.taille) || 0), 0);
  }

  libelle(s: Section, choix: string): string {
    if (choix === DIVERSIFIER) return s === 'niveau' ? 'niveaux différents' : `${NOMS[s].pluriel} différentes`;
    if (s === 'sexe') return SEXES[choix] ?? choix;
    const liste = s === 'filiere' ? this.filResponse?.results : s === 'classe' ? this.classeResponse?.results : this.nivResponse?.results;
    return (liste as { id: number; libelle: string }[] | undefined)?.find(x => String(x.id) === String(choix))?.libelle ?? '…';
  }

  /** Applique les règles du §7.2 : un message sous la ligne ET une entrée dans « points à corriger ». */
  analyser(): void {
    const points: string[] = [];
    const lignesErr: Record<string, string> = {};
    const sectionsErr: Partial<Record<Section, string>> = {};
    for (const s of this.sections) {
      const vus = new Map<string, number>();
      this.lignes(s).forEach((l, i) => {
        const cle = `${s}-${i}`;
        if (!l.choix || l.taille === '' || l.taille === null || l.taille === undefined) {
          lignesErr[cle] = 'Choisissez une valeur et un effectif.';
          points.push(`${NOMS[s].titre} : ligne ${i + 1} incomplète`);
        } else if (vus.has(String(l.choix))) {
          lignesErr[cle] = 'Cette valeur est déjà utilisée dans une autre ligne.';
          points.push(`${NOMS[s].titre} : « ${this.libelle(s, String(l.choix))} » est choisi deux fois`);
        }
        if (l.choix) vus.set(String(l.choix), i);
        if (s === 'filiere') {
          const niv = l.niveau ?? [];
          const vusNiv = new Set<string>();
          niv.forEach((n, j) => {
            const k = `filiere-${i}-${j}`;
            if (!n.choix || n.taille === '' || n.taille === null) {
              lignesErr[k] = 'Choisissez un niveau et un effectif.';
              points.push(`${NOMS.filiere.titre} : niveau ${j + 1} de la ligne ${i + 1} incomplet`);
            } else if (vusNiv.has(String(n.choix))) {
              lignesErr[k] = 'Niveau déjà utilisé pour cette filière.';
              points.push(`${NOMS.filiere.titre} : niveau choisi deux fois sur la ligne ${i + 1}`);
            }
            if (n.choix) vusNiv.add(String(n.choix));
          });
          const somme = niv.reduce((t, n) => t + (Number(n.taille) || 0), 0);
          if (niv.length && somme > (Number(l.taille) || 0)) {
            lignesErr[`filiere-${i}-somme`] = 'La somme des niveaux dépasse l’effectif de la filière.';
            points.push(`${NOMS.filiere.titre} : ligne ${i + 1}, la somme des niveaux dépasse l’effectif`);
          }
        }
      });
      const u = this.utilisees(s);
      if (u > this.tailleGrp) {
        sectionsErr[s] = `Le total dépasse la taille d’un groupe (${this.tailleGrp}). Réduisez un effectif.`;
        points.push(`${NOMS[s].titre} : le total dépasse la taille d’un groupe (${this.tailleGrp})`);
      }
    }
    // Règle conservée de l'application : si les deux sexes sont renseignés, ils remplissent tout le groupe.
    const sx = this.lignes('sexe');
    if (sx.length === 2 && sx.every(l => l.choix && l.taille !== '') && !sectionsErr.sexe
        && sx.reduce((t, l) => t + Number(l.taille), 0) !== this.tailleGrp) {
      sectionsErr.sexe = `Les deux sexes renseignés doivent totaliser ${this.tailleGrp} membres.`;
      points.push(`${NOMS.sexe.titre} : les deux effectifs doivent totaliser ${this.tailleGrp}`);
    }
    this.points = points;
    this.erreursLigne = lignesErr;
    this.erreursSection = sectionsErr;
  }

  /** « Chaque groupe de 12 contiendra : 4 IAGE (dont 3 LICENCE 2, 1 LICENCE 3) · 6 Féminin » */
  get resume(): string[] {
    const out: string[] = [];
    for (const s of this.sections) {
      for (const l of this.lignes(s)) {
        if (!l.choix || l.taille === '' || l.taille === null) continue;
        let txt = `${l.taille} ${this.libelle(s, String(l.choix))}`;
        if (s === 'filiere') {
          const niv = (l.niveau ?? []).filter(n => n.choix && n.taille !== '');
          if (niv.length) txt += ` (dont ${niv.map(n => `${n.taille} ${this.libelle('niveau', String(n.choix))}`).join(', ')})`;
        }
        out.push(txt);
      }
    }
    return out;
  }

  isDiv = (l: Ligne) => l.choix === DIVERSIFIER;

  get pretAEnregistrer(): boolean { return this.points.length === 0 && this.tailleGrp >= 2; }

  // ---- Enregistrement puis fenêtre « Vos critères sont prêts » ----
  onSubmit(): void {
    this.analyser();
    if (!this.pretAEnregistrer) return;
    localStorage.setItem('formData', JSON.stringify(this.form.value));
    this.erreurCreation = '';
    this.nomNouveau = this.nomProjet;
    this.homonyme = false;
    this.pretOuvert = true;
    // Avertir si un projet porte déjà ce nom (sinon deux projets homonymes).
    if (this.nomProjet.trim()) {
      this.listes.findAll(0, this.nomProjet.trim(), 0, this.ecole).subscribe({
        next: r => {
          const existe = (r.results ?? []).some(p => p.libelle.trim().toLowerCase() === this.nomProjet.trim().toLowerCase());
          this.homonyme = existe;
          if (existe && this.nomNouveau === this.nomProjet) this.nomNouveau = `${this.nomProjet} (copie)`;
        },
        error: () => { /* la vérification est une aide : la création reste possible */ },
      });
    }
  }

  appliquer(): void {
    const nom = this.nomNouveau.trim();
    if (!nom) { this.erreurCreation = 'Donnez un nom au nouveau projet.'; return; }
    localStorage.setItem('nomGrp', nom);
    this.enCreation = true;
    this.erreurCreation = '';
    this.creation.creer({ ...this.creation.lireBrouillon(), nom }, 0).subscribe({
      next: () => { this.enCreation = false; this.pretOuvert = false; },
      error: error => {
        this.enCreation = false;
        this.erreurCreation = CreationProjetService.message(error) || 'La création des groupes a échoué. Réessayez.';
      },
    });
  }
}
