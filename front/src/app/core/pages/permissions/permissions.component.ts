import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { PermissionDef, RolePermissions, UserPermissions } from '../../models/permission.model';
import { RestResponse } from '../../models/rest.response';
import { UserModel } from '../../models/user.model';
import { PaginatorService } from '../../services/pagination.service';
import { PermissionServiceImpl } from '../../services/impl/permission.service.impl';
import { UserServiceImpl } from '../../services/impl/user.service.impl';

const ROLE_LABELS: Record<string, string> = {
  ROLE_ADMIN: 'Administrateur',
  ROLE_ECOLE_ADMIN: 'Responsable d’école',
  ROLE_COACH: 'Coach',
  ROLE_VISITEUR: 'Visiteur',
};

@Component({
  selector: 'app-permissions',
  imports: [CommonModule, FormsModule],
  templateUrl: './permissions.component.html',
  styleUrl: './permissions.component.css'
})
export class PermissionsComponent implements OnInit {
  /** « Par rôle » (tous les comptes d'un rôle) ou « Par utilisateur » (exceptions). */
  vue: 'role' | 'user' = 'role';
  roles: RolePermissions[] = [];
  selectedRole?: RolePermissions;
  roleChecked = new Set<string>();
  roleSaving = false;
  roleError = '';
  roleSuccess = '';

  catalogue: PermissionDef[] = [];
  groupes: {nom: string, permissions: PermissionDef[]}[] = [];
  defaults: Record<string, string[]> = {};

  userResponse?: RestResponse<UserModel[]>;
  keyword = '';
  role = '';

  selected?: UserPermissions;
  checked = new Set<string>();
  loading = false;
  saving = false;
  error = '';
  success = '';

  constructor(private permissionService: PermissionServiceImpl, private userService: UserServiceImpl, private paginatorService: PaginatorService) {}

  ngOnInit(): void {
    this.loadRoles();
    this.loadCatalogue();
    this.search();
  }

  private loadCatalogue(): void {
    this.permissionService.catalogue().subscribe({
      next: data => {
        this.catalogue = data.results.permissions;
        this.defaults = data.results.defaults;
        const noms = [...new Set(this.catalogue.map(p => p.groupe))];
        this.groupes = noms.map(nom => ({nom, permissions: this.catalogue.filter(p => p.groupe === nom)}));
      },
      error: () => this.error = 'Impossible de charger la liste des fonctionnalités.'
    });
  }

  // ---- Par rôle ----
  loadRoles(): void {
    this.permissionService.roles().subscribe({
      next: data => {
        this.roles = data.results;
        const current = this.roles.find(r => r.role === this.selectedRole?.role) ?? this.roles.find(r => r.role === 'ROLE_COACH') ?? this.roles[0];
        if (current) this.selectRole(current);
      },
      error: () => this.roleError = 'Impossible de charger les droits des rôles.'
    });
  }

  selectRole(role: RolePermissions): void {
    if (this.roleSaving) return;
    this.selectedRole = role;
    this.roleChecked = new Set(role.permissions);
    this.roleError = ''; this.roleSuccess = '';
  }

  toggleRole(code: string, value: boolean): void {
    value ? this.roleChecked.add(code) : this.roleChecked.delete(code);
    this.roleSuccess = '';
  }

  setAllRole(value: boolean): void {
    this.roleChecked = new Set(value ? this.catalogue.map(p => p.code) : []);
    this.roleSuccess = '';
  }

  /** Différence avec les droits d'origine du rôle. */
  ecartRole(code: string): 'ajout' | 'retrait' | null {
    const origine = (this.selectedRole?.origine ?? []).includes(code);
    if (this.roleChecked.has(code) === origine) return null;
    return origine ? 'retrait' : 'ajout';
  }

  get roleModifie(): boolean {
    const initial = this.selectedRole?.permissions ?? [];
    return initial.length !== this.roleChecked.size || initial.some(c => !this.roleChecked.has(c));
  }

