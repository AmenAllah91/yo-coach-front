import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';

import { ClientWorkoutsComponent } from './client-workouts.component';

describe('ClientWorkoutsComponent', () => {
  let component: ClientWorkoutsComponent;
  let fixture: ComponentFixture<ClientWorkoutsComponent>;

  beforeEach(async () => {
    // What the page needs to be built: the server, the route, the texts and its icons.
    await TestBed.configureTestingModule({
      imports: [ClientWorkoutsComponent, HttpClientTestingModule, RouterTestingModule, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [{
        provide: ActivatedRoute,
        useValue: { paramMap: of(convertToParamMap({})), queryParamMap: of(convertToParamMap({})), queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}), queryParams: {} } },
      }],
    })
    .compileComponents();

    fixture = TestBed.createComponent(ClientWorkoutsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
