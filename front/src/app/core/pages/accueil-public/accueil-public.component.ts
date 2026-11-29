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

  readonly usages: Usage[] = [
    { icone: 'bi-people', titre: 'Team building', texte: 'Des équipes mélangées pour que chacun rencontre de nouvelles personnes.' },
    { icone: 'bi-lightning-charge', titre: 'Bootcamp et hackathon', texte: 'Des équipes équilibrées en compétences, avec coachs et salles.' },
    { icone: 'bi-journal-text', titre: 'Travaux de groupe', texte: 'Des groupes de classe justes, suivis jusqu’à la note finale.' },
    { icone: 'bi-lightbulb', titre: 'Brainstorming et atelier d’idéation', texte: 'De nouvelles tables à chaque séance, sans répéter les mêmes duos.' },
    { icone: 'bi-heart', titre: 'Cohésion d’équipe', texte: 'Des services qui se croisent au lieu de rester entre eux.' },
    { icone: 'bi-flag', titre: 'Séminaire et intégration', texte: 'Accueillir une promotion en quelques minutes, présences comprises.' },
  ];

  readonly questions: Question[] = [
    { q: 'Que deviennent les noms saisis sans compte ?', r: 'Rien n’est enregistré ni envoyé : la répartition se calcule dans votre navigateur. Les noms disparaissent quand vous fermez la page.' },
    { q: 'Comment payer ?', r: 'Par Wave, Orange Money ou carte bancaire. Le Pass Projet se paie une fois, sans prélèvement automatique : vous validez chaque paiement sur votre téléphone.' },
    { q: 'Mon établissement peut-il recevoir une facture ?', r: 'Oui. L’offre Établissement est facturée au nom de l’établissement, à l’année. Demandez un devis : nous revenons vers vous sous 48 h.' },
    { q: 'Qu’est-ce que la rotation sans répétition ?', r: 'Pendant une journée, chaque coach forme de nouveaux sous-groupes à chaque séance, en évitant que les mêmes personnes se retrouvent ensemble. Les groupes officiels du projet ne changent pas.' },
    { q: 'Qui voit nos données ?', r: 'Seuls les comptes de votre organisation, selon les droits donnés par votre administrateur. Un coach ne voit que ses groupes et sa salle.' },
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
  devisEnvoye = false;

  ngOnInit(): void {
    this.connecte = this.auth.isLoggedIn();
    this.essais = lireEssais();
  }

  /** /#tarifs (lien « Voir les tarifs ») : défile jusqu'à la section. */
  ngAfterViewInit(): void {
    const f = this.route.snapshot.fragment;
    if (f) setTimeout(() => document.getElementById(f)?.scrollIntoView({ block: 'start' }));
  }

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
      this.notify.success('Groupes copiés dans le presse-papiers.');
    } catch {
      this.notify.error(null, 'Copie impossible : sélectionnez le texte à la main.');
    }
  }

  // ---- Devis ----
  ouvrirDevis(): void {
    this.devisErreur = ''; this.devisEnvoye = false; this.devisEnvoi = false;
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
      next: () => { this.devisEnvoi = false; this.devisEnvoye = true; this.devis = { etablissement: '', membres: null, contact: '' }; },
      error: e => { this.devisEnvoi = false; this.devisErreur = NotifyService.message(e, 'Envoi impossible. Réessayez dans quelques instants.'); },
    });
  }
}
