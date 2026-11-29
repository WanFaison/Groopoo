import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '../../../services/notify.service';
import { CoachServiceImpl } from '../../../services/impl/coach.service.impl';
import { EcoleServiceImpl } from '../../../services/impl/ecole.service.impl';
import { CoachModel } from '../../../models/coach.model';
import { EcoleModel } from '../../../models/ecole.model';
import { DialogComponent } from '../../../ui/dialog/dialog.component';

type FormCoach = { nom: string; prenom: string; tel: string; email: string; ecole: number };

/** Téléphone affiché : vide ou valeur de remplissage → « — ». */
export function telephone(t?: string | null): string {
  const v = (t ?? '').trim();
  return !v || /^x[x-]*$/i.test(v) ? '—' : v;
}

/** Paramètres > Coachs (§4.15) : recherche, filtre organisation, tableau, fiche coach. */
@Component({
  selector: 'app-param-coachs',
  imports: [FormsModule, RouterLink, DialogComponent],
  templateUrl: './coachs.component.html',
  styleUrl: './coachs.component.css',
})
export class ParamCoachsComponent implements OnInit {
  private coachService = inject(CoachServiceImpl);
  private ecoleService = inject(EcoleServiceImpl);
  private notify = inject(NotifyService);
  private recherche$ = new Subject<void>();

  readonly telephone = telephone;
  coachs: CoachModel[] = [];
  ecoles: EcoleModel[] = [];
  keyword = '';
  ecole = 0;
  page = 0;
  nbPages = 1;
  total = 0;
  chargement = true;

  fenetre: 'fiche' | 'supprimer' | null = null;
  cible?: CoachModel;
  form: FormCoach = { nom: '', prenom: '', tel: '', email: '', ecole: 0 };
  erreur = '';
  enCours = false;
  /** Identifiants du coach créé, affichés une seule fois. */
  cree?: { username: string; initialPassword: string };

  constructor() {
    this.recherche$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => { this.page = 0; this.charger(); });
  }

  ngOnInit(): void {
    this.ecoleService.findAll().subscribe({ next: r => this.ecoles = r.results ?? [], error: () => this.ecoles = [] });
    this.charger();
  }

  rechercher(): void { this.recherche$.next(); }

  charger(): void {
    this.chargement = true;
    this.coachService.findAllPg(this.page, encodeURIComponent(this.keyword.trim()), this.ecole).subscribe({
      next: r => {
        this.coachs = r.results ?? [];
        this.total = r.totalItems ?? this.coachs.length;
        this.nbPages = Math.max(1, r.totalPages ?? 1);
        this.chargement = false;
      },
      error: e => { this.chargement = false; this.notify.error(e, 'Impossible de charger les coachs.'); },
    });
  }

  allerPage(p: number): void { if (p >= 0 && p < this.nbPages) { this.page = p; this.charger(); } }

  // ---- Fiche ----
  ouvrirFiche(c?: CoachModel): void {
    this.cible = c; this.erreur = ''; this.enCours = false; this.cree = undefined;
    this.form = { nom: c?.nom ?? '', prenom: c?.prenom ?? '', tel: c && telephone(c.tel) !== '—' ? c.tel! : '', email: c?.email ?? '', ecole: this.ecole || (this.ecoles.length === 1 ? this.ecoles[0].id : 0) };
    this.fenetre = 'fiche';
    if (c) {
      this.coachService.findById(c.id).subscribe({ next: r => { if (this.cible?.id === c.id) this.form.ecole = Number(r.results?.ecoleId) || this.form.ecole; }, error: () => {} });
    }
  }

  get ficheValide(): boolean {
    const f = this.form;
    return !!f.nom.trim() && !!f.prenom.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()) && f.ecole > 0;
  }

  enregistrer(): void {
    if (!this.ficheValide) { this.erreur = 'Renseignez le nom, le prénom, un e-mail valide et l’organisation.'; return; }
    if (this.enCours) return;
    this.enCours = true; this.erreur = '';
    const modif = this.cible?.id ?? 0;
    this.coachService.addCoach({ ...this.form, nom: this.form.nom.trim(), prenom: this.form.prenom.trim(), email: this.form.email.trim() }, modif).subscribe({
      next: (r: { data?: { username: string; initialPassword: string } }) => {
        this.enCours = false;
        this.charger();
        if (!modif && r?.data?.initialPassword) { this.cree = r.data; this.notify.success('Coach ajouté.'); return; }
        this.fenetre = null;
        this.notify.success(modif ? 'Fiche du coach enregistrée.' : 'Coach ajouté.');
      },
      error: e => {
        this.enCours = false;
        this.erreur = e?.status === 409
          ? 'Cet e-mail est déjà utilisé par un autre compte. Aucun compte n’a été créé ni modifié.'
          : NotifyService.message(e, 'Enregistrement impossible.');
      },
    });
  }

  // ---- Supprimer / Archiver ----
  ouvrirSuppression(c: CoachModel): void { this.cible = c; this.erreur = ''; this.enCours = false; this.fenetre = 'supprimer'; }

  supprimer(): void {
    const c = this.cible;
    if (!c || this.enCours) return;
    this.enCours = true;
    this.coachService.modifCoach(c.id).subscribe({
      next: () => { this.enCours = false; this.fenetre = null; this.notify.success(`${c.nom} ${c.prenom} supprimé.`); this.charger(); },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Suppression impossible : ce coach est peut-être encore affecté à des groupes. Archivez-le plutôt.'); },
    });
  }

  archiver(): void {
    const c = this.cible;
    if (!c || this.enCours) return;
    this.enCours = true;
    this.coachService.basculerArchive(c.id).subscribe({
      next: async () => {
        this.enCours = false; this.fenetre = null; this.charger();
        if (await this.notify.successUndo('Coach archivé : il n’apparaît plus dans les nouveaux projets.')) {
          this.coachService.basculerArchive(c.id).subscribe({
            next: () => { this.notify.success(`${c.nom} ${c.prenom} est rétabli.`); this.charger(); },
            error: e => this.notify.error(e, 'Impossible de rétablir ce coach.'),
          });
        }
      },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Archivage impossible.'); },
    });
  }

  fermer(): void { if (!this.enCours) this.fenetre = null; }
}
