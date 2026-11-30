import { Component, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, Subscription, debounceTime, forkJoin } from 'rxjs';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { PaginatorService } from '../../services/pagination.service';
import { NotifyService } from '../../services/notify.service';
import { ListeReuseService } from '../../services/liste-reuse.service';
import { RestResponse } from '../../models/rest.response';
import { ListeModel } from '../../models/liste.model';
import { AnneeModel } from '../../models/annee.model';
import { EcoleModel } from '../../models/ecole.model';
import { LogUser } from '../../models/user.model';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { FootComponent } from '../../components/foot/foot.component';

export type Etat = 'actifs' | 'archives';
type Dialogue = 'supprimer' | 'verrouiller' | 'deplacer' | null;

/**
 * Projets ( /app/projets ) — spécifications §4.3 et §5.
 * Un « projet » est une liste côté API : seuls les libellés changent, les appels restent ceux de /api/listes.
 */
@Component({
  selector: 'app-projets',
  imports: [CommonModule, FormsModule, RouterLink, DialogComponent, FootComponent],
  templateUrl: './projets.component.html',
  styleUrl: './projets.component.css',
})
export class ProjetsComponent implements OnInit, OnDestroy {
  private listes = inject(ListeServiceImpl);
  private annees = inject(AnneeServiceImpl);
  private ecoles = inject(EcoleServiceImpl);
  private auth = inject(AuthServiceImpl);
  private paginator = inject(PaginatorService);
  private notify = inject(NotifyService);
  private reuse = inject(ListeReuseService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  user?: LogUser;
  etat: Etat = 'actifs';
  response?: RestResponse<ListeModel[]>;
  compteurs: Record<Etat, number | null> = { actifs: null, archives: null };
  loading = false;
  errorMessage = '';

  keyword = '';
  annee = 0;
  ecole = 0;
  selectedEcole = 0;
  filtresOuverts = false;
  anneeResponse?: RestResponse<AnneeModel[]>;
  ecoleResponse?: RestResponse<EcoleModel[]>;

  /** Projet dont le menu « ⋯ » est ouvert. */
  menuOuvert: number | null = null;
  dialogue: Dialogue = null;
  cible?: ListeModel;
  nomSaisi = '';
  ecoleCible = 0;
  enCours = false;

  private recherche$ = new Subject<string>();
  private subs = new Subscription();

  ngOnInit(): void {
    this.user = this.auth.getUser();
    if (this.user?.role === 'ROLE_ECOLE_ADMIN' && !localStorage.getItem('ecoleListe') && this.user.ecole?.length) {
      localStorage.setItem('ecoleListe', this.user.ecole[0]);
    }
    this.annees.findAll().subscribe(r => this.anneeResponse = r);
    this.ecoles.findAll().subscribe(r => this.ecoleResponse = r);
    // Filtrage pendant la frappe, après ≈ 300 ms sans saisie.
    this.subs.add(this.recherche$.pipe(debounceTime(300)).subscribe(() => this.charger(0)));
    this.subs.add(this.route.queryParamMap.subscribe(params => {
      const etat: Etat = params.get('etat') === 'archives' && this.peutVoirArchives ? 'archives' : 'actifs';
      if (etat !== this.etat || !this.response) {
        this.etat = etat;
        this.charger(0);
      }
    }));
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  // ---- Droits (mêmes règles que l'ancienne page des listes) ----
  can(permission: string): boolean { return this.auth.can(permission, this.user); }
  get isAdmin(): boolean { return this.user?.role === 'ROLE_ADMIN'; }
  get isEcoleAdmin(): boolean { return this.user?.role === 'ROLE_ECOLE_ADMIN'; }
  get peutVoirArchives(): boolean { return this.can('LISTES_ARCHIVER'); }
  get peutCreer(): boolean { return this.can('LISTES_GENERER') || this.can('LISTES_IMPORTER'); }
  get filtreOrganisation(): boolean { return !this.isEcoleAdmin && this.user?.role !== 'ROLE_COACH'; }
  get filtresActifs(): boolean { return !!this.keyword.trim() || +this.annee !== 0 || +this.ecole !== 0; }

  // ---- Chargement ----
  private ecoleFiltre(): number {
    return this.isEcoleAdmin ? Number(localStorage.getItem('ecoleListe')) || 0 : Number(this.ecole);
  }

  charger(page = 0): void {
    if (!this.user) return;
    this.loading = true;
    this.errorMessage = '';
    this.menuOuvert = null;
    const coach = this.user.role === 'ROLE_COACH';
    const args = (archived: number) => this.listes.findAll(page, this.keyword.trim(), Number(this.annee), this.ecoleFiltre(),
      coach ? 1 : 0, coach ? this.user!.id : 0, archived);
    const courant = this.etat === 'archives' ? 1 : 0;
    const requetes = { courant: args(courant), ...(this.peutVoirArchives ? { autre: args(1 - courant) } : {}) };
    forkJoin(requetes).subscribe({
      next: (r: { courant: RestResponse<ListeModel[]>; autre?: RestResponse<ListeModel[]> }) => {
        this.response = r.courant;
        this.compteurs[this.etat] = r.courant.totalItems;
        if (r.autre) this.compteurs[this.etat === 'archives' ? 'actifs' : 'archives'] = r.autre.totalItems;
        this.loading = false;
      },
      error: error => {
        this.response = undefined;
        this.loading = false;
        this.errorMessage = error?.error?.error || 'Impossible de charger les projets. Réessayez dans quelques instants.';
      },
    });
  }

  rechercher(): void { this.recherche$.next(this.keyword); }

  changerEtat(etat: Etat): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { etat: etat === 'archives' ? 'archives' : null }, queryParamsHandling: 'merge' });
  }

  reinitialiser(): void {
    this.keyword = '';
    this.annee = 0;
    this.ecole = 0;
    this.charger(0);
    this.notify.success('Filtres réinitialisés.');
  }

  changerOrganisation(): void {
    const ecole = this.user?.ecole?.[this.selectedEcole];
    if (ecole) localStorage.setItem('ecoleListe', ecole);
    this.paginator.reloadPage();
  }

  pages(): number[] {
    return this.paginator.getPageRange(this.response?.currentPage, this.response?.totalPages);
  }

  // ---- Actions ----
  ouvrir(projet: ListeModel): void {
    void this.router.navigateByUrl(`/app/projets/${projet.id}/groupes`);
  }

  nouveauProjet(): void {
    if (this.can('LISTES_GENERER')) void this.router.navigate(['/app/projets/nouveau']);
    else void this.router.navigate(['/app/projets/nouveau/import']);
  }

  basculerMenu(projet: ListeModel, event: Event): void {
    event.stopPropagation();
    this.menuOuvert = this.menuOuvert === projet.id ? null : projet.id;
  }

  @HostListener('document:click')
  fermerMenu(): void { this.menuOuvert = null; }

  @HostListener('document:keydown.escape')
  echap(): void { this.menuOuvert = null; }

  reutiliser(projet: ListeModel): void {
    this.menuOuvert = null;
    this.reuse.prepare(projet.id).subscribe({
      next: problems => {
        if (problems.length) {
          void this.notify.warning('Membres incomplets',
            `${problems.length} membre(s) de ce projet ont un champ vide, la génération sera refusée tant qu’ils restent : `
            + problems.slice(0, 5).join(' ; ') + (problems.length > 5 ? ' …' : '.') + ' Retirez-les ou corrigez leur classe.');
        }
        void this.router.navigate(['/app/projets/nouveau']);
      },
      error: error => this.notify.error(error, 'Impossible de charger ce projet.'),
    });
  }

  ouvrirDialogue(type: Exclude<Dialogue, null>, projet: ListeModel): void {
    this.menuOuvert = null;
    this.cible = projet;
    this.nomSaisi = '';
    this.ecoleCible = 0;
    this.dialogue = type;
  }

  fermerDialogue(): void {
    this.dialogue = null;
    this.enCours = false;
  }

  get nomConfirme(): boolean {
    return !!this.cible && this.nomSaisi === this.cible.libelle;
  }

  supprimer(): void {
    if (!this.cible || !this.nomConfirme) return;
    this.enCours = true;
    const nom = this.cible.libelle;
    this.listes.deleteListe(this.cible.id).subscribe({
      next: () => { this.fermerDialogue(); this.notify.success(`Projet « ${nom} » supprimé.`); this.charger(0); },
      error: error => { this.enCours = false; void this.notify.error(error); },
    });
  }

  /** Archiver ou restaurer (l'API inverse l'état) ; « Annuler » refait l'inverse. */
  async basculerArchive(projet: ListeModel): Promise<void> {
    this.menuOuvert = null;
    if (this.dialogue) this.fermerDialogue();
    const archiver = !projet.isArchived;
    this.listes.modifListe(projet.id, 'archive').subscribe({
      next: async () => {
        this.charger(this.response?.currentPage ?? 0);
        const annule = await this.notify.successUndo(archiver ? `Projet « ${projet.libelle} » archivé.` : `Projet « ${projet.libelle} » restauré.`);
        if (annule) {
          this.listes.modifListe(projet.id, 'archive').subscribe({
            next: () => this.charger(this.response?.currentPage ?? 0),
            error: error => this.notify.error(error),
          });
        }
      },
      error: error => this.notify.error(error),
    });
  }

  verrouiller(): void {
    if (!this.cible) return;
    this.enCours = true;
    const nom = this.cible.libelle;
    this.listes.modifListe(this.cible.id, 'verr').subscribe({
      next: () => { this.fermerDialogue(); this.notify.success(`Projet « ${nom} » verrouillé.`); this.charger(this.response?.currentPage ?? 0); },
      error: error => { this.enCours = false; void this.notify.error(error); },
    });
  }

  deverrouiller(projet: ListeModel): void {
    this.menuOuvert = null;
    this.listes.modifListe(projet.id, 'deverr').subscribe({
      next: () => { this.notify.success(`Projet « ${projet.libelle} » déverrouillé.`); this.charger(this.response?.currentPage ?? 0); },
      error: error => this.notify.error(error),
    });
  }

  deplacer(): void {
    if (!this.cible || !+this.ecoleCible) return;
    this.enCours = true;
    const nom = this.cible.libelle;
    const dest = this.ecoleResponse?.results?.find(e => e.id === +this.ecoleCible)?.libelle ?? '';
    this.listes.transferListe(this.cible.id, +this.ecoleCible).subscribe({
      next: () => { this.fermerDialogue(); this.notify.success(`Projet « ${nom} » déplacé vers ${dest}.`); this.charger(this.response?.currentPage ?? 0); },
      error: error => { this.enCours = false; void this.notify.error(error); },
    });
  }

  /** Le menu « ⋯ » a-t-il au moins une action en plus de « Ouvrir » ? */
  aDesActions(projet: ListeModel): boolean {
    if (projet.isArchived) return this.peutVoirArchives || this.can('LISTES_SUPPRIMER');
    return ['LISTES_GENERER', 'LISTES_VERROUILLER', 'LISTES_ARCHIVER', 'LISTES_SUPPRIMER'].some(p => this.can(p)) || (this.isAdmin && this.can('LISTES_DEPLACER'));
  }
}
