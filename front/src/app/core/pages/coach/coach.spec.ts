import { applicationTestProviders } from '../../../../testing/providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Coach } from './coach';

describe('Coach', () => {
  let component: Coach;
  let fixture: ComponentFixture<Coach>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      providers: applicationTestProviders(),
      imports: [Coach]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Coach);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
