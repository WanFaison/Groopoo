import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import * as XLSX from 'xlsx';
import { forkJoin, map } from 'rxjs';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { CoachServiceImpl } from '../../services/impl/coach.service.impl';
import { GroupeServiceImpl } from '../../services/impl/groupe.service.impl';
import { JourServiceImpl } from '../../services/impl/jour.service.impl';
import { NotifyService } from '../../services/notify.service';
import { RotationEnregistree, RotationService } from '../../services/rotation.service';
import { CoachModel } from '../../models/coach.model';
import { JourModel } from '../../models/jour.model';
import { EtudiantModel } from '../../models/etudiant.model';
import { LogUser } from '../../models/user.model';
import { Planning, evaluer, maxSeancesStrict, planifier } from './rotation-algo';

type Membre = { id: number; nom: string; groupe: string };

/** Date d'une journée pour l'affichage (« 18-11-2026 »). */
function dateCourte(d?: string | null): string {
  const m = (d ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : (d ?? '');
}

/**
 * Rotation sans répétition (spécifications §4.14 / §7.1) : /app/projets/{id}/groupes/rotation?coach=…
 * Sous-groupes temporaires par séance, formés à partir des membres des groupes d'un coach, pour une journée.
 * Les groupes officiels ne changent jamais.
 */
@Component({
  selector: 'app-rotation',
  imports: [FormsModule, DecimalPipe],
  templateUrl: './rotation.component.html',
  styleUrl: './rotation.component.css',
})
export class RotationComponent implements OnInit {
  /** « Salle 102 » : on n'ajoute « Salle » que si le nom ne le contient pas déjà. */
  nomSalle(libelle?: string | null): string {
    if (!libelle) return 'sans salle';
    return /^salle\b/i.test(libelle.trim()) ? libelle : `Salle ${libelle}`;
  }

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(AuthServiceImpl);
  private coachService = inject(CoachServiceImpl);
  private groupeService = inject(GroupeServiceImpl);
  private jourService = inject(JourServiceImpl);
  private rotations = inject(RotationService);
  private notify = inject(NotifyService);

  readonly dateCourte = dateCourte;
  user?: LogUser;
  liste = 0;
  coachs: CoachModel[] = [];
  jours: JourModel[] = [];
  enregistrees: RotationEnregistree[] = [];

  // Réglages
  coach = 0;
  jour = 0;
  nbSeances = 3;
  taille: 3 | 4 = 4;
  regle: 'strict' | 'moins' = 'strict';
  separeA = 0;
  separeB = 0;

  membres: Membre[] = [];
  chargementMembres = false;
  planning?: Planning;
  calcul = false;
  enregistrement = false;

  get estCoach(): boolean {
    return this.user?.role === 'ROLE_COACH';
  }
  get peutEnregistrer(): boolean { return this.auth.can('ABSENCES', this.user); }
  get coachChoisi(): CoachModel | undefined { return this.coachs.find(c => c.id === this.coach); }
  get coachNom(): string { const c = this.coachChoisi; return c ? `${c.nom} ${c.prenom}` : ''; }
  get salle(): string { return this.coachChoisi?.salles?.[0]?.libelle ?? ''; }
  get jourChoisi(): JourModel | undefined { return this.jours.find(j => j.id === this.jour); }
  get jourLabel(): string { const j = this.jourChoisi; return j ? `${j.libelle} (${dateCourte(j.date)})` : ''; }
  get maxStrict(): number { return maxSeancesStrict(this.membres.length, this.taille); }
  get strictImpossible(): boolean { return this.regle === 'strict' && this.nbSeances > this.maxStrict; }
  get existante(): RotationEnregistree | undefined { return this.enregistrees.find(r => r.coachId === this.coach && r.jourId === this.jour); }

  ngOnInit(): void {
    this.user = this.auth.getUser();
    this.liste = Number(localStorage.getItem('newListe')) || 0;
    const demande = Number(this.route.snapshot.queryParamMap.get('coach')) || 0;
    forkJoin({
      coachs: this.coachService.findCoachsListe(this.liste).pipe(map(r => (r.results ?? []).filter(c => (c.nbGroupes ?? 0) > 0))),
      jours: this.jourService.findAllListe(this.liste).pipe(map(r => r.results ?? [])),
    }).subscribe({
      next: ({ coachs, jours }) => {
        this.coachs = this.estCoach ? coachs.filter(c => c.id === this.user?.id) : coachs;
        this.jours = jours;
        this.coach = this.coachs.some(c => c.id === demande) ? demande : (this.coachs[0]?.id ?? 0);
        this.jour = this.jourDuJour() ?? jours[jours.length - 1]?.id ?? 0;
        this.chargerEnregistrees();
        this.chargerMembres();
      },
      error: e => this.notify.error(e, 'Impossible de charger les coachs et les journées.'),
    });
  }

  /** Journée d'aujourd'hui si elle existe. */
  private jourDuJour(): number | undefined {
    const aujourdhui = new Date().toISOString().slice(0, 10);
    return this.jours.find(j => (j.date ?? '').startsWith(aujourdhui))?.id;
  }

  chargerEnregistrees(): void {
    this.rotations.lister(this.liste).subscribe({ next: r => this.enregistrees = r.results ?? [], error: () => this.enregistrees = [] });
  }

  changerCoach(): void {
    this.separeA = 0; this.separeB = 0;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { coach: this.coach }, replaceUrl: true });
    this.chargerMembres();
  }

  /** Membres de tous les groupes du coach. */
  chargerMembres(): void {
    this.planning = undefined;
    this.membres = [];
    if (!this.coach) return;
    this.chargementMembres = true;
    this.groupeService.findAll(this.liste, 0, 200, { coach: this.coach }).subscribe({
      next: r => {
        this.membres = (r.results ?? []).flatMap(g => (g.etudiants ?? []).map((e: EtudiantModel) => ({ id: e.id, nom: `${e.prenom} ${e.nom}`, groupe: g.libelle })))
          .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
        this.chargementMembres = false;
        this.ouvrirExistanteOuCalculer();
      },
      error: e => { this.chargementMembres = false; this.notify.error(e, 'Impossible de charger les membres du coach.'); },
    });
  }

  changerJour(): void { this.ouvrirExistanteOuCalculer(); }

  /** Rotation déjà enregistrée pour ce coach et cette journée : on l'affiche ; sinon on en calcule une. */
  private ouvrirExistanteOuCalculer(): void {
    const r = this.existante;
    if (!r) { this.calculer(); return; }
    const index = new Map(this.membres.map((m, i) => [m.id, i]));
    const seances = r.seances.map(s => s.map(g => g.map(id => index.get(id)).filter((i): i is number => i !== undefined)));
    this.nbSeances = r.seances.length;
    this.taille = r.parametres.taille === 3 ? 3 : 4;
    this.regle = r.parametres.regle === 'moins' ? 'moins' : 'strict';
    const [a, b] = r.parametres.separes?.[0] ?? [0, 0];
    this.separeA = a; this.separeB = b;
    this.planning = { seances, ...evaluer(this.membres.length, seances, this.separesIndices()) };
  }

  private separesIndices(): [number, number][] {
    const ia = this.membres.findIndex(m => m.id === this.separeA), ib = this.membres.findIndex(m => m.id === this.separeB);
    return ia >= 0 && ib >= 0 && ia !== ib ? [[ia, ib]] : [];
  }

  /** « Autre proposition » ou changement de réglage : nouveau calcul (dans le navigateur). */
  calculer(): void {
    if (this.membres.length < 2) { this.planning = undefined; return; }
    this.calcul = true;
    setTimeout(() => {
      this.planning = planifier(this.membres.length, this.nbSeances, this.taille, this.separesIndices());
      this.calcul = false;
    }, 10);
  }

  nomDe(i: number): string { return this.membres[i]?.nom ?? '?'; }
  titreSeance(s: number): string { return `Séance ${s + 1} — ${this.coachNom} · ${this.jourLabel}`; }

  /** Lignes pour l'export et l'impression. */
  private lignes(): { seance: number; sousGroupe: number; membre: string; groupe: string }[] {
    return (this.planning?.seances ?? []).flatMap((s, si) => s.flatMap((g, gi) => g.map(i => ({ seance: si + 1, sousGroupe: gi + 1, membre: this.nomDe(i), groupe: this.membres[i]?.groupe ?? '' }))));
  }

  exporter(): void {
    const ws = XLSX.utils.json_to_sheet(this.lignes().map(l => ({ 'Séance': l.seance, 'Sous-groupe': l.sousGroupe, 'Membre': l.membre, 'Groupe officiel': l.groupe })));
    ws['!cols'] = [{ wch: 8 }, { wch: 12 }, { wch: 30 }, { wch: 24 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rotation');
    XLSX.writeFile(wb, `Rotation - ${this.coachNom} - ${this.jourLabel}.xlsx`);
  }

  imprimer(): void {
    const echap = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    const seances = (this.planning?.seances ?? []).map((s, si) => `<section><h2>${echap(this.titreSeance(si))}</h2>${s.map((g, gi) =>
      `<div class="g"><h3>Sous-groupe ${gi + 1}</h3><ul>${g.map(i => `<li>${echap(this.nomDe(i))}</li>`).join('')}</ul></div>`).join('')}</section>`).join('');
    const w = window.open('', '_blank');
    if (!w) { void this.notify.info('Impression bloquée', 'Autorisez les fenêtres pour ce site, puis réessayez.'); return; }
    w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Listes de séance</title><style>
      body{font-family:Arial,sans-serif;color:#172426;margin:24px} h1{font-size:18px} h2{font-size:15px;margin:18px 0 8px}
      section{break-inside:avoid-page;page-break-after:always} .g{display:inline-block;vertical-align:top;width:30%;margin:0 2% 10px 0;border:1px solid #ccd;padding:6px 10px;border-radius:6px}
      h3{font-size:13px;margin:0 0 4px} ul{margin:0;padding-left:16px;font-size:13px}</style></head><body>
      <h1>Rotation sans répétition — ${echap(this.coachNom)}${this.salle ? ' (' + echap(this.salle) + ')' : ''} · ${echap(this.jourLabel)}</h1>
      <p>Les groupes officiels ne changent pas : ces listes servent uniquement pendant cette journée.</p>${seances}</body></html>`);
    w.document.close();
    w.focus();
    w.print();
  }

  enregistrer(): void {
    if (!this.planning || !this.coach || !this.jour || this.enregistrement) return;
    const sep = this.separeA && this.separeB && this.separeA !== this.separeB ? [[this.separeA, this.separeB] as [number, number]] : [];
    this.enregistrement = true;
    this.rotations.enregistrer({
      liste: this.liste, coach: this.coach, jour: this.jour,
      parametres: { taille: this.taille, regle: this.regle, separes: sep },
      seances: this.planning.seances.map(s => s.map(g => g.map(i => this.membres[i].id))),
    }).subscribe({
      next: r => {
        this.enregistrement = false;
        this.notify.success(`Rotation enregistrée : ${r.data.coach} · ${r.data.jour} · ${r.data.seances.length} séances.`);
        this.chargerEnregistrees();
      },
      error: e => { this.enregistrement = false; void this.notify.error(e, 'Impossible d’enregistrer la rotation.'); },
    });
  }

  ouvrir(r: RotationEnregistree): void {
    this.jour = r.jourId;
    if (this.coach !== r.coachId) { this.coach = r.coachId; this.changerCoach(); }
    else this.ouvrirExistanteOuCalculer();
  }

  async supprimer(r: RotationEnregistree): Promise<void> {
    if (!(await this.notify.confirm('Supprimer cette rotation ?', `${r.coach} · ${r.jour} · ${r.seances.length} séances. Les groupes officiels ne changent pas.`, 'Supprimer', true))) return;
    this.rotations.supprimer(r.id).subscribe({
      next: () => { this.notify.success('Rotation supprimée.'); this.chargerEnregistrees(); },
      error: e => this.notify.error(e, 'Impossible de supprimer la rotation.'),
    });
  }
}
