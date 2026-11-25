import { NotifyService } from '../../services/notify.service';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { FootComponent } from '../../components/foot/foot.component';
import { GroupeModel } from '../../models/groupe.model';
import { ListeModel } from '../../models/liste.model';
import { RestResponse } from '../../models/rest.response';
import { LogUser } from '../../models/user.model';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { ApiService } from '../../services/api.service';
import { PaginatorService } from '../../services/pagination.service';

@Component({
    selector: 'app-notes',
    imports: [FormsModule, ReactiveFormsModule, CommonModule, RouterModule],
    templateUrl: './notes.component.html',
    styleUrl: './notes.component.css'
})
export class NotesComponent implements OnInit{
  private notify = inject(NotifyService);
  notesForm: {id:number; note:number}[] = [];
  liste: number = 0;
  listeResponse?: RestResponse<ListeModel>;
  groupResponse?: RestResponse<GroupeModel[]>;
  user?:LogUser;
  msg:string = ''
  // Filtres : recherche par nom, coach, salle, nombre de groupes par page.
  keyword = '';
  coach = 0;
  salle = 0;
  limit = 10;
  coachOptions: {id: number; libelle: string}[] = [];
  salleOptions: {id: number; libelle: string}[] = [];
  constructor(private router:Router, private paginatorService:PaginatorService, private apiService:ApiService, private fb: FormBuilder, private groupeService:GroupeServiceImpl, private listeService:ListeServiceImpl, private authService:AuthServiceImpl){}

  ngOnInit(): void {
    this.user = this.authService.getUser();
    if(!this.authService.can('NOTES')){
      this.router.navigate(['/app/not-found'])
      return;
    }
    void this.notify.info('Avant d’attribuer les notes', 'Assurez-vous que toutes les absences ont été correctement enregistrées dans l’émargement.');
    
    if (typeof window !== 'undefined' && localStorage){
      this.liste = parseInt(localStorage.getItem('newListe') || '1', 10);
      this.listeService.findById(this.liste).subscribe(data=>this.listeResponse=data);
      this.groupeService.findFilters(this.liste).subscribe(data => { this.coachOptions = data.results.coachs; this.salleOptions = data.results.salles; });
      this.refresh(this.liste);
    }  
  }

  onNoteChange(grpId:number, event:Event){
    const inputElement = event.target as HTMLInputElement;
    const newNote = parseFloat(inputElement.value);
    const noteIndex = this.notesForm.findIndex(note => note.id === grpId);

    if (noteIndex > -1) {
      this.notesForm[noteIndex].note = newNote;
    } else {
      this.notesForm.push({ id: grpId, note: newNote });
    }

    localStorage.setItem('notesForm', JSON.stringify(this.notesForm))
  }

  onSubmit() {
    if (typeof window !== 'undefined' && localStorage){
      const notes = localStorage.getItem('notesForm')
      if(notes){
        const data = {
          notes: notes? JSON.parse(notes):[]
        }

        this.listeService.setNotes(data).subscribe(
          response =>{
            this.notify.success('Les notes ont été enregistrées.');
            localStorage.removeItem('notesForm')
            this.notesForm = [];
            this.refresh(this.liste, this.groupResponse?.currentPage ?? 0);
          },
          error => {
            localStorage.removeItem('notesForm')
            this.notify.error(error);
          }
        )
      }else{
        this.msg = 'Aucune note modifiée'
      }
    }
  }

  printXls(motif:string = ''){
    this.apiService.getExcelSheet(this.liste, motif).subscribe((data: Blob) => {
      const downloadUrl = window.URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `${this.listeResponse?.results.libelle} Resultats.xlsx`;
      link.click();
    });
  }

  archiverListe(liste:any, motif:string='archive'){
    this.listeService.modifListe(liste, motif).subscribe(
      response=>{
            this.reloadPage(); 
          },        
      error => {
            this.notify.error(error);
          })
  }

  refresh(liste:number=0, page:number=0){
    // Un coach ou une salle choisi : tous ses groupes sur une seule page.
    const limit = this.coach || this.salle ? 200 : this.limit;
    this.groupeService.findAll(liste, page, limit, {keyword: this.keyword, coach: this.coach, salle: this.salle})
      .subscribe(data=>this.groupResponse=data);
  }
  applyFilters(): void {
    this.refresh(this.liste, 0);
  }
  resetFilters(): void {
    this.keyword = ''; this.coach = 0; this.salle = 0;
    this.refresh(this.liste, 0);
  }
  paginate(page:number){
    const total = this.groupResponse?.totalPages ?? 0;
    if (page < 0 || page >= total || page === this.groupResponse?.currentPage) return;
    this.refresh(this.liste, page)
  }
  /** Note saisie mais pas encore enregistrée (conservée en changeant de page ou de filtre). */
  pendingNote(grpId: number): number | undefined {
    return this.notesForm.find(n => n.id === grpId)?.note;
  }

  /** Numéros de page autour de la page courante (1-based), ex. 4 5 [6] 7 8. */
  pages(): number[] {
    const current = (this.groupResponse?.currentPage ?? 0) + 1;
    return this.paginatorService.getPageRange(current, this.groupResponse?.totalPages ?? 0);
  }

  getPageRange(currentPage:any, totalPages:any): number[] {
    return this.paginatorService.getPageRange(currentPage, totalPages)
  }

  reloadPage() {
    return this.paginatorService.reloadPage();
  }

}
