import { Component, HostListener, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, catchError, debounceTime, finalize, of } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import * as XLSX from 'xlsx';
import { NotifyService } from '../../services/notify.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { PermissionServiceImpl } from '../../services/impl/permission.service.impl';
import { UserModel } from '../../models/user.model';
import { EcoleModel } from '../../models/ecole.model';
import { ROLES_STANDARD, estRolePerso, exigeEcole, libelleRole } from '../../models/roles';
import { ImportedCredentials, ImportedUser, parseUserWorkbook, userProfileLabel } from '../../import/user-import';
import { DialogComponent } from '../../ui/dialog/dialog.component';

type Fiche = { id: number; username: string; nom: string; prenom: string; email: string; telephone: string; role: string; ecoles: number[] };
type Fenetre = 'fiche' | 'mdp' | 'archiver' | 'supprimer' | 'import' | null;

/** Utilisateurs (§4.16) : comptes actifs ou archivés, fiche, mot de passe, exceptions. */
@Component({
  selector: 'app-utilisateurs',
  imports: [FormsModule, RouterLink, DialogComponent],
  templateUrl: './utilisateurs.component.html',
  styleUrl: './utilisateurs.component.css',
})
export class UtilisateursComponent implements OnInit {
  private auth = inject(AuthServiceImpl);
  private users = inject(UserServiceImpl);
  private ecoleService = inject(EcoleServiceImpl);
  private permissions = inject(PermissionServiceImpl);
  private notify = inject(NotifyService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private recherche$ = new Subject<void>();

  vue: 'actifs' | 'archives' = 'actifs';
  keyword = '';
  ecole = 0;
  role = '';
  liste: UserModel[] = [];
  page = 0;
  nbPages = 1;
  total = 0;
  chargement = true;
  ecoles: EcoleModel[] = [];
  /** Rôles personnalisés (libellés et champ Profil). */
  persos: { role: string; libelle: string }[] = [];
  menu = 0;
  moi = 0;

  fenetre: Fenetre = null;
  cible?: UserModel;
  fiche?: Fiche;
  ficheChargement = false;
  erreur = '';
  enCours = false;
  /** Identifiants affichés une seule fois (création ou réinitialisation). */
  identifiants?: { username: string; initialPassword: string; email?: string };

  // Import Excel
  importLignes: ImportedUser[] = [];
  importFichier = '';
  importLecture = false;
  importCredentials: ImportedCredentials[] = [];
  readonly profilImport = userProfileLabel;

  readonly rolesStandard = ROLES_STANDARD;
  /** Administrateur de la plateforme ; sinon Responsable d'école (comptes coach et visiteur de son organisation). */
  estAdmin = true;
  /** Profils du champ « Profil » : tous pour l'administrateur, coach et visiteur pour un responsable. */
  get rolesFiche() { return this.estAdmin ? ROLES_STANDARD : ROLES_STANDARD.filter(r => r.code === 'ROLE_COACH' || r.code === 'ROLE_VISITEUR'); }
  get profils(): { code: string; libelle: string }[] {
    return [...this.rolesFiche.map(r => ({ code: r.code, libelle: r.libelle })), ...(this.estAdmin ? this.persos.map(p => ({ code: p.role, libelle: p.libelle })) : [])];
  }
  libelle(code?: string | null): string { return libelleRole(code, this.persos); }
  get ficheValide(): boolean {
    const f = this.fiche;
    return !!f && !!f.nom.trim() && !!f.prenom.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()) && !!f.role
      && (!exigeEcole(f.role) || f.ecoles.length > 0);
  }
  get raisonFiche(): string {
    const f = this.fiche;
    if (!f) return '';
    if (!f.nom.trim() || !f.prenom.trim()) return 'Saisissez le nom et le prénom.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return 'Saisissez un e-mail valide.';
    if (exigeEcole(f.role) && !f.ecoles.length) return 'Cochez au moins une école pour ce profil.';
    return '';
  }

