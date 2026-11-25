import { NotifyService } from '../../services/notify.service';
import { ExcelImportComponent } from '../../components/excel-import/excel-import.component';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RequestResponse, RestResponse } from '../../models/rest.response';
import { AnneeModel } from '../../models/annee.model';
import { LogUser } from '../../models/user.model';
import { AnneeServiceImpl } from '../../services/impl/annee.service.impl';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { Router } from '@angular/router';
import { PaginatorService } from '../../services/pagination.service';

@Component({
  selector: 'app-annee',
  imports: [ExcelImportComponent, FormsModule, ReactiveFormsModule, CommonModule],
  templateUrl: './annee.html',
  styleUrl: './annee.css'
})
export class Annee implements OnInit{
  private notify = inject(NotifyService);
  anneeResponse?: RestResponse<AnneeModel[]>;
  keyword:string = '';
  libelle:string = '';
  msg:string = '';
  entity:number = 0;
  error:boolean = false;
  ajout:boolean = false;
  user?:LogUser
  constructor(private router:Router, private paginatorService:PaginatorService, private anneeService:AnneeServiceImpl, private authService:AuthServiceImpl){}
  
  ngOnInit(): void {
    this.user = this.authService.getUser()
    if(this.user?.role != 'ROLE_ADMIN'){
      this.router.navigate(['/app/not-found'])
    }
    this.filter()
  }

  addObj(){
    if(this.libelle != ''){
      this.anneeService.addAnnee({ data: this.libelle }).subscribe((response:RequestResponse) => {
              if(response.data != 0){
                this.error = true;
                this.setMsg('Cette entité existe deja dans cette organisation')
              }else{
                this.ajout = true;
              }
            }, error => {
              this.notify.error(error);
            });
      this.libelle ='';
    }else{
      this.notify.warning('Saisissez un libellé avant d’ajouter.');
    }
  }

  modifEnt(id:any, kw:string = ''){
    this.anneeService.modifAnnee(id, kw).subscribe(
        response=>{
              if(response.data != 0){
                this.error = true;
                this.setMsg('Cette entité existe deja dans cette organisation')
              }else{
                this.reloadPage(); 
              } 
            },        
        error => {
              this.notify.error(error);
            })
  }

  changeEnt(val:any, l:any=''){
    this.entity = val;
    this.libelle = l
  }

  setMsg(msg:string = ''){
    this.msg = msg;
  }

  refresh(page:number=0,keyword:string=""){
    this.anneeService.findAllPg(page,keyword).subscribe(data=>this.anneeResponse=data);
  }
  paginate(page:number){
    this.filter(page, this.keyword)
  }
  filter(page:number=0, keyword:string=""){
    this.refresh(page,keyword)
  }

  getPageRange(currentPage:any, totalPages:any): number[] {
    return this.paginatorService.getPageRange(currentPage, totalPages)
  }

  reloadPage() {
    this.libelle ='';
    this.error = false;
    return this.paginatorService.reloadPage();
  }

}
