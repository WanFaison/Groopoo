import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DonneesComponent } from './donnees.component';

describe('DonneesComponent', () => {
  let component: DonneesComponent;
  let fixture: ComponentFixture<DonneesComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [DonneesComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DonneesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
