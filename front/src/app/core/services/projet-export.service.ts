import { Injectable, inject } from '@angular/core';
import { HttpResponse } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiService } from './api.service';
import { GroupeServiceImpl } from './impl/groupe.service.impl';
import { NotifyService } from './notify.service';

export type TypeExport = 'groupes' | 'classes' | 'emargement' | 'salles' | 'jurys' | 'pdf';

/** Exports d'un projet (menu « Exporter ▾ »), partagés par l'en-tête du projet et l'étape Groupes. */
@Injectable({ providedIn: 'root' })
export class ProjetExportService {
  private api = inject(ApiService);
  private groupes = inject(GroupeServiceImpl);
  private notify = inject(NotifyService);

  exporter(type: TypeExport, projet: number, nom = 'Projet'): void {
    switch (type) {
      case 'groupes': return this.telecharger(this.api.getExcelSheet(projet, 'results'), `${nom} - Groupes et notes.xlsx`);
      case 'classes': return this.telecharger(this.api.getExcelSheet(projet, 'alloc'), `${nom} - Groupes par classe.xlsx`);
      case 'emargement': return this.telecharger(this.api.getExcelSheet(projet, ''), `${nom} - Feuilles d'émargement.xlsx`);
      case 'salles': return this.telecharger(this.groupes.getSalleSheet(projet, 'salle'), `${nom} - Répartition des salles.xlsx`);
      case 'jurys': return this.telecharger(this.groupes.getSalleSheet(projet, 'jury'), `${nom} - Jurys.xlsx`);
      case 'pdf':
        return this.telecharger(this.api.getPdf(projet, { observe: 'response', responseType: 'blob' })
          .pipe(map((r: HttpResponse<Blob>) => new Blob([r.body!], { type: 'application/pdf' }))), `${nom}.pdf`);
    }
  }

  /** Groupes et notes d'un seul coach (menu « ⋯ » d'un coach). */
  exporterCoach(projet: number, coach: number, nomFichier: string): void {
    this.telecharger(this.api.getExcelSheet(projet, 'results', coach), nomFichier);
  }

  private telecharger(source: Observable<Blob>, nom: string): void {
    source.subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = nom;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
      },
      error: e => this.notify.error(e, 'Impossible de générer ce fichier.'),
    });
  }
}
