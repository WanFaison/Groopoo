import { Injectable } from "@angular/core";
import { BehaviorSubject } from "rxjs";

@Injectable({
    providedIn: 'root',
  })
  export class LoadingService {
    private pending = 0;
    private loadingSubject = new BehaviorSubject<boolean>(false);
    loading$ = this.loadingSubject.asObservable();
  
    show() {
      this.pending++;
      this.loadingSubject.next(true);
    }
  
    hide() {
      this.pending = Math.max(0, this.pending - 1);
      this.loadingSubject.next(this.pending > 0);
    }
  }
