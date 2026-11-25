import { NotifyService } from '../../services/notify.service';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { FootComponent } from '../../components/foot/foot.component';
import { HttpClient } from '@angular/common/http';
import { ApiService } from '../../services/api.service';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { LogUser } from '../../models/user.model';
import { ReturnResponse } from '../../models/return.model';
import { RequestResponse } from '../../models/rest.response';

@Component({
    selector: 'app-form-user-update',
    imports: [FootComponent, CommonModule, FormsModule, ReactiveFormsModule, RouterLink],
    templateUrl: './form-user-update.component.html',
    styleUrl: './form-user-update.component.css'
})
export class FormUserUpdateComponent implements OnInit{
  private notify = inject(NotifyService);
  updateForm:FormGroup;
  usrnm:string = ''
  passwd1:string = ''
  passwd2:string = ''
  user?:LogUser;
  errorMsg:string = ''
  error:boolean = false;
  constructor(private router:Router, private formBuilder: FormBuilder, private authService:AuthServiceImpl, private http:HttpClient, private apiService:ApiService){
    this.user = this.authService.getUser();
    this.updateForm = this.formBuilder.group({
      id: this.user.id,
      username: [this.user?.username, Validators.required],
      pswd1: ['', Validators.required],
      pswd2: ['', [Validators.required, Validators.minLength(6)]]
    });
  }

  ngOnInit(): void {
    this.user = this.authService.getUser();
    localStorage.removeItem('updateForm');
    this.updateForm.valueChanges.subscribe(value =>{
      this.usrnm = this.updateForm.get('username')?.value;
      this.passwd1 = this.updateForm.get('pswd1')?.value;
      this.passwd2 = this.updateForm.get('pswd2')?.value;
    })
  }

  onSubmit() {

    if (typeof window !== 'undefined' && localStorage){
      if (this.updateForm.invalid) {
        this.updateForm.markAllAsTouched();
        return;
      }
      const returnResponse = this.updateForm.value;

      if(this.user){
        this.apiService.sendModifUserToBack(this.user?.id, returnResponse).subscribe(
          (response:RequestResponse) =>{
            if(response.data != 0){
              this.error = true
              this.errorMsg = response.message
            }else{
              this.clearData();
              this.authService.logout();
              this.router.navigate(['/authentification/login']);
            }
          },
          error => {
            this.notify.error(error);
            this.error = true;
            this.errorMsg = error.error?.message || error.error?.error || 'Impossible de modifier le compte';
          }
        )
      }
      
    }
  }

  clearData(){
    if (typeof window !== 'undefined' && localStorage){
      localStorage.removeItem('updateForm');
    }
  }

}
