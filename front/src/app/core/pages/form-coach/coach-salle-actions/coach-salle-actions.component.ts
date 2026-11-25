import { Component, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CoachServiceImpl } from '../../../services/impl/coach.service.impl';
import { GroupeServiceImpl } from '../../../services/impl/groupe.service.impl';
import { NotifyService } from '../../../services/notify.service';
import { CoachModel } from '../../../models/coach.model';
import { GroupeModel } from '../../../models/groupe.model';
import { DialogComponent } from '../../../ui/dialog/dialog.component';

export type ActionCoachSalle = 'ajouter' | 'changer';

/**
 * « Ajouter un coach à une salle » (2e coach qui partage la salle et reprend des groupes)
 * et « Changer de coach » (remplacer le coach d'une salle) — étape Coachs & salles.
 */
@Component({
  selector: 'app-coach-salle-actions',
  imports: [FormsModule, DialogComponent],
  templateUrl: './coach-salle-actions.component.html',
  styleUrl: './coach-salle-actions.component.css',
})
export class CoachSalleActionsComponent {
  private coachService = inject(CoachServiceImpl);
  private groupeService = inject(GroupeServiceImpl);
  private notify = inject(NotifyService);

  readonly liste = input.required<number>();
  /** Émis après un changement enregistré (pour recharger la page). */
  readonly changed = output<void>();

  ouvert: ActionCoachSalle | null = null;
  coachsListe: CoachModel[] = [];

  // Ajouter un coach à une salle
  addRoom = 0;
  addCoach = 0;
  addRoomGroups: GroupeModel[] = [];
  addChecked = new Set<number>();
  addSaving = false;

  // Changer de coach
  replaceAncien = 0;
  replaceNouveau = 0;
  replaceSaving = false;

  get coachsEnPlace(): CoachModel[] { return this.coachsListe.filter(c => (c.nbGroupes ?? 0) > 0); }
  get coachsLibres(): CoachModel[] { return this.coachsListe.filter(c => !c.nbGroupes); }

  /** Salles occupées dans le projet, avec leurs coachs et leur nombre de groupes. */
  get sallesOccupees(): { id: number; libelle: string; coachs: string[]; groupes: number }[] {
    const rooms = new Map<number, { id: number; libelle: string; coachs: string[]; groupes: number }>();
    for (const c of this.coachsListe) {
      for (const salle of c.salles ?? []) {
        const room = rooms.get(salle.id) ?? { id: salle.id, libelle: salle.libelle, coachs: [], groupes: 0 };
        room.coachs.push(`${c.nom} ${c.prenom}`);
        room.groupes += c.nbGroupes ?? 0;
        rooms.set(salle.id, room);
      }
    }
    return [...rooms.values()].sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr', { numeric: true }));
  }

  ouvrir(action: ActionCoachSalle): void {
    this.addRoom = 0; this.addCoach = 0; this.addRoomGroups = []; this.addChecked = new Set();
    this.replaceAncien = 0; this.replaceNouveau = 0;
    this.ouvert = action;
    this.chargerCoachs();
  }

  fermer(): void {
    if (!this.addSaving && !this.replaceSaving) this.ouvert = null;
  }

  private chargerCoachs(): void {
    this.coachService.findCoachsListe(this.liste()).subscribe({
      next: data => this.coachsListe = data.results,
      error: error => this.notify.error(error, 'Impossible de charger les coachs.'),
    });
  }

  selectAddRoom(): void {
    this.addRoomGroups = []; this.addChecked = new Set();
    if (!this.addRoom) return;
    this.groupeService.findAll(this.liste(), 0, 200, { salle: this.addRoom }).subscribe({
      next: data => this.addRoomGroups = data.results,
      error: error => this.notify.error(error, 'Impossible de charger les groupes de la salle.'),
    });
  }

  toggleAddGroup(id: number, checked: boolean): void {
    checked ? this.addChecked.add(id) : this.addChecked.delete(id);
  }

  /** Coche la moitié (arrondie au-dessous) des groupes de la salle, les derniers de la liste. */
  checkHalf(): void {
    const half = Math.floor(this.addRoomGroups.length / 2);
    this.addChecked = new Set(this.addRoomGroups.slice(this.addRoomGroups.length - half).map(g => g.id));
  }

  addCoachToRoom(): void {
    if (!this.addRoom || !this.addCoach || !this.addChecked.size || this.addSaving) return;
    this.addSaving = true;
    this.coachService.ajouterCoachSalle(this.liste(), this.addRoom, this.addCoach, [...this.addChecked]).subscribe({
      next: response => {
        this.addSaving = false;
        this.notify.success(response.message);
        this.ouvert = null;
        this.changed.emit();
      },
      error: error => { this.addSaving = false; this.notify.error(error, 'Impossible d’ajouter le coach.'); },
    });
  }

  replaceCoach(): void {
    if (!this.replaceAncien || !this.replaceNouveau || this.replaceSaving) return;
    this.replaceSaving = true;
    this.coachService.remplacerCoach(this.liste(), this.replaceAncien, this.replaceNouveau).subscribe({
      next: response => {
        this.replaceSaving = false;
        this.notify.success(response.message);
        this.ouvert = null;
        this.changed.emit();
      },
      error: error => { this.replaceSaving = false; this.notify.error(error, 'Impossible de changer de coach.'); },
    });
  }
}
