import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { AbonnementService } from '../../services/abonnement.service';
import { MembresComponent } from '../membres/membres.component';
import { SelectlistComponent } from '../selectlist/selectlist.component';
import { FootComponent } from '../../components/foot/foot.component';

export type ModeCreation = 'generer' | 'importer';

/**
 * Nouveau projet (spécifications §4.4 / §4.5) : « Comment voulez-vous démarrer ? »
 *  - /app/projets/nouveau         → Générer des groupes
 *  - /app/projets/nouveau/import  → Importer des groupes déjà constitués
 */
@Component({
  selector: 'app-nouveau-projet',
  imports: [MembresComponent, SelectlistComponent, FootComponent],
  templateUrl: './nouveau-projet.component.html',
  styleUrl: './nouveau-projet.component.css',
})
export class NouveauProjetComponent implements OnInit {
  private auth = inject(AuthServiceImpl);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private offres = inject(AbonnementService);

  /** Organisation cliente sans offre active : explication à la place du formulaire. */
  offreBloquee: { titre: string; texte: string; action?: string } | null = null;

  mode: ModeCreation = 'generer';
  peutGenerer = false;
  peutImporter = false;

  ngOnInit(): void {
    const user = this.auth.getUser();
    this.peutGenerer = this.auth.can('LISTES_GENERER', user);
    this.peutImporter = this.auth.can('LISTES_IMPORTER', user);
    const demande: ModeCreation = this.route.snapshot.data['mode'] === 'importer' ? 'importer' : 'generer';
    // Sans le droit demandé, on bascule sur l'autre mode s'il est permis, sinon retour aux projets.
    if (demande === 'generer' && !this.peutGenerer) {
      void this.router.navigate([this.peutImporter ? '/app/projets/nouveau/import' : '/app/projets'], { replaceUrl: true });
      return;
    }
    if (demande === 'importer' && !this.peutImporter) {
      void this.router.navigate([this.peutGenerer ? '/app/projets/nouveau' : '/app/projets'], { replaceUrl: true });
      return;
    }
    this.mode = demande;
    if (user?.role === 'ROLE_ECOLE_ADMIN') {
      this.offres.monAbonnement().subscribe({
        next: r => {
          const a = r.results;
          if (!a?.cliente) return;
          if (a.commande?.statut === 'declaree') {
            this.offreBloquee = { titre: 'Paiement en cours de vérification', texte: `Votre paiement ${a.commande.reference} est en cours de vérification. Vous pourrez créer votre projet dès l’activation de votre Pass Projet.` };
          } else if (!a.actif) {
            this.offreBloquee = { titre: 'Activez un Pass Projet', texte: `Le Pass Projet (${a.pass.montant.toLocaleString('fr-FR')} FCFA, 60 jours, jusqu’à ${a.pass.membres} membres) permet de créer votre projet.`, action: 'Activer un Pass Projet' };
          } else if (a.actif.projetsRestants === 0) {
            this.offreBloquee = { titre: 'Votre Pass a déjà servi', texte: 'Votre Pass Projet a déjà servi à créer un projet. Activez un nouveau Pass pour en créer un autre.', action: 'Activer un nouveau Pass' };
          }
        },
        error: () => {},
      });
    }
  }

  activerPass(): void { void this.router.navigate(['/inscription'], { queryParams: { offre: 'pass' } }); }

  choisir(mode: ModeCreation): void {
    if (mode === this.mode) return;
    void this.router.navigate([mode === 'importer' ? '/app/projets/nouveau/import' : '/app/projets/nouveau']);
  }
}
