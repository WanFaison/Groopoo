import { Component, OnInit } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterModule } from '@angular/router';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PublicService } from '../../services/public.service';
import { NotifyService } from '../../services/notify.service';
import { DialogComponent } from '../../ui/dialog/dialog.component';

@Component({
    selector: 'app-login',
    imports: [RouterModule, CommonModule, FormsModule, DialogComponent],
    templateUrl: './login.component.html',
    styleUrl: './login.component.css'
})
export class LoginComponent implements OnInit{
  username: string = '';
  password: string = '';
  showPassword: boolean = false;
  submitting = false;
  errorMessage = '';
  error:boolean = false
  /** Décoché par défaut (maquette) : la session se termine à la fermeture du navigateur. */
  resterConnecte = false;
  // « Mot de passe oublié ? »
  oubliOuvert = false;
  oubliIdentifiant = '';
  oubliErreur = '';
  oubliEnvoi = false;

  constructor(private authService:AuthServiceImpl, private router:Router, private publicApi: PublicService, private notify: NotifyService){}

  ouvrirOubli(): void {
    this.oubliIdentifiant = this.username.trim();
    this.oubliErreur = ''; this.oubliEnvoi = false;
    this.oubliOuvert = true;
  }

  prevenirAdministrateur(): void {
    const id = this.oubliIdentifiant.trim();
    if (!id) { this.oubliErreur = 'Saisissez votre identifiant ou votre e-mail.'; return; }
    if (this.oubliEnvoi) return;
    this.oubliEnvoi = true;
    this.publicApi.motDePasseOublie(id).subscribe({
      next: () => { this.oubliEnvoi = false; this.oubliOuvert = false; this.notify.success('Demande envoyée à l’administrateur.'); },
      error: e => { this.oubliEnvoi = false; this.oubliErreur = NotifyService.message(e, 'Envoi impossible. Réessayez dans quelques instants.'); },
    });
  }

  ngOnInit(): void {
    this.authService.logout()
  }

  togglePswd(): void {
    this.showPassword = !this.showPassword;
  }

  getCurrentYear(): number {
    const today = new Date();
    return today.getFullYear();
  }

  onLogin(): void {
    if (this.submitting) return;
    this.submitting = true;
    this.error = false;
    this.authService.login(this.username, this.password).subscribe(data=>{
      this.submitting = false;
      if(data.status==200){
        localStorage.setItem('jwtToken', data.token);
        this.authService.setToken(data.token)
        this.authService.setUser(data.user)
        this.authService.memoriserSession(this.resterConnecte)
        this.router.navigateByUrl(data.user?.role === 'ROLE_COACH' ? '/app/coach' : '/app')
      }else{
         this.error = true;
         this.errorMessage = 'Nom d’utilisateur ou mot de passe invalide.';
      }
    },
    error => {
      this.submitting = false;
      this.error = true;
      this.errorMessage = error.status === 0
        ? 'Le serveur est injoignable. Réessayez dans quelques instants.'
        : error.status === 401
          ? 'Nom d’utilisateur ou mot de passe invalide.'
          : 'La connexion est momentanément indisponible. Réessayez dans quelques instants.';
    });
  }

}
