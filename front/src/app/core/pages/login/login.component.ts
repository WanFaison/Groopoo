import { Component, OnInit } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterModule } from '@angular/router';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
    selector: 'app-login',
    imports: [RouterModule, CommonModule, FormsModule],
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

  constructor(private authService:AuthServiceImpl, private router:Router){}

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
