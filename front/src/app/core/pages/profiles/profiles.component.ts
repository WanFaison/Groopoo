import { NotifyService } from '../../services/notify.service';
import * as XLSX from 'xlsx';
import { finalize } from 'rxjs';
import { ImportedUser, ImportedCredentials, parseUserWorkbook, userProfileLabel } from '../../import/user-import';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { FootComponent } from '../../components/foot/foot.component';
import { UserServiceImpl } from '../../services/impl/user.service.impl';
import { RestResponse } from '../../models/rest.response';
import { LogUser, UserModel } from '../../models/user.model';
import { EcoleModel } from '../../models/ecole.model';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { PaginatorService } from '../../services/pagination.service';

@Component({
    selector: 'app-profiles',
    imports: [FormsModule, CommonModule, RouterLink, RouterLinkActive],
    templateUrl: './profiles.component.html',
    styleUrl: './profiles.component.css'
})
export class ProfilesComponent implements OnInit{
  private notify = inject(NotifyService);
  resetTarget?: UserModel;
  resetBusy = false;
  resetError = '';
  resetResult?: {username: string; email: string; initialPassword: string};
  get canResetPasswords(): boolean { return this.authService.getUser()?.role === 'ROLE_ADMIN'; }
  openPasswordReset(user: UserModel): void {
    if (this.resetBusy || !this.canResetPasswords) return;
    this.resetTarget = user; this.resetResult = undefined; this.resetError = '';
  }
  closePasswordReset(): void {
    if (this.resetBusy) return;
    this.resetTarget = undefined; this.resetResult = undefined; this.resetError = '';
  }
  resetPassword(): void {
    if (!this.resetTarget || !this.canResetPasswords || this.resetBusy || this.resetResult) return;
    this.resetBusy = true; this.resetError = '';
    this.userService.resetPassword(this.resetTarget.id).pipe(finalize(() => this.resetBusy = false)).subscribe({
      next: response => this.resetResult = response.data,
      error: error => this.resetError = error.error?.error || error.error?.message || 'Impossible de réinitialiser ce mot de passe.'
    });
  }
  downloadResetCredentials(): void {
    if (!this.resetResult) return;
    const {username, email, initialPassword} = this.resetResult;
    this.downloadBlob(new Blob([`Identifiant : ${username}\nEmail : ${email}\nNouveau mot de passe : ${initialPassword}\n`], {type: 'text/plain;charset=utf-8'}), 'Groopoo_identifiants_reinitialises.txt');
  }
  // ---- Modification d'un utilisateur (identité et organisations) ----
  editForm?: {id: number; username: string; role: string | null; nom: string; prenom: string; email: string; telephone: string; ecoles: number[]};
  editLoading = false;
  editSaving = false;
  editError = '';
  editSuccess = '';
  openEdit(user: UserModel): void {
    if (this.editSaving) return;
    this.editForm = undefined; this.editError = ''; this.editSuccess = ''; this.editLoading = true;
    this.userService.findDetails(user.id).pipe(finalize(() => this.editLoading = false)).subscribe({
      next: ({results: u}) => this.editForm = {id: u.id, username: u.username, role: u.role, nom: u.nom ?? '', prenom: u.prenom ?? '',
        email: u.email ?? '', telephone: u.telephone ?? '', ecoles: [...u.ecoles]},
      error: () => this.editError = 'Impossible de charger cet utilisateur.'
    });
  }
  toggleEditEcole(id: number, checked: boolean): void {
    if (!this.editForm) return;
    this.editForm.ecoles = checked ? [...new Set([...this.editForm.ecoles, id])] : this.editForm.ecoles.filter(e => e !== id);
    this.editSuccess = '';
  }
  get editNeedsSchool(): boolean {
    return this.editForm?.role === 'ROLE_COACH' || this.editForm?.role === 'ROLE_ECOLE_ADMIN';
  }
  saveEdit(): void {
    const form = this.editForm;
    if (!form || this.editSaving) return;
    if (!form.nom.trim() || !form.prenom.trim() || !form.email.trim()) { this.editError = 'Nom, prénom et email sont obligatoires.'; return; }
    if (this.editNeedsSchool && !form.ecoles.length) { this.editError = 'Sélectionnez au moins une organisation pour ce profil.'; return; }
    this.editSaving = true; this.editError = ''; this.editSuccess = '';
    const {id, nom, prenom, email, telephone, ecoles} = form;
    this.userService.updateUser({id, nom, prenom, email, telephone, ecoles}).pipe(finalize(() => this.editSaving = false)).subscribe({
      next: () => { this.editSuccess = 'Modifications enregistrées.'; this.filter(this.userResponse?.currentPage ?? 0, this.keyword, this.ecole, this.role); },
      error: error => this.editError = error.status === 409
        ? 'Cet email est déjà utilisé par un autre compte. Rien n’a été modifié.'
        : (error.error?.error || error.error?.message || 'Enregistrement impossible.')
    });
  }

