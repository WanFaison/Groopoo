import { NotifyService } from '../../services/notify.service';
import { CommonModule } from '@angular/common';
import { ProjetNavService } from '../../services/projet-nav.service';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterModule } from '@angular/router';
import { FootComponent } from '../../components/foot/foot.component';
import { HttpClient } from '@angular/common/http';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { RestResponse } from '../../models/rest.response';
import { JourModel } from '../../models/jour.model';
import { quand } from '../../models/jour-pointage';
import { LogUser } from '../../models/user.model';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { ListeModel } from '../../models/liste.model';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { NgbDatepickerModule } from '@ng-bootstrap/ng-bootstrap';
import { PaginatorService } from '../../services/pagination.service';

@Component({
    selector: 'app-jours',
    imports: [FormsModule, CommonModule, RouterModule, NgbDatepickerModule],
    templateUrl: './jours.component.html',
    styleUrl: './jours.component.css'
})
export class JoursComponent implements OnInit{
  private projetNav = inject(ProjetNavService);
  private notify = inject(NotifyService);
  jourResponse?:RestResponse<JourModel[]>;
  listeResponse?:RestResponse<ListeModel>
  liste:any = 0
  jrs:any
  date:any =''
  libelle:string = ''
  error:boolean = false
  errMsg:string = ''
  user?:LogUser
  constructor(private router:Router, private paginatorService:PaginatorService, private http:HttpClient, private authService:AuthServiceImpl, private jourService:JourServiceImpl, private listeService:ListeServiceImpl){}

  ngOnInit(): void {
    this.user = this.authService.getUser()
    if(this.user?.role == 'ROLE_VISITEUR'){
      void this.projetNav.allerA(0)
    }

    if (typeof window !== 'undefined' && localStorage){
      this.liste = parseInt(localStorage.getItem('newListe') || '0', 10)
      this.listeService.findById(this.liste).subscribe(data=>this.listeResponse=data)
      this.jourService.findAllListe(this.liste).subscribe(data=>this.jourResponse = data);
    }
  }

  archJr() {
    this.jourService.modifJr(this.jrs).subscribe(
      response=>{
        this.reloadPage(); 
      },        
      error => {
            this.notify.error(error);
      }
    )
  }

  quand = quand;
  pointageBusy = 0;

  /** Seuls ceux qui font l'appel peuvent signaler leur pointage. */
  get canPoint(): boolean {
    return this.authService.can('ABSENCES', this.user) && !this.listeResponse?.results?.isArchived && !this.listeResponse?.results?.isComplet;
  }

  togglePointage(jour: JourModel): void {
    if (this.pointageBusy) return;
    const pointee = !jour.pointage?.moi.pointee;
    this.pointageBusy = jour.id;
    this.jourService.setPointage(jour.id, pointee).subscribe({
      next: response => {
        jour.pointage = response.data;
        this.pointageBusy = 0;
        this.notify.success(pointee ? `${jour.libelle} : votre pointage est enregistré.` : `${jour.libelle} : votre pointage est annulé.`);
      },
      error: error => { this.pointageBusy = 0; this.notify.error(error, 'Impossible de modifier le pointage.'); }
    });
  }

  consAbs(jr: any, num: any = 6) {
    localStorage.setItem('jrListe', jr)
    void this.projetNav.allerA(num);
  }

  showNotes(){
    void this.projetNav.allerA(2);
  }

  addJr() {
    this.jourService.addJour(this.liste, this.date).subscribe(
      response=>{
        if(response.data != 0){
          this.error = true;
          this.errMsg = response.message
        }else{
          this.reloadPage(); 
        }
      },        
      error => {
            this.notify.error(error);
          }
    );
  }

  modifEnt(ent: any,lib: string) {
    this.listeService.modifListe(ent, 'modif', lib).subscribe(
      response=>{
        if(response.data != 0){
          this.error = true;
        }else{
          this.reloadPage(); 
        } 
      },        
      error => {
            this.notify.error(error);
          });
  }

  reloadPage() {
    return this.paginatorService.reloadPage();
  }
}
