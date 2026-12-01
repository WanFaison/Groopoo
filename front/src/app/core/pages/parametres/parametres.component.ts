import { Component, OnInit, inject, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { NotifyService } from '../../services/notify.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { EtageServiceImpl } from '../../services/impl/etage.service.impl';
import { SalleServiceImpl } from '../../services/impl/salle.service.impl';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { ThemeServiceImpl } from '../../services/impl/theme.service.impl';
import { Dependances, ParametreService, TypeParametre } from '../../services/parametre.service';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { ExcelImportComponent } from '../../components/excel-import/excel-import.component';
import { ColonneComponent, ElementParametre } from './colonne/colonne.component';
import { ParamCoachsComponent } from './coachs/coachs.component';

export type OngletParametres = 'lieux' | 'pedagogie' | 'coachs' | 'paiement';

/** Noms affichés : [singulier, avec article indéfini, avec article défini]. */
const NOMS: Record<TypeParametre, [string, string, string]> = {
  ecole: ['organisation', 'une organisation', 'l’organisation'],
  etage: ['étage', 'un étage', 'l’étage'],
  salle: ['salle', 'une salle', 'la salle'],
  annee: ['année', 'une année', 'l’année'],
  theme: ['thématique', 'une thématique', 'la thématique'],
};

type Fenetre = 'saisie' | 'supprimer' | null;

/**
 * Paramètres (§4.15) : onglets Lieux (Organisations → Étages → Salles en cascade),
 * Pédagogie (Années, Thématiques) et Coachs.
 */
import { ParamPaiementComponent } from './paiement/paiement.component';

@Component({
  selector: 'app-parametres',
  imports: [FormsModule, RouterLink, DialogComponent, ExcelImportComponent, ColonneComponent, ParamCoachsComponent, ParamPaiementComponent],
  templateUrl: './parametres.component.html',
  styleUrl: './parametres.component.css',
})
export class ParametresComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(AuthServiceImpl);
  private notify = inject(NotifyService);
  private parametres = inject(ParametreService);
  private ecoles = inject(EcoleServiceImpl);
  private etages = inject(EtageServiceImpl);
  private salles = inject(SalleServiceImpl);
  private annees = inject(AnneeServiceImpl);
  private themes = inject(ThemeServiceImpl);

  readonly onglets: { cle: OngletParametres; label: string; icone: string }[] = [
    { cle: 'lieux', label: 'Lieux', icone: 'bi-building' },
    { cle: 'pedagogie', label: 'Pédagogie', icone: 'bi-mortarboard' },
    { cle: 'coachs', label: 'Coachs', icone: 'bi-person-badge' },
    { cle: 'paiement', label: 'Paiement', icone: 'bi-wallet2' },
  ];
  onglet: OngletParametres = 'lieux';
  /** Administrateur de la plateforme ; sinon Responsable d'école (ses étages, salles, thématiques et coachs). */
  estAdmin = true;
  get ongletsVisibles() { return this.onglets.filter(o => this.estAdmin || o.cle !== 'paiement'); }
  readonly coachs = viewChild<ParamCoachsComponent>('coachs');
  menuImport: '' | 'modele' | 'import' = '';

  // ---- Lieux ----
  listeEcoles: ElementParametre[] = [];
  listeEtages: ElementParametre[] = [];
  /** Salles de l'organisation choisie, avec leur étage. */
  private sallesEcole: (ElementParametre & { etageId?: number | null })[] = [];
  ecole?: ElementParametre;
  etage?: ElementParametre;
  chargeEcoles = true;
  chargeEtages = false;
  chargeSalles = false;

  // ---- Pédagogie ----
  listeAnnees: ElementParametre[] = [];
  listeThemes: ElementParametre[] = [];
  chargePedagogie = true;

  // ---- Fenêtres ----
  fenetre: Fenetre = null;
  type: TypeParametre = 'ecole';
  cible?: ElementParametre;
  libelle = '';
  erreur = '';
  enCours = false;
  deps?: Dependances;

  get sallesEtage(): ElementParametre[] {
    return this.etage ? this.sallesEcole.filter(s => s.etageId === this.etage!.id) : [];
  }
  get nom(): string { return NOMS[this.type][0]; }
  get titreSaisie(): string {
    return this.cible ? `Modifier « ${this.cible.libelle} »` : `Ajouter ${NOMS[this.type][1]}`;
  }
  /** Contexte de l'ajout : « à « Etage 1 » (Ecole de management) ». */
  get contexteAjout(): string {
    if (this.cible) return '';
    if (this.type === 'etage' && this.ecole) return `dans « ${this.ecole.libelle} »`;
    if (this.type === 'salle' && this.etage) return `à « ${this.etage.libelle} » (${this.ecole?.libelle})`;
    return '';
  }

  ngOnInit(): void {
    const user = this.auth.getUser();
    if (user?.role !== 'ROLE_ADMIN' && user?.role !== 'ROLE_ECOLE_ADMIN') { void this.router.navigate(['/app/not-found']); return; }
    this.estAdmin = user?.role === 'ROLE_ADMIN';
    if (!this.estAdmin && this.route.snapshot.data['onglet'] === 'paiement') { void this.router.navigate(['/app/parametres/lieux']); return; }
    this.route.data.subscribe(d => {
      this.onglet = (d['onglet'] as OngletParametres) ?? 'lieux';
      this.menuImport = '';
      if (this.onglet === 'lieux') this.chargerEcoles();
      if (this.onglet === 'pedagogie') this.chargerPedagogie();
    });
  }

  // ---- Chargements ----
  chargerEcoles(): void {
    this.chargeEcoles = true;
    this.ecoles.findAll().subscribe({
      next: r => {
        this.listeEcoles = (r.results ?? []).map(e => ({ id: e.id, libelle: e.libelle }));
        this.chargeEcoles = false;
        const garde = this.ecole && this.listeEcoles.find(e => e.id === this.ecole!.id);
        if (garde) this.ecole = garde;
        else if (this.listeEcoles.length) this.choisirEcole(this.listeEcoles[0]);
        else { this.ecole = undefined; this.etage = undefined; this.listeEtages = []; this.sallesEcole = []; }
      },
      error: e => { this.chargeEcoles = false; this.notify.error(e, 'Impossible de charger les organisations.'); },
    });
  }

  choisirEcole(e: ElementParametre): void {
    if (this.ecole?.id !== e.id) this.etage = undefined;
    this.ecole = e;
    this.chargerEtages();
    this.chargerSalles();
  }

  choisirEtage(e: ElementParametre): void { this.etage = e; }

  private chargerEtages(): void {
    if (!this.ecole) return;
    const id = this.ecole.id;
    this.chargeEtages = true;
    this.etages.findAllByEcole(id).subscribe({
      next: r => {
        if (this.ecole?.id !== id) return;
        this.listeEtages = (r.results ?? []).map(e => ({ id: e.id, libelle: e.libelle }));
        this.chargeEtages = false;
        const garde = this.etage && this.listeEtages.find(x => x.id === this.etage!.id);
        this.etage = garde || this.listeEtages[0];
      },
      error: e => { this.chargeEtages = false; this.notify.error(e, 'Impossible de charger les étages.'); },
    });
  }

  private chargerSalles(): void {
    if (!this.ecole) return;
    const id = this.ecole.id;
    this.chargeSalles = true;
    this.salles.findByEcole(id).subscribe({
      next: r => {
        if (this.ecole?.id !== id) return;
        this.sallesEcole = (r.results ?? []).map(s => ({ id: s.id, libelle: s.libelle, etageId: s.etageId }));
        this.chargeSalles = false;
      },
      error: e => { this.chargeSalles = false; this.notify.error(e, 'Impossible de charger les salles.'); },
    });
  }

  chargerPedagogie(): void {
    this.chargePedagogie = true;
    let restants = 2;
    const fini = () => { if (--restants === 0) this.chargePedagogie = false; };
    this.annees.findAll().subscribe({
      next: r => { this.listeAnnees = (r.results ?? []).map(a => ({ id: a.id, libelle: a.libelle })); fini(); },
      error: e => { fini(); this.notify.error(e, 'Impossible de charger les années.'); },
    });
    this.themes.findAll().subscribe({
      next: r => { this.listeThemes = (r.results ?? []).map(t => ({ id: t.id, libelle: t.libelle, verrou: !this.estAdmin && (t as { commune?: boolean }).commune ? 'Thématique commune : modifiable par l’administrateur' : undefined })); fini(); },
      error: e => { fini(); this.notify.error(e, 'Impossible de charger les thématiques.'); },
    });
  }

  private recharger(type: TypeParametre): void {
    if (type === 'ecole') this.chargerEcoles();
    else if (type === 'etage') this.chargerEtages();
    else if (type === 'salle') this.chargerSalles();
    else this.chargerPedagogie();
  }

  /** Après un import Excel. */
  importe(): void {
    if (this.onglet === 'lieux') this.chargerEcoles();
    else this.chargerPedagogie();
  }

  basculerMenu(m: 'modele' | 'import', e: Event): void {
    e.stopPropagation();
    this.menuImport = this.menuImport === m ? '' : m;
  }

  // ---- Ajouter / Modifier ----
  ouvrirSaisie(type: TypeParametre, cible?: ElementParametre): void {
    this.type = type; this.cible = cible; this.libelle = cible?.libelle ?? '';
    this.erreur = ''; this.enCours = false; this.fenetre = 'saisie';
  }

  enregistrer(): void {
    const libelle = this.libelle.trim();
    if (!libelle) { this.erreur = 'Saisissez un nom.'; return; }
    if (this.enCours) return;
    if (this.cible && libelle === this.cible.libelle) { this.fenetre = null; return; }
    this.enCours = true;
    const type = this.type, modif = !!this.cible;
    this.requeteSaisie(type, libelle).subscribe({
      next: (r: { data?: unknown; message?: string }) => {
        this.enCours = false;
        if (r?.data !== 0 && r?.data !== undefined && r?.data !== null) {
          this.erreur = `Cet élément existe déjà${type === 'etage' ? ' dans cette organisation' : type === 'salle' ? ' dans cette organisation' : ''}.`;
          return;
        }
        this.fenetre = null;
        this.notify.success(modif ? `« ${libelle} » modifié.` : `« ${libelle} » ajouté.`);
        this.recharger(type);
      },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Enregistrement impossible.'); },
    });
  }

  private requeteSaisie(type: TypeParametre, libelle: string): Observable<any> {
    const id = this.cible?.id;
    switch (type) {
      case 'ecole': return id ? this.ecoles.modifEcole(id, libelle) : this.ecoles.addEcole({ data: libelle });
      case 'etage': return id ? this.etages.modifEtage(id, libelle) : this.etages.addEtage({ libelle, ecole: this.ecole?.id });
      case 'salle': return id ? this.salles.modifSalle(id, libelle) : this.salles.addSalle({ libelle, etage: this.etage?.id });
      case 'annee': return id ? this.annees.modifAnnee(id, libelle) : this.annees.addAnnee({ data: libelle });
      default: return id ? this.themes.modifTheme(id, libelle) : this.themes.addTheme({ data: libelle });
    }
  }

  // ---- Supprimer / Archiver ----
  ouvrirSuppression(type: TypeParametre, cible: ElementParametre): void {
    this.type = type; this.cible = cible; this.deps = undefined;
    this.erreur = ''; this.enCours = true; this.fenetre = 'supprimer';
    this.parametres.dependances(type, cible.id).subscribe({
      next: d => { this.deps = d; this.enCours = false; },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Impossible de vérifier ce qui dépend de cet élément.'); },
    });
  }

  supprimer(): void {
    if (!this.cible || this.enCours || this.deps?.utilise !== false) return;
    const { type, cible } = this;
    this.enCours = true;
    this.parametres.supprimer(type, cible.id).subscribe({
      next: () => {
        this.enCours = false; this.fenetre = null;
        this.notify.success(`« ${cible.libelle} » supprimé.`);
        this.apresRetrait(type, cible);
      },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Suppression impossible.'); },
    });
  }

  archiver(): void {
    if (!this.cible || this.enCours) return;
    const { type, cible } = this;
    this.enCours = true;
    this.parametres.archiver(type, cible.id).subscribe({
      next: async () => {
        this.enCours = false; this.fenetre = null;
        this.apresRetrait(type, cible);
        if (await this.notify.successUndo('Élément archivé : il n’apparaît plus dans les nouveaux projets.')) {
          this.parametres.archiver(type, cible.id, false).subscribe({
            next: () => { this.notify.success(`« ${cible.libelle} » est rétabli.`); this.recharger(type); },
            error: e => this.notify.error(e, 'Impossible de rétablir cet élément.'),
          });
        }
      },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Archivage impossible.'); },
    });
  }

  /** Retire l'élément de l'écran puis recharge sa colonne. */
  private apresRetrait(type: TypeParametre, cible: ElementParametre): void {
    if (type === 'ecole' && this.ecole?.id === cible.id) { this.ecole = undefined; this.etage = undefined; }
    if (type === 'etage' && this.etage?.id === cible.id) this.etage = undefined;
    this.recharger(type);
  }

  fermer(): void { if (!this.enCours || this.fenetre === 'supprimer') this.fenetre = null; }
}