  importOpen = false;
  importRows: ImportedUser[] = [];
  importedCredentials: ImportedCredentials[] = [];
  importError = '';
  importSuccess = '';
  importFileName = '';
  importReading = false;
  importSaving = false;
  templateLoading = false;
  profileLabel = userProfileLabel;
  userResponse?: RestResponse<UserModel[]>;
  ecoleResponse?:RestResponse<EcoleModel[]>;
  keyword:string = '';
  ecole:number = 0;
  role:string = '';
  userId:number = 0;
  constructor(private router:Router, private paginatorService:PaginatorService, private http:HttpClient, private authService:AuthServiceImpl, private userService:UserServiceImpl, private ecoleService:EcoleServiceImpl){}

  ngOnInit(): void {
    this.ecoleService.findAll().subscribe(data=>this.ecoleResponse = data)
    this.filter();
  }

  downloadUserTemplate(): void {
    if (this.templateLoading) return;
    this.templateLoading = true; this.importError = '';
    this.userService.getImportTemplate().pipe(finalize(() => this.templateLoading = false)).subscribe({
      next: file => this.downloadBlob(file, 'Groopoo_modele_utilisateurs.xlsx'),
      error: () => this.importError = 'Impossible de télécharger le modèle.'
    });
  }
  readUserFile(event: Event): void {
    if (this.importSaving || this.importReading) return;
    const input = event.target as HTMLInputElement; const file = input.files?.[0];
    if (!file) return;
    this.importError = ''; this.importSuccess = ''; this.importRows = []; this.importFileName = '';
    if (file.size > 10 * 1024 * 1024) { this.importError = 'Le fichier ne doit pas dépasser 10 Mo.'; input.value = ''; return; }
    this.importReading = true;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const book = XLSX.read(reader.result, {type: 'array'});
        this.importRows = parseUserWorkbook(book); this.importFileName = file.name;
      } catch (error) { this.importError = error instanceof Error ? error.message : 'Fichier Excel illisible.'; }
      finally { this.importReading = false; input.value = ''; }
    };
    reader.onerror = () => { this.importReading = false; input.value = ''; this.importError = 'Impossible de lire le fichier.'; };
    reader.readAsArrayBuffer(file);
  }
  importUsers(): void {
    if (this.importSaving || this.importReading || !this.importRows.length) return;
    this.importSaving = true; this.importError = ''; this.importSuccess = '';
    this.userService.importUsers(this.importRows).pipe(finalize(() => this.importSaving = false)).subscribe({
      next: response => {
        this.importedCredentials = [...this.importedCredentials, ...response.data];
        this.importSuccess = response.data.length + ' utilisateur(s) créé(s). Téléchargez leurs identifiants.';
        this.importRows = []; this.importFileName = ''; this.refresh();
        this.ecoleService.findAll().subscribe({next: data => this.ecoleResponse = data,
          error: () => this.importError = 'Les utilisateurs ont été créés. Rechargez la page pour actualiser la liste des organisations.'});
      },
      error: error => this.importError = this.importFailure(error)
    });
  }
  /** Message lisible, y compris quand le serveur renvoie une page d'erreur PHP au lieu de JSON. */
  private importFailure(error: any): string {
    const message = error?.error?.error ?? error?.error?.message;
    if (typeof message === 'string' && message) return message;
    if (error?.status === 0) return 'Le serveur est injoignable. Aucun compte n’a été créé.';
    return 'Le serveur a interrompu l’import (délai dépassé ou erreur interne). Aucun compte n’a été créé. Réessayez, ou importez le fichier en plusieurs parties.';
  }
    downloadCredentials(): void {
    if (!this.importedCredentials.length) return;
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Nom','Prénom','Email','Profil','Identifiant','Mot de passe initial'],
      ...this.importedCredentials.map(user => [user.nom, user.prenom, user.email, userProfileLabel(user.profil), user.username, user.initialPassword])
    ]);
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Identifiants');
    XLSX.writeFile(book, 'Groopoo_identifiants_utilisateurs.xlsx');
  }
  private downloadBlob(file: Blob, filename: string): void {
    const url = URL.createObjectURL(file); const link = document.createElement('a');
    link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url);
  }

  saveUtilisateur(value: any) {
    localStorage.setItem('utilisateurId', value);
  }

  archiveUser(user:number=0, motif:number =0){
    if(motif == 0){
      this.userService.modifUser(user).subscribe(
        response=>{
              this.reloadPage(); 
            },        
        error => {
              this.notify.error(error);
            })
    }else{
      this.userService.modifUser(user, motif).subscribe(
        response=>{
              this.reloadPage(); 
            },        
        error => {
              this.notify.error(error);
            })
    }
  }


  refresh(page:number=0,keyword:string="", ecole:number =0, role:string=''){
    this.userService.findAllPg(page,keyword, ecole, role).subscribe(data=>this.userResponse=data);
  }
  paginate(page:number){
    this.refresh(page)
  }
  filter(page:number=0, keyword:string=this.keyword, ecole:number=0, role:string=''){
    this.refresh(page,keyword, ecole, role)
  }

  getPageRange(currentPage:any, totalPages:any): number[] {
    return this.paginatorService.getPageRange(currentPage, totalPages)
  }

  reloadPage() {
    return this.paginatorService.reloadPage();
  }

}
