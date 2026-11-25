import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { LogUser } from '../../models/user.model';
import { FootComponent } from '../foot/foot.component';
import { AuthServiceImpl } from '../../services/impl/auth.service.impl';
import { ProfilesComponent } from "../../pages/profiles/profiles.component";
import { Router } from '@angular/router';
import { ArchProfComponent } from "../../pages/arch-prof/arch-prof.component";
import { PermissionsComponent } from "../../pages/permissions/permissions.component";

@Component({
    selector: 'app-user-menu',
    imports: [CommonModule, FootComponent, ProfilesComponent, ArchProfComponent, PermissionsComponent],
    templateUrl: './user-menu.component.html',
    styleUrl: './user-menu.component.css'
})
export class UserMenuComponent implements OnInit{
  state:any = 0;
  user?:LogUser;
  constructor(private router:Router, private authService:AuthServiceImpl){}

  ngOnInit(): void {
    this.user = this.authService.getUser();
    if(this.user?.role != 'ROLE_ADMIN'){
      this.router.navigate(['/app/not-found'])
    }

    if(typeof window !== 'undefined' && localStorage){
      const stored = parseInt(localStorage.getItem('userMenu') || '0', 10);
      this.state = [0, 1, 2].includes(stored) ? stored : 0;
    }
  }

  changeState(num: number) {
    this.state = num;
    localStorage.setItem('userMenu', this.state);
  }

}
