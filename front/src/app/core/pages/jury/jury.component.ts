import { NotifyService } from '../../services/notify.service';
import { CommonModule } from '@angular/common';
import { ProjetNavService } from '../../services/projet-nav.service';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { FootComponent } from '../../components/foot/foot.component';
import { RequestResponse, RestResponse } from '../../models/rest.response';
import { JuryModel, JuryGroupModel } from '../../models/jury.model';
import { LogUser } from '../../models/user.model';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { ListeModel } from '../../models/liste.model';
import { JuryServiceImpl } from '../../services/impl/jury.service.impl';
import { GroupeReqModel } from '../../models/groupe.model';
import { CoachModel } from '../../models/coach.model';
import { PaginatorService } from '../../services/pagination.service';

@Component({
    selector: 'app-jury',
    imports: [CommonModule, FormsModule, ReactiveFormsModule],
    templateUrl: './jury.component.html',
    styleUrl: './jury.component.css'
})
export class JuryComponent implements OnInit{
  private projetNav = inject(ProjetNavService);
  private notify = inject(NotifyService);
  juryResponse?:RestResponse<JuryModel[]>;
  juryRequest?: RestResponse<JuryModel[]>;
  listeResponse?: RestResponse<ListeModel>;
  coachResponse?:RestResponse<CoachModel>;
  coachRequest?:RestResponse<CoachModel[]>;
  liste:number = 0;
  keyword:string = '';
  groups?:JuryGroupModel[];
  juryName:string = '';
  newJury:number = 0;
  newCoach:number = 0;
  user?:LogUser;
  constructor(private router:Router, private paginatorService:PaginatorService, private juryService:JuryServiceImpl, private authService:AuthServiceImpl, private listeService:ListeServiceImpl, private coachService:CoachServiceImpl){}
  
  ngOnInit(): void {
    this.user = this.authService.getUser();
    if(!this.authService.can('COACHS_JURYS')){
      void this.projetNav.allerA(0)
    }

    if (typeof window !== 'undefined' && localStorage){
      this.liste = parseInt(localStorage.getItem('newListe') || '1', 10);
      this.listeService.findById(this.liste).subscribe(data=>this.listeResponse=data);
      this.refresh()
    }
  }

  findCoach(id: number) {
    this.coachService.findById(id).subscribe(data=>this.coachResponse=data);
    this.coachTransfer(id);
  }
  findCoachesLeft(jury:JuryModel){
    this.juryName = jury.libelle;
    this.newJury = jury.id;
    this.coachService.findAllNotInListe(this.liste).subscribe(data=>this.coachRequest=data);
  }

  showJuryGroups(groups:JuryGroupModel[], juryName:string=''){
    this.juryName = juryName
    this.groups = groups
  }

  coachTransfer(coachId:number){
    this.juryService.findAllButOne(this.liste, coachId).subscribe(data=>this.juryRequest=data);
  }
  transferCoach(coachId: number|undefined, juryId: number) {
    if(coachId){
      this.coachService.transferCoach(coachId, juryId).subscribe(
        response=>{
          if(response.data == 0){ this.reloadPage(); }
        },        
        error => {this.notify.error(error);});
    }
  }

  retirerCoach(coachId:number, juryId:number){
    this.juryService.removeCoach(coachId, juryId).subscribe(
      response=>{
        if(response.data == 0){ this.reloadPage(); }
      },        
      error => { this.notify.error(error); });
  }

  juryThemes(jury: JuryModel): { theme: string; groups: JuryGroupModel[] }[] {
    const themes = new Map<string, JuryGroupModel[]>();
    for (const group of jury.groupes || []) {
      const theme = group.theme?.trim() || 'Aucune thématique attribuée';
      if (!themes.has(theme)) themes.set(theme, []);
      themes.get(theme)!.push(group);
    }
    return Array.from(themes, ([theme, groups]) => ({ theme, groups }));
  }

  extractNumber(input: string): string {
    const match = input.match(/\d+/);
    return match ? match[0] : ''; 
  }

  printJuryXls(){
    this.juryService.getJurySheet(this.liste).subscribe((data: Blob) => {
      const downloadUrl = window.URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `${this.listeResponse?.results.libelle} - Jurys.xlsx`;
      link.click();
    });
  }

  changeState(num: any) {
    void this.projetNav.allerA(num);
  }

  refresh(page:number=0, liste:number=this.liste, limit:number=10, keyword:string=''){
    this.juryService.findAllPg(page, liste, limit, keyword).subscribe(data => {
      this.juryResponse = data;
    });
  }
  filter(){
    this.refresh(0, this.liste, 10, this.keyword)
  }
  paginate(page:number){
    this.refresh(page, this.liste)
  }

  getPageRange(currentPage:any, totalPages:any): number[] {
    return this.paginatorService.getPageRange(currentPage, totalPages)
  }

  reloadPage() {
    return this.paginatorService.reloadPage();
  }

}