  constructor() {
    this.recherche$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => { this.page = 0; this.charger(); });
  }

  ngOnInit(): void {
    const u = this.auth.getUser();
    if (u?.role !== 'ROLE_ADMIN' && u?.role !== 'ROLE_ECOLE_ADMIN') { void this.router.navigate(['/app/not-found']); return; }
    this.estAdmin = u.role === 'ROLE_ADMIN';
    this.moi = u.id;
    this.role = this.route.snapshot.queryParamMap.get('profil') ?? '';
    this.ecoleService.findAll().subscribe({ next: r => this.ecoles = r.results ?? [], error: () => this.ecoles = [] });
    if (this.estAdmin) this.permissions.roles().pipe(catchError(() => of({ results: [] }))).subscribe(r =>
      this.persos = (r.results ?? []).filter(x => x.perso).map(x => ({ role: x.role, libelle: x.libelle })));
    this.charger();
  }

  // ---- Liste ----
  rechercher(): void { this.recherche$.next(); }
  changerVue(v: 'actifs' | 'archives'): void { if (this.vue !== v) { this.vue = v; this.page = 0; this.charger(); } }

  charger(): void {
    this.chargement = true;
    const kw = encodeURIComponent(this.keyword.trim());
    const req = this.vue === 'archives'
      ? this.users.findAllArchived(this.page, kw, this.ecole, this.role)
      : this.users.findAllPg(this.page, kw, this.ecole, this.role);
    req.subscribe({
      next: r => { this.liste = r.results ?? []; this.total = r.totalItems ?? 0; this.nbPages = Math.max(1, r.totalPages ?? 1); this.chargement = false; },
      error: e => { this.chargement = false; this.notify.error(e, 'Impossible de charger les utilisateurs.'); },
    });
  }
  allerPage(p: number): void { if (p >= 0 && p < this.nbPages) { this.page = p; this.charger(); } }
  effacerFiltres(): void { this.keyword = ''; this.ecole = 0; this.role = ''; this.page = 0; this.charger(); }

  initiales(u: UserModel): string {
    return (u.noms || u.username || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(m => m[0]).join('').toUpperCase();
  }

  basculerMenu(id: number, e: Event): void { e.stopPropagation(); this.menu = this.menu === id ? 0 : id; }
  @HostListener('document:click') @HostListener('document:keydown.escape') fermerMenu(): void { this.menu = 0; }

  // ---- Fiche (ajout / modification) ----
  ajouter(): void {
    this.cible = undefined; this.erreur = ''; this.enCours = false; this.identifiants = undefined;
    this.fiche = { id: 0, username: '', nom: '', prenom: '', email: '', telephone: '', role: 'ROLE_COACH', ecoles: this.ecoles.length === 1 ? [this.ecoles[0].id] : [] };
    this.fenetre = 'fiche';
  }

  modifier(u: UserModel): void {
    this.menu = 0; this.cible = u; this.erreur = ''; this.enCours = false; this.identifiants = undefined;
    this.fiche = undefined; this.ficheChargement = true; this.fenetre = 'fiche';
    this.users.findDetails(u.id).pipe(finalize(() => this.ficheChargement = false)).subscribe({
      next: ({ results: d }) => this.fiche = {
        id: d.id, username: d.username, nom: d.nom ?? '', prenom: d.prenom ?? '', email: d.email ?? '',
        telephone: d.telephone ?? '', role: d.role ?? 'ROLE_VISITEUR', ecoles: [...d.ecoles],
      },
      error: () => this.erreur = 'Impossible de charger cet utilisateur.',
    });
  }

  cocherEcole(id: number, coche: boolean): void {
    if (!this.fiche) return;
    this.fiche.ecoles = coche ? [...new Set([...this.fiche.ecoles, id])] : this.fiche.ecoles.filter(e => e !== id);
  }

  enregistrer(): void {
    const f = this.fiche;
    if (!f || this.enCours) return;
    if (!this.ficheValide) { this.erreur = this.raisonFiche; return; }
    this.enCours = true; this.erreur = '';
    const base = { nom: f.nom.trim(), prenom: f.prenom.trim(), email: f.email.trim(), telephone: f.telephone.trim() };
    const echec = (e: any) => {
      this.enCours = false;
      this.erreur = e?.status === 409 ? 'Cet e-mail est déjà utilisé par un autre compte. Rien n’a été enregistré.' : NotifyService.message(e, 'Enregistrement impossible.');
    };
    if (f.id) {
      this.users.updateUser({ id: f.id, ...base, ecoles: f.ecoles, ...(this.estAdmin ? { profil: f.role } : {}) }).subscribe({
        next: () => { this.enCours = false; this.fenetre = null; this.notify.success('Utilisateur modifié.'); this.charger(); },
        error: echec,
      });
      return;
    }
    const profil = estRolePerso(f.role) ? f.role : (ROLES_STANDARD.find(r => r.code === f.role)?.profil ?? 'VISITEUR');
    this.users.addUser({ ...base, profil, ecole: f.ecoles }).subscribe({
      next: r => { this.enCours = false; this.identifiants = r.data; this.notify.success('Utilisateur ajouté.'); this.charger(); },
      error: echec,
    });
  }

  // ---- Menu ⋯ ----
  ouvrir(f: Exclude<Fenetre, 'fiche' | 'import' | null>, u: UserModel): void {
    this.menu = 0; this.cible = u; this.erreur = ''; this.enCours = false; this.identifiants = undefined; this.fenetre = f;
  }

  reinitialiser(): void {
    const u = this.cible;
    if (!u || this.enCours) return;
    this.enCours = true; this.erreur = '';
    this.users.resetPassword(u.id).pipe(finalize(() => this.enCours = false)).subscribe({
      next: r => this.identifiants = r.data,
      error: e => this.erreur = NotifyService.message(e, 'Impossible de réinitialiser ce mot de passe.'),
    });
  }

  droits(u: UserModel): void {
    this.menu = 0;
    void this.router.navigate(['/app/utilisateurs/roles'], { queryParams: { user: u.id } });
  }

  /** Archiver un compte actif, ou réactiver un compte archivé (même action côté serveur). */
  basculerArchive(): void {
    const u = this.cible;
    if (!u || this.enCours) return;
    const archiver = this.vue === 'actifs';
    this.enCours = true;
    this.users.modifUser(u.id, 0).subscribe({
      next: async () => {
        this.enCours = false; this.fenetre = null; this.charger();
        if (!archiver) { this.notify.success(`Compte de ${u.noms || u.username} réactivé.`); return; }
        if (await this.notify.successUndo(`Compte de ${u.noms || u.username} archivé : il ne peut plus se connecter.`)) {
          this.users.modifUser(u.id, 0).subscribe({ next: () => this.charger(), error: e => this.notify.error(e, 'Impossible de réactiver ce compte.') });
        }
      },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Action impossible.'); },
    });
  }

  supprimer(): void {
    const u = this.cible;
    if (!u || this.enCours) return;
    this.enCours = true;
    this.users.modifUser(u.id, 1).subscribe({
      next: () => { this.enCours = false; this.fenetre = null; this.notify.success('Compte supprimé.'); this.charger(); },
      error: e => { this.enCours = false; this.erreur = NotifyService.message(e, 'Suppression impossible : ce compte est peut-être encore utilisé (coach de groupes). Gardez-le archivé.'); },
    });
  }

  copier(): void {
    const i = this.identifiants;
    if (!i) return;
    void navigator.clipboard?.writeText(`Identifiant : ${i.username}\nMot de passe : ${i.initialPassword}`).then(() => this.notify.success('Identifiants copiés.'));
  }

  fermer(): void { if (!this.enCours) { this.fenetre = null; this.identifiants = undefined; } }

  // ---- Import Excel ----
  ouvrirImport(): void { this.importLignes = []; this.importFichier = ''; this.erreur = ''; this.fenetre = 'import'; }

  telechargerModele(): void {
    if (!this.estAdmin) { XLSX.writeFile(this.modeleResponsable(), 'Groopoo_modele_coachs.xlsx'); return; }
    this.users.getImportTemplate().subscribe({
      next: f => this.telecharger(f, 'Groopoo_modele_utilisateurs.xlsx'),
      error: e => this.notify.error(e, 'Impossible de télécharger le modèle.'),
    });
  }

  /** Modèle du responsable : coachs et visiteurs de ses organisations (préparé ici, sans appel au serveur). */
  private modeleResponsable(): XLSX.WorkBook {
    const book = XLSX.utils.book_new();
    const data = XLSX.utils.aoa_to_sheet([['Nom', 'Prénom', 'Email', 'Profil', 'Organisations (facultatif)', 'Téléphone (facultatif)'], ['DIOP', 'Awa', 'awa.diop@exemple.sn', 'Coach', '', '']]);
    data['!cols'] = [{ wch: 18 }, { wch: 20 }, { wch: 30 }, { wch: 12 }, { wch: 26 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(book, data, 'Utilisateurs');
    const orgs = XLSX.utils.aoa_to_sheet([['N°', 'Organisation'], ...this.ecoles.map(e => [e.id, e.libelle])]);
    orgs['!cols'] = [{ wch: 8 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(book, orgs, 'Organisations');
    const aide = XLSX.utils.aoa_to_sheet([
      ['Importer des coachs et des visiteurs'], [''],
      ['Une ligne par compte, sur la feuille « Utilisateurs ». Remplacez la ligne d’exemple.'],
      ['Profil : Coach ou Visiteur.'],
      ['Organisations : laissez vide pour votre organisation. Si vous en gérez plusieurs, indiquez le N° de la feuille « Organisations » (plusieurs : 6;7).'],
      ['Chaque compte reçoit un identifiant et un mot de passe initial, à télécharger après l’import.'],
      ['Une seule erreur bloque tout le fichier : aucun compte n’est créé tant qu’il reste une erreur. 200 comptes maximum.'],
    ]);
    aide['!cols'] = [{ wch: 110 }];
    XLSX.utils.book_append_sheet(book, aide, 'Instructions');
    return book;
  }

  lireFichier(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || this.importLecture) return;
    this.erreur = ''; this.importLignes = [];
    if (file.size > 10 * 1024 * 1024) { this.erreur = 'Le fichier ne doit pas dépasser 10 Mo.'; input.value = ''; return; }
    this.importLecture = true;
    const reader = new FileReader();
    reader.onload = () => {
      try { this.importLignes = parseUserWorkbook(XLSX.read(reader.result, { type: 'array' }), { orgFacultative: !this.estAdmin }); this.importFichier = file.name; }
      catch (e) { this.erreur = e instanceof Error ? e.message : 'Fichier Excel illisible.'; }
      finally { this.importLecture = false; input.value = ''; }
    };
    reader.onerror = () => { this.importLecture = false; input.value = ''; this.erreur = 'Impossible de lire le fichier.'; };
    reader.readAsArrayBuffer(file);
  }

  importer(): void {
    if (this.enCours || !this.importLignes.length) return;
    this.enCours = true; this.erreur = '';
    this.users.importUsers(this.importLignes).pipe(finalize(() => this.enCours = false)).subscribe({
      next: r => {
        this.importCredentials = [...this.importCredentials, ...r.data];
        this.notify.success(`${r.data.length} utilisateur(s) créé(s). Téléchargez leurs identifiants.`);
        this.importLignes = []; this.importFichier = ''; this.charger();
      },
      error: e => this.erreur = NotifyService.message(e, 'Le serveur a interrompu l’import. Aucun compte n’a été créé.'),
    });
  }

  telechargerIdentifiants(): void {
    if (!this.importCredentials.length) return;
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Nom', 'Prénom', 'Email', 'Profil', 'Identifiant', 'Mot de passe initial'],
      ...this.importCredentials.map(u => [u.nom, u.prenom, u.email, userProfileLabel(u.profil), u.username, u.initialPassword]),
    ]);
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Identifiants');
    XLSX.writeFile(book, 'Groopoo_identifiants_utilisateurs.xlsx');
  }

  private telecharger(f: Blob, nom: string): void {
    const url = URL.createObjectURL(f); const a = document.createElement('a');
    a.href = url; a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
