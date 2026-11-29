import { AfterViewInit, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { PublicService } from '../../services/public.service';
import { NotifyService } from '../../services/notify.service';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import {
  GroupeLibre, MAX_ESSAIS, MAX_MEMBRES, Separation, blocage, lireEssais, lireNoms, noterEssai, repartir, texteGroupes,
} from './repartition';

type Usage = { icone: string; titre: string; texte: string };
type Question = { q: string; r: string };

/**
 * Page publique (spécifications §6.1) : présentation, outil gratuit sans compte (§7.4),
 * tarifs (§7.5), FAQ et demande de devis.
 */
@Component({
  selector: 'app-accueil-public',
  imports: [FormsModule, RouterLink, DialogComponent],
  templateUrl: './accueil-public.component.html',
  styleUrl: './accueil-public.component.css',
})
export class AccueilPublicComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthServiceImpl);
  private api = inject(PublicService);
  private notify = inject(NotifyService);

  readonly maxMembres = MAX_MEMBRES;
  readonly maxEssais = MAX_ESSAIS;
  readonly annee = new Date().getFullYear();
  connecte = false;
  menuOuvert = false;
  logoBlanc = true;

  readonly etapesComment: Usage[] = [
    { icone: 'bi-upload', titre: '1. Importez', texte: 'Votre fichier Excel de membres, ou des groupes déjà constitués.' },
    { icone: 'bi-sliders', titre: '2. Choisissez vos critères', texte: 'Mélanger les spécialités, regrouper un niveau, fixer 6 filles et 6 garçons par groupe…' },
    { icone: 'bi-trophy', titre: '3. Suivez jusqu’au jury', texte: 'Coachs et salles, journées et émargement, notes, finalistes : tout au même endroit.' },
  ];

  readonly usages: Usage[] = [
    { icone: 'bi-shuffle', titre: 'Team building', texte: 'Mélangez services, anciennetés et personnalités pour créer des liens qui n’existaient pas.' },
    { icone: 'bi-trophy', titre: 'Bootcamp et hackathon', texte: 'Des équipes équilibrées en compétences, des coachs et des jurys affectés, des finalistes désignés.' },
    { icone: 'bi-layers', titre: 'Travaux de groupe', texte: 'Des groupes justes par spécialité, département ou niveau, et des notes suivies jusqu’au bout.' },
    { icone: 'bi-lightbulb', titre: 'Brainstorming et atelier d’idéation', texte: 'Des tables qui changent à chaque tour, sans retrouvailles, pour croiser un maximum d’idées.' },
    { icone: 'bi-people', titre: 'Cohésion d’équipe', texte: 'Des rôles attribués (facilitateur, rapporteur, gardien du temps) pour que chacun trouve sa place.' },
    { icone: 'bi-calendar-event', titre: 'Séminaire et intégration', texte: 'Des centaines de participants répartis en quelques minutes, et les présences pointées sur mobile.' },
  ];

  readonly questions: Question[] = [
    { q: 'Que deviennent les noms saisis sans compte ?', r: 'Rien n’est envoyé ni enregistré : les groupes sont formés dans votre navigateur et disparaissent quand vous fermez la page.' },
    { q: 'Comment payer ?', r: 'Par Wave, Orange Money ou carte bancaire. Le paiement est unique : à l’échéance, nous vous envoyons un lien de renouvellement par e-mail ou WhatsApp.' },
    { q: 'Peut-on obtenir une facture pour l’établissement ?', r: 'Oui. L’offre Établissement est facturée au nom de l’organisation, avec devis préalable.' },
    { q: 'Que contient la rotation sans répétition ?', r: 'Plusieurs répartitions successives où les mêmes personnes ne se retrouvent pas ensemble : utile pour changer de groupe à chaque séance.' },
    { q: 'Qui voit les données de mes membres ?', r: 'Seuls les utilisateurs de votre compte, selon les rôles que vous leur donnez.' },
  ];

  // ---- Outil gratuit ----
  texteNoms = '';
  nbGroupes = 3;
  roles = false;
  separerA = '';
  separerB = '';
  essais = 0;
  groupes: GroupeLibre[] = [];
  separation: Separation = null;
  messageBlocage = '';

  // ---- Devis ----
  devisOuvert = false;
  devis = { etablissement: '', membres: null as number | null, contact: '' };
  devisErreur = '';
  devisEnvoi = false;

  ngOnInit(): void {
    this.connecte = this.auth.isLoggedIn();
    this.essais = lireEssais();
  }

  /** /#tarifs (lien « Voir les tarifs ») : défile jusqu'à la section. */
  ngAfterViewInit(): void {
    const f = this.route.snapshot.fragment;
    if (f) setTimeout(() => document.getElementById(f)?.scrollIntoView({ block: 'start' }));
  }

  /** « Awa (Facilitateur) · Moussa (Rapporteur) · … » */
  texteGroupe(g: GroupeLibre): string { return g.membres.map(m => m.role ? `${m.nom} (${m.role})` : m.nom).join(' · '); }

  get noms(): string[] { return lireNoms(this.texteNoms); }
  get essaisEpuises(): boolean { return this.essais >= MAX_ESSAIS; }
  get raison(): string | null { return blocage(this.noms, this.nbGroupes, this.essais); }

  aller(id: string): void {
    this.menuOuvert = false;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  former(): void {
    const raison = this.raison;
    if (raison) { this.messageBlocage = raison; return; }
    this.messageBlocage = '';
    const r = repartir(this.noms, this.nbGroupes, { roles: this.roles, separerA: this.separerA, separerB: this.separerB });
    this.groupes = r.groupes;
    this.separation = r.separation;
    this.essais = noterEssai();
  }

  tirerRapporteur(): void {
    this.groupes = this.groupes.map(g => ({ ...g, rapporteur: g.membres[Math.floor(Math.random() * g.membres.length)]?.nom }));
  }

  async copier(): Promise<void> {
    try {
      await navigator.clipboard.writeText(texteGroupes(this.groupes));
      this.notify.success('Résultat copié.');
    } catch {
      this.notify.error(null, 'Copie impossible : sélectionnez le texte à la main.');
    }
  }

  // ---- Devis ----
  ouvrirDevis(): void {
    this.devisErreur = ''; this.devisEnvoi = false;
    this.devisOuvert = true;
  }
  fermerDevis(): void { if (!this.devisEnvoi) this.devisOuvert = false; }

  get devisRaison(): string | null {
    if (!this.devis.etablissement.trim()) return 'Indiquez le nom de votre établissement.';
    if (!this.devis.membres || this.devis.membres < 1) return 'Indiquez un nombre de membres par an.';
    if (!this.devis.contact.trim()) return 'Indiquez une adresse e-mail ou un numéro WhatsApp.';
    return null;
  }

  envoyerDevis(): void {
    if (this.devisRaison || this.devisEnvoi) { this.devisErreur = this.devisRaison ?? ''; return; }
    this.devisEnvoi = true; this.devisErreur = '';
    this.api.demanderDevis({ etablissement: this.devis.etablissement.trim(), membres: Number(this.devis.membres), contact: this.devis.contact.trim() }).subscribe({
      next: () => {
        this.devisEnvoi = false; this.devisOuvert = false;
        this.devis = { etablissement: '', membres: null, contact: '' };
        this.notify.success('Demande envoyée : nous revenons vers vous sous 48 h.');
      },
      error: e => { this.devisEnvoi = false; this.devisErreur = NotifyService.message(e, 'Envoi impossible. Réessayez dans quelques instants.'); },
    });
  }
}
