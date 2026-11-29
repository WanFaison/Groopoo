import { Component, HostListener, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '../../services/notify.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { PermissionServiceImpl } from '../../services/impl/permission.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { PermissionDef, RolePermissions, UserPermissions } from '../../models/permission.model';
import { UserModel } from '../../models/user.model';
import { libelleRole } from '../../models/roles';
import { DialogComponent } from '../../ui/dialog/dialog.component';

/** Familles du catalogue, dans l'ordre de la spécification. */
const ORDRE_FAMILLES = ['Projets', 'Groupes', 'Journées', 'Évaluation'];

type Fenetre = 'nouveau' | 'renommer' | 'supprimer' | 'retablir' | null;

/** Rôles & permissions (§4.16, §7.6) : droits par rôle, exceptions par utilisateur, rôles personnalisés. */
@Component({
  selector: 'app-roles',
  imports: [FormsModule, NgTemplateOutlet, RouterLink, DialogComponent],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.css',
})
export class RolesComponent implements OnInit {
  private auth = inject(AuthServiceImpl);
  private permissions = inject(PermissionServiceImpl);
  private users = inject(UserServiceImpl);
  private notify = inject(NotifyService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private recherche$ = new Subject<void>();

  vue: 'role' | 'user' = 'role';
  catalogue: PermissionDef[] = [];
  familles: { nom: string; permissions: PermissionDef[] }[] = [];
  defaults: Record<string, string[]> = {};

  // ---- Par rôle ----
  roles: RolePermissions[] = [];
  role?: RolePermissions;
  coches = new Set<string>();
  /** Rôles créés pendant cette visite (badge « Nouveau »). */
  nouveaux = new Set<string>();
  saving = false;
  menu = '';

  // ---- Par utilisateur ----
  keyword = '';
  resultats: UserModel[] = [];
  compte?: UserPermissions;
  cochesCompte = new Set<string>();
  chargeCompte = false;

  // ---- Fenêtres ----
  fenetre: Fenetre = null;
  cible?: RolePermissions;
  nom = '';
  description = '';
  modele: string | null = null;
  erreur = '';
  enCours = false;
  readonly modeles: { code: string | null; libelle: string }[] = [
    { code: null, libelle: 'Aucun droit' },
    { code: 'ROLE_ECOLE_ADMIN', libelle: 'Responsable d’école' },
    { code: 'ROLE_COACH', libelle: 'Coach' },
    { code: 'ROLE_VISITEUR', libelle: 'Visiteur' },
  ];

  /** Garde « Quitter sans enregistrer ? ». */
  modifsEnAttente(): string | null { return this.roleModifie || this.compteModifie ? 'Des droits modifiés ne sont pas enregistrés' : null; }
  get roleModifie(): boolean {
    const init = this.role?.permissions ?? [];
    return init.length !== this.coches.size || init.some(c => !this.coches.has(c));
  }
  get compteModifie(): boolean {
    const init = this.compte?.permissions ?? [];
    return init.length !== this.cochesCompte.size || init.some(c => !this.cochesCompte.has(c));
  }
  get raisonNouveau(): string { return this.nom.trim() ? '' : 'Saisissez d’abord un nom de rôle.'; }

  constructor() {
    this.recherche$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => this.chercher());
  }

  ngOnInit(): void {
    if (this.auth.getUser()?.role !== 'ROLE_ADMIN') { void this.router.navigate(['/app/not-found']); return; }
    this.chargerCatalogue();
    this.chargerRoles();
    this.chercher();
    const user = Number(this.route.snapshot.queryParamMap.get('user'));
    if (user > 0) { this.vue = 'user'; this.choisirCompte(user); }
  }

  libelle(code?: string | null): string { return libelleRole(code, this.roles); }

  private chargerCatalogue(): void {
    this.permissions.catalogue().subscribe({
      next: r => {
        this.catalogue = r.results.permissions;
        this.defaults = r.results.defaults;
        const noms = [...new Set(this.catalogue.map(p => p.groupe))]
          .sort((a, b) => (ORDRE_FAMILLES.indexOf(a) + 1 || 99) - (ORDRE_FAMILLES.indexOf(b) + 1 || 99));
        this.familles = noms.map(nom => ({ nom, permissions: this.catalogue.filter(p => p.groupe === nom) }));
      },
      error: e => this.notify.error(e, 'Impossible de charger la liste des fonctionnalités.'),
    });
  }

  chargerRoles(selection?: string): void {
    this.permissions.roles().subscribe({
      next: r => {
        this.roles = r.results ?? [];
        const code = selection ?? this.role?.role;
        const choisi = this.roles.find(x => x.role === code) ?? this.roles.find(x => x.role === 'ROLE_COACH') ?? this.roles[0];
        if (choisi) this.choisirRole(choisi, true);
      },
      error: e => this.notify.error(e, 'Impossible de charger les rôles.'),
    });
  }

  // ---- Par rôle ----
  choisirRole(r: RolePermissions, force = false): void {
    if (this.saving || (!force && this.role?.role === r.role)) return;
    this.role = r;
    this.coches = new Set(r.permissions);
    this.menu = '';
  }

  cocher(code: string, v: boolean): void {
    const s = new Set(this.coches); v ? s.add(code) : s.delete(code); this.coches = s;
  }
  toutCocher(v: boolean): void { this.coches = new Set(v ? this.catalogue.map(p => p.code) : []); }

  ecart(code: string): 'ajout' | 'retrait' | null {
    const origine = (this.role?.origine ?? []).includes(code);
    return this.coches.has(code) === origine ? null : origine ? 'retrait' : 'ajout';
  }

  enregistrerRole(): void {
    if (!this.role || this.saving) return;
    this.envoyerRole(this.catalogue.map(p => p.code).filter(c => this.coches.has(c)), `Droits du rôle « ${this.role.libelle} » enregistrés.`);
  }

  retablir(): void {
    if (!this.role || this.saving) return;
    this.fenetre = null;
    this.envoyerRole(null, 'Droits d’origine rétablis.');
  }

  private envoyerRole(codes: string[] | null, message: string): void {
    const r = this.role!;
    this.saving = true;
    this.permissions.saveRole(r.role, codes).pipe(finalize(() => this.saving = false)).subscribe({
      next: res => {
        const maj = { ...r, ...res.data, exceptions: r.exceptions, utilisateurs: r.utilisateurs };
        this.roles = this.roles.map(x => x.role === maj.role ? maj : x);
        this.role = maj;
        this.coches = new Set(maj.permissions);
        this.defaults = { ...this.defaults, [maj.role]: maj.permissions };
        this.notify.success(message + ' Les menus se mettent à jour à la prochaine connexion.');
      },
      error: e => this.notify.error(e, 'Enregistrement impossible.'),
    });
  }

  // ---- Rôles personnalisés ----
  basculerMenu(code: string, e: Event): void { e.stopPropagation(); this.menu = this.menu === code ? '' : code; }
  @HostListener('document:click') @HostListener('document:keydown.escape') fermerMenu(): void { this.menu = ''; }

  ouvrirNouveau(): void {
    this.nom = ''; this.description = ''; this.modele = null; this.erreur = ''; this.enCours = false; this.fenetre = 'nouveau';
  }

  creer(): void {
    if (this.raisonNouveau) { this.erreur = this.raisonNouveau; return; }
    if (this.enCours) return;
    this.enCours = true; this.erreur = '';
    this.permissions.creerRole(this.nom.trim(), this.description.trim(), this.modele).pipe(finalize(() => this.enCours = false)).subscribe({
      next: r => this.apresCreation(r.data),
      error: e => this.erreur = NotifyService.message(e, 'Impossible de créer ce rôle.'),
    });
  }

  dupliquer(r: RolePermissions): void {
    this.menu = '';
    this.permissions.dupliquerRole(r.role).subscribe({
      next: res => this.apresCreation(res.data),
      error: e => this.notify.error(e, 'Impossible de dupliquer ce rôle.'),
    });
  }

  private apresCreation(r: RolePermissions): void {
    this.fenetre = null;
    this.nouveaux = new Set([...this.nouveaux, r.role]);
    this.roles = [...this.roles, r];
    this.vue = 'role';
    this.choisirRole(r, true);
    this.defaults = { ...this.defaults, [r.role]: r.permissions };
    this.notify.success(`Rôle « ${r.libelle} » créé : ajustez ses droits puis enregistrez.`);
  }

  ouvrirRenommer(r: RolePermissions): void {
    this.menu = ''; this.cible = r; this.nom = r.libelle; this.description = r.description ?? '';
    this.erreur = ''; this.enCours = false; this.fenetre = 'renommer';
  }

  renommer(): void {
    const r = this.cible;
    if (!r || this.enCours) return;
    if (!this.nom.trim()) { this.erreur = 'Saisissez un nom de rôle.'; return; }
    this.enCours = true; this.erreur = '';
    this.permissions.modifierRole(r.role, this.nom.trim(), this.description.trim()).pipe(finalize(() => this.enCours = false)).subscribe({
      next: res => {
        const maj = { ...r, libelle: res.data.libelle, description: res.data.description };
        this.roles = this.roles.map(x => x.role === r.role ? maj : x);
        if (this.role?.role === r.role) this.role = { ...this.role, libelle: maj.libelle, description: maj.description };
        this.fenetre = null;
        this.notify.success('Rôle renommé.');
      },
      error: e => this.erreur = NotifyService.message(e, 'Impossible de renommer ce rôle.'),
    });
  }

  ouvrirSuppression(r: RolePermissions): void { this.menu = ''; this.cible = r; this.erreur = ''; this.enCours = false; this.fenetre = 'supprimer'; }

  supprimer(): void {
    const r = this.cible;
    if (!r || this.enCours || r.utilisateurs > 0) return;
    this.enCours = true;
    this.permissions.supprimerRole(r.role).pipe(finalize(() => this.enCours = false)).subscribe({
      next: () => {
        this.fenetre = null;
        this.roles = this.roles.filter(x => x.role !== r.role);
        if (this.role?.role === r.role) this.choisirRole(this.roles.find(x => x.role === 'ROLE_COACH') ?? this.roles[0], true);
        this.notify.success(`Rôle « ${r.libelle} » supprimé.`);
      },
      error: e => this.erreur = NotifyService.message(e, 'Suppression impossible.'),
    });
  }

  voirUtilisateurs(r: RolePermissions): void {
    this.fenetre = null;
    void this.router.navigate(['/app/utilisateurs'], { queryParams: { profil: r.role } });
  }

  // ---- Par utilisateur ----
  rechercher(): void { this.recherche$.next(); }

  chercher(): void {
    this.users.findAllPg(0, encodeURIComponent(this.keyword.trim()), 0, '').subscribe({
      next: r => this.resultats = (r.results ?? []).filter(u => u.roles[0] !== 'ROLE_ADMIN'),
      error: () => this.resultats = [],
    });
  }

  choisirCompte(id: number): void {
    if (this.chargeCompte || this.compte?.id === id) return;
    this.chargeCompte = true;
    this.permissions.findForUser(id).pipe(finalize(() => this.chargeCompte = false)).subscribe({
      next: r => { this.compte = r.results; this.cochesCompte = new Set(r.results.permissions); },
      error: e => this.notify.error(e, 'Impossible de charger les droits de ce compte.'),
    });
  }

  cocherCompte(code: string, v: boolean): void {
    const s = new Set(this.cochesCompte); v ? s.add(code) : s.delete(code); this.cochesCompte = s;
  }
  toutCocherCompte(v: boolean): void { this.cochesCompte = new Set(v ? this.catalogue.map(p => p.code) : []); }

  ecartCompte(code: string): 'ajout' | 'retrait' | null {
    const duRole = (this.defaults[this.compte?.role ?? ''] ?? []).includes(code);
    return this.cochesCompte.has(code) === duRole ? null : duRole ? 'retrait' : 'ajout';
  }

  enregistrerCompte(suivreRole = false): void {
    const c = this.compte;
    if (!c || this.saving) return;
    this.saving = true;
    const codes = suivreRole ? null : this.catalogue.map(p => p.code).filter(x => this.cochesCompte.has(x));
    this.permissions.save(c.id, codes).pipe(finalize(() => this.saving = false)).subscribe({
      next: r => {
        this.compte = r.data; this.cochesCompte = new Set(r.data.permissions);
        this.notify.success(suivreRole ? `${c.noms || c.username} suit de nouveau les droits de son rôle.` : `Droits particuliers de ${c.noms || c.username} enregistrés.`);
        this.chargerRoles();
      },
      error: e => this.notify.error(e, 'Enregistrement impossible.'),
    });
  }

  fermer(): void { if (!this.enCours) this.fenetre = null; }
}
