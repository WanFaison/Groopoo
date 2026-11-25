import { NotifyService } from '../../services/notify.service';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { FootComponent } from '../../components/foot/foot.component';
import { EtudiantCreateXlsx } from '../../models/etudiant.model';
import { GroupeJourModel, GroupeModel, GroupeReqModel } from '../../models/groupe.model';
import { ListeModel } from '../../models/liste.model';
import { FindRequestResponse, RestResponse } from '../../models/rest.response';
import { LogUser } from '../../models/user.model';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ListeServiceImpl } from '../../services/impl/list.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { AbsenceImplService } from '../../services/impl/absence.service.impl';
import { JourModel } from '../../models/jour.model';
import { quand } from '../../models/jour-pointage';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { PaginatorService } from '../../services/pagination.service';

@Component({
    selector: 'app-attendance',
    imports: [FormsModule, ReactiveFormsModule, CommonModule, RouterModule],
    templateUrl: './attendance.component.html',
    styleUrl: './attendance.component.css'
})
export class AttendanceComponent implements OnInit{
  private notify = inject(NotifyService);
  liste: number = 0;
  grp:number = 0;
  groupResponse?: RestResponse<GroupeJourModel[]>;
  listeResponse?: RestResponse<ListeModel>;
  grpReq?:RestResponse<GroupeReqModel[]>
  jourResponse?:FindRequestResponse<JourModel>
  user?:LogUser;
  jour:any = 0
  msg:string = ''
  attendanceForm: { id: number; emargement1: boolean; emargement2: boolean }[] = [];
  saving = false;
  messageKind: 'success' | 'error' | 'info' = 'info';
  constructor(private router:Router, private paginatorService:PaginatorService, private jourService:JourServiceImpl, private absenceService:AbsenceImplService, private fb: FormBuilder, private groupeService:GroupeServiceImpl, private listeService:ListeServiceImpl, private authService:AuthServiceImpl)
  {}

  ngOnInit(): void {
    this.user = this.authService.getUser();
    if(!this.authService.can('ABSENCES')){
      this.router.navigate(['/app/not-found'])
      return;
    }

    if (typeof window !== 'undefined' && localStorage){
      this.liste = parseInt(localStorage.getItem('newListe') || '0', 10);
      this.jour = parseInt(localStorage.getItem('jrListe') || '0', 10);
      if (!this.liste || !this.jour) {
        this.msg = 'Sélectionne une journée depuis ta liste pour saisir les présences.';
        return;
      }
      this.jourService.findJour(this.jour).subscribe(data=>this.jourResponse=data)
      this.groupeService.findAllReq(this.liste, this.user.id).subscribe(data=>this.grpReq=data)
      this.listeService.findById(this.liste).subscribe(data=>this.listeResponse=data);
      this.refresh(this.jour);
    }
  }

  onAttendanceChange(etdId: number, emargement: number, event:Event): void {
    if (this.saving) return;
    const checked = (event.target as HTMLInputElement).checked;
    const student = this.groupResponse?.results.flatMap(group => group.etudiants).find(student => student.id === etdId);
    if (!student) return;
    this.msg = '';
    const existingEntry = this.attendanceForm.find(entry => entry.id === etdId);
    
    if (existingEntry) {
      if (emargement === 1) {
        existingEntry.emargement1 = checked;
      } else {
        existingEntry.emargement2 = checked;
      }
    } else {
      this.attendanceForm.push({
        id: etdId,
        emargement1: emargement === 1 ? checked : student.emargement1,
        emargement2: emargement === 2 ? checked : student.emargement2
      });
    }
    
    if (emargement === 1) student.emargement1 = checked;
    else student.emargement2 = checked;
  }

  setAbsences() {
    if (this.saving || this.listeResponse?.results?.isComplet) return;
    if (!this.attendanceForm.length) {
      this.messageKind = 'info';
      this.msg = 'Aucune modification à enregistrer.';
      return;
    }
    this.saving = true;
    this.msg = '';
    this.absenceService.sendAbsences({ jour: this.jour, absences: this.attendanceForm.map(row => ({ ...row })) }).subscribe({
      next: () => {
        this.saving = false;
        this.attendanceForm = [];
        this.messageKind = 'success';
        this.msg = 'Les présences et absences ont été enregistrées.';
      },
      error: error => {
        this.saving = false;
        this.messageKind = 'error';
        this.msg = error.error?.error || 'Échec de l’enregistrement. Tes modifications sont conservées : tu peux réessayer.';
      }
    });
  }


  quand = quand;
  pointageBusy = false;
  get canPoint(): boolean {
    return this.authService.can('ABSENCES', this.user) && !this.listeResponse?.results?.isArchived && !this.listeResponse?.results?.isComplet;
  }
  togglePointage(): void {
    const jour = this.jourResponse?.result;
    if (!jour || this.pointageBusy) return;
    const pointee = !jour.pointage?.moi.pointee;
    this.pointageBusy = true;
    this.jourService.setPointage(jour.id, pointee).subscribe({
      next: response => {
        jour.pointage = response.data;
        this.pointageBusy = false;
        this.notify.success(pointee ? 'Votre pointage est enregistré.' : 'Votre pointage est annulé.');
      },
      error: error => { this.pointageBusy = false; this.notify.error(error, 'Impossible de modifier le pointage.'); }
    });
  }
  refresh(jour:number=0, page:number=0, limit:number = 1, groupe:number=0){
    if (!this.user) return;
    // ?coach=ID (menu « ⋯ » d'un coach, étape Groupes) : émargement des groupes de ce coach.
    const coach = Number(new URLSearchParams(window.location.search).get('coach')) || this.user.id;
    this.groupeService.findByJour(jour, coach, page, limit, groupe)
                      .subscribe({
                        next: data => {
                          for (const group of data.results) {
                            for (const student of group.etudiants) {
                              const pending = this.attendanceForm.find(row => row.id === student.id);
                              if (pending) {
                                student.emargement1 = pending.emargement1;
                                student.emargement2 = pending.emargement2;
                              }
                            }
                          }
                          this.groupResponse = data;
                        },
                        error: error => {
                          this.messageKind = 'error';
                          this.msg = error.error?.error || 'Impossible de charger les présences de cette journée.';
                        }
                      });
  }
  paginate(page:number){
    if (this.saving || page < 0 || page >= (this.groupResponse?.totalPages ?? 0)) return;
    this.refresh(this.jour, page, 1, Number(this.grp));
  }
  filter() {
    this.refresh(this.jour, 0, 1, this.grp)
  }

  reloadPage() {
    return this.paginatorService.reloadPage();
  }
}
