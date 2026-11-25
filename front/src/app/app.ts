import { Component, OnInit, inject } from '@angular/core';
import { SessionSyncService } from './core/services/session-sync.service';
import { RouterOutlet } from '@angular/router';
import { LoginComponent } from './core/pages/login/login.component';
import { LoaderComponent } from './core/components/loader/loader.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, LoaderComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit{
  protected title = 'groopoo';

  private sessionSync = inject(SessionSyncService);

  ngOnInit(): void {
    // Prévenir si un autre onglet change de compte (session partagée par le navigateur).
    this.sessionSync.start();
  }
}
