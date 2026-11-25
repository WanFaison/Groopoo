import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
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
  }

  choisir(mode: ModeCreation): void {
    if (mode === this.mode) return;
    void this.router.navigate([mode === 'importer' ? '/app/projets/nouveau/import' : '/app/projets/nouveau']);
  }
}
