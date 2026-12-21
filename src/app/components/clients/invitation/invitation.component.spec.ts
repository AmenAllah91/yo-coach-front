import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { InvitationComponent } from './invitation.component';
import { InvitationService } from '../../../service/invitation.service';
import { LanguageService } from 'app/service/language.service';
import { AuthService } from '@config/auth.service';
import { CoachingAccessService } from '../../../service/coaching-access.service';

describe('InvitationComponent', () => {
  let component: InvitationComponent;
  let fixture: ComponentFixture<InvitationComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InvitationComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ token: 'tok' }), queryParamMap: convertToParamMap({}) } } },
        { provide: InvitationService, useValue: { getInvitationByToken: () => of({ coachName: 'Karim', gymName: null, status: 'PENDING' }) } },
        { provide: LanguageService, useValue: { getCurrentLanguage: () => 'en', setLanguage: () => undefined } },
        { provide: AuthService, useValue: { isLoggedIn: () => false } },
        { provide: CoachingAccessService, useValue: { refresh: () => Promise.resolve() } },
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(InvitationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and show the invitation', () => {
    expect(component).toBeTruthy();
    expect(component.invitation?.coachName).toBe('Karim');
    expect(component.loadError).toBeFalse();
  });
});
