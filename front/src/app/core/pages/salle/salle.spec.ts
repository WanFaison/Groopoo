import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Salle } from './salle';

describe('Salle', () => {
  let component: Salle;
  let fixture: ComponentFixture<Salle>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [Salle]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Salle);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
