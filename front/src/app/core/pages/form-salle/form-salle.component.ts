import { readAssignmentDraft, writeAssignmentDraft } from '../../services/drafts/assignment-draft';
import { CommonModule } from '@angular/common';
import { ProjetNavService } from '../../services/projet-nav.service';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { PaginatorService } from '../../services/pagination.service';
import { RestResponse } from '../../models/rest.response';
import { ListeModel } from '../../models/liste.model';
import { SalleModel } from '../../models/salle.model';
import { SalleServiceImpl } from '../../services/impl/salle.service.impl';

@Component({
    selector: 'app-form-salle',
    imports: [CommonModule, FormsModule, ReactiveFormsModule],
    templateUrl: './form-salle.component.html',
    styleUrl: './form-salle.component.css'
})
export class FormSalleComponent implements OnInit{
  private projetNav = inject(ProjetNavService);
  salleForm: {id: number; add: boolean; libelle: string}[] = [];
  salleResponse?:RestResponse<SalleModel[]>;
  salleActiveResponse?:RestResponse<SalleModel[]>;
  listeResponse?: RestResponse<ListeModel>;
  liste: number = 0;
  ecole: number = 0;
  msg: string = '';
  keyword: string = '';
  coachForm: {id: number; add: boolean; nom: string}[] = [];
  constructor(private paginatorService:PaginatorService, private listeService:ListeServiceImpl, private salleService:SalleServiceImpl){}

  ngOnInit(): void {
    this.liste = Number(localStorage.getItem('newListe') || 0);
    if (!this.liste) return;
    const draft = readAssignmentDraft<typeof this.salleForm[number]>('salleForm', this.liste);
    this.salleForm = draft ?? [];
    this.coachForm = readAssignmentDraft<typeof this.coachForm[number]>('coachForm', this.liste) ?? [];
    this.listeService.findById(this.liste).subscribe({
      next: data => {
        this.listeResponse = data;
        this.ecole = data.results.ecoleId;
        this.refresh();
        if (draft === null) {
          this.salleService.findByList(this.liste).subscribe({
            next: active => {
              // A late API response must not replace a choice made in the meantime.
              if (readAssignmentDraft('salleForm', this.liste) !== null) return;
              this.salleActiveResponse = active;
              this.loadActiveSalles();
              writeAssignmentDraft('salleForm', this.liste, this.salleForm);
            },
            error: () => this.msg = 'Impossible de charger les salles déjà affectées.'
          });
        }
      },
      error: () => this.msg = 'Impossible de charger cette liste.'
    });
  }

  get selectedCoachCount(): number { return this.coachForm.filter(item => item.add).length; }
  get selectedRoomCount(): number { return this.salleForm.filter(item => item.add).length; }

  loadActiveSalles() {
    this.salleActiveResponse?.results.forEach(item => {
      if(!this.checkAdded(item.id)){
        this.salleForm.push({
        id: item.id,
        add: true,
        libelle: item.libelle
      })}
    });
  }

  checkAdded(salleId: number) {
    const existingEntry = this.salleForm.find(entry => entry.id === salleId);
    if (existingEntry) { return existingEntry.add; }
    return false;
  }

  onFormChange(salleId: number, salleLibelle: string, event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    const existingEntry = this.salleForm.find(entry => entry.id === salleId);
    
    if (existingEntry) {
      existingEntry.add = checked;
    } else {
      this.salleForm.push({
        id: salleId,
        add: checked,
        libelle: salleLibelle
      });
    }
    writeAssignmentDraft('salleForm', this.liste, this.salleForm)

  }

  changeState(num: any) {
    void this.projetNav.allerA(num);
  }

  refresh(ecole: number = this.ecole, page:number=0, keyword:string='') {
    this.salleService.findAllPg(page, keyword, ecole)
                      .subscribe(data=>{this.salleResponse=data});
  }

  filter() {                                                                                                                                                   
    this.refresh(this.ecole, 0, this.keyword);     
  }
  
  paginate(page:number){
    this.refresh(this.ecole, page, this.keyword)
  }

  reloadPage(){
    this.paginatorService.reloadPage();
  }

}
