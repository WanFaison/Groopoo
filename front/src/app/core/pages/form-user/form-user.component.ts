import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { FootComponent } from '../../components/foot/foot.component';
import { HttpClient } from '@angular/common/http';
import { RestResponse } from '../../models/rest.response';
import { ApiService } from '../../services/api.service';
import { EcoleModel } from '../../models/ecole.model';
import { EcoleServiceImpl } from '../../services/impl/ecole.service.impl';
import { LogUser } from '../../models/user.model';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';

@Component({
    selector: 'app-form-user',
    imports: [FootComponent, CommonModule, FormsModule, ReactiveFormsModule, RouterLink],
    templateUrl: './form-user.component.html',
    styleUrl: './form-user.component.css'
})
export class FormUserComponent implements OnInit{
  profileForm:FormGroup;
  ecoleResponse?:RestResponse<EcoleModel[]>;
  addReturnResponse:any;
  createdCredentials?: { username: string; initialPassword: string };
  saving = false;
  profiles:number = 0;
  error:boolean = false;
  errorMessage = '';
  op2:boolean = false;
  user?:LogUser
  constructor(private router:Router, private http:HttpClient, private authService:AuthServiceImpl, private formBuilder: FormBuilder, private apiService:ApiService, private ecoleService:EcoleServiceImpl) 
  {
    this.profileForm = this.formBuilder.group({
      nom: ['', [Validators.required]],
      prenom: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      ecole: [[]],
      profil: ['', Validators.required]
    });
  }
  
  ngOnInit(): void { 
    this.user = this.authService.getUser()
    if(this.user?.role != 'ROLE_ADMIN'){
      this.router.navigate(['/app/not-found'])
    }

    this.ecoleService.findAll().subscribe(data=>this.ecoleResponse = data); 
    this.profileForm.valueChanges.subscribe(value => {
      const profil = this.profileForm.get('profil')?.value;
      this.op2 = profil === "ECOLE_ADMIN" || profil === "COACH";
    });
    
  }

  get nomControl() {
    return this.profileForm.get('nom');
  }
  get prenomControl() {
    return this.profileForm.get('prenom');
  }
  get emailControl() {
    return this.profileForm.get('email');
  }
  get ecoleId(): any[] {
    return this.profileForm.get('ecole')?.value || [];
  }

  onSubmit() {
    if (this.saving || this.profileForm.invalid || (this.op2 && !this.ecoleId.length)) {
      this.profileForm.markAllAsTouched();
      return;
    }
    this.saving = true;
    this.error = false;
    this.errorMessage = '';
    this.apiService.sendNewUserToBack(this.profileForm.value).subscribe({
      next: response => {
        this.createdCredentials = response.data;
        this.saving = false;
        this.profileForm.reset({ nom: '', prenom: '', email: '', ecole: [], profil: '' });
        this.clearData();
      },
      error: error => {
        this.saving = false;
        this.error = true;
        const message = error.error?.error || error.error?.message;
        this.errorMessage = typeof message === 'string' ? message :
          error.status === 0 ? 'Impossible de joindre le serveur. Vérifie que le backend est démarré.' :
          'Impossible de créer cet utilisateur. Réessaie dans quelques instants.';
      }
    });
  }

  clearData(){
    if (typeof window !== 'undefined' && localStorage){
      localStorage.removeItem('profileForm');
    }
  }
}