  saveRole(): void {
    if (!this.selectedRole || this.roleSaving) return;
    this.submitRole(this.catalogue.map(p => p.code).filter(c => this.roleChecked.has(c)), 'Droits du rôle enregistrés.');
  }

  resetRole(): void {
    if (!this.selectedRole || this.roleSaving) return;
    this.submitRole(null, 'Droits d’origine du rôle rétablis.');
  }

  private submitRole(codes: string[] | null, message: string): void {
    const role = this.selectedRole!;
    this.roleSaving = true; this.roleError = ''; this.roleSuccess = '';
    this.permissionService.saveRole(role.role, codes).pipe(finalize(() => this.roleSaving = false)).subscribe({
      next: response => {
        const updated = { ...response.data, exceptions: role.exceptions };
        this.roles = this.roles.map(r => r.role === updated.role ? updated : r);
        this.selectedRole = updated;
        this.roleChecked = new Set(updated.permissions);
        this.roleSuccess = message + ' Ils s’appliquent immédiatement côté serveur ; les menus se mettent à jour à la prochaine connexion.';
        this.loadCatalogue();
      },
      error: error => this.roleError = error.error?.error || error.error?.message || 'Enregistrement impossible.'
    });
  }

  roleLabel(role: string | null | undefined): string {
    return ROLE_LABELS[role ?? ''] ?? (role || 'Sans rôle');
  }

  search(page = 0): void {
    this.userService.findAllPg(page, this.keyword.trim(), 0, this.role).subscribe(data => this.userResponse = data);
  }

  pages(): number[] {
    return this.paginatorService.getPageRange(this.userResponse?.currentPage, this.userResponse?.totalPages);
  }

  select(user: UserModel): void {
    if (this.saving || this.selected?.id === user.id) return;
    this.loading = true; this.error = ''; this.success = '';
    this.permissionService.findForUser(user.id).pipe(finalize(() => this.loading = false)).subscribe({
      next: data => this.load(data.results),
      error: () => this.error = 'Impossible de charger les permissions de cet utilisateur.'
    });
  }

  private load(user: UserPermissions): void {
    this.selected = user;
    this.checked = new Set(user.permissions);
  }

  toggle(code: string, value: boolean): void {
    value ? this.checked.add(code) : this.checked.delete(code);
    this.success = '';
  }

  setAll(value: boolean): void {
    this.checked = new Set(value ? this.catalogue.map(p => p.code) : []);
    this.success = '';
  }

  /** Différence avec les droits par défaut du rôle, pour signaler les ajouts et retraits. */
  ecart(code: string): 'ajout' | 'retrait' | null {
    const parDefaut = (this.defaults[this.selected?.role ?? ''] ?? []).includes(code);
    if (this.checked.has(code) === parDefaut) return null;
    return parDefaut ? 'retrait' : 'ajout';
  }

  get modifie(): boolean {
    if (!this.selected) return false;
    const initial = this.selected.permissions;
    return initial.length !== this.checked.size || initial.some(c => !this.checked.has(c));
  }

  save(): void {
    if (!this.selected || this.selected.admin || this.saving) return;
    const codes = this.catalogue.map(p => p.code).filter(c => this.checked.has(c));
    this.submit(codes, 'Permissions enregistrées.');
  }

  resetToRole(): void {
    if (!this.selected || this.selected.admin || this.saving) return;
    this.submit(null, 'Droits par défaut du rôle rétablis.');
  }

  private submit(codes: string[] | null, message: string): void {
    this.saving = true; this.error = ''; this.success = '';
    this.permissionService.save(this.selected!.id, codes).pipe(finalize(() => this.saving = false)).subscribe({
      next: response => { this.load(response.data); this.success = message + ' Elles s’appliquent immédiatement côté serveur ; l’utilisateur verra ses menus mis à jour à sa prochaine connexion.'; },
      error: error => this.error = error.error?.error || error.error?.message || 'Enregistrement impossible.'
    });
  }
}
