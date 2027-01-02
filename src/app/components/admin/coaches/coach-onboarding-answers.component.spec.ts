import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from '@env/environment';
import { CoachOnboardingAnswersComponent, answerRows } from './coach-onboarding-answers.component';

describe('Coach sign-up answers (admin)', () => {
  let http: HttpTestingController;
  const url = `${environment.baseApiUrl}/api/admin/coaches/coach/onboarding`;
  const state: any = {
    coachId: 'coach', completed: true, coachRole: 'PERSONAL_TRAINER', coachRoles: ['PERSONAL_TRAINER', 'OTHER'], coachRoleOther: 'Kiné',
    coachingMode: '', coachingModes: [], activeClientsRange: 'ONE_TO_FIVE', hasLaptop: 'NO', managementTools: ['WHATSAPP_MESSENGER'],
    biggestChallenge: 'TIME_MANAGEMENT', businessGoals: [], targetClientsRange: '', country: 'Tunisia', timezone: 'Africa/Tunis', language: 'French',
  };
  beforeEach(() => { TestBed.configureTestingModule({ imports: [CoachOnboardingAnswersComponent, HttpClientTestingModule, TranslateModule.forRoot()] }); http = TestBed.inject(HttpTestingController); });
  afterEach(() => http.verify());

  it('shows every answer, the « Autre » text and the questions skipped', () => {
    const f = TestBed.createComponent(CoachOnboardingAnswersComponent); f.componentInstance.coachId = 'coach'; f.componentInstance.ngOnChanges();
    http.expectOne(url).flush(state); f.detectChanges();
    const text = f.nativeElement.textContent;
    expect(text).toContain('COACH_ONBOARDING.ROLE.PERSONAL_TRAINER');
    expect(text).toContain('COACH_ONBOARDING.OTHER');
    expect(text).toContain('« Kiné »');
    expect(text).toContain('COACH_ONBOARDING.LAPTOP.NO');
    expect(text).toContain('COACH_ONBOARDING.TOOLS.WHATSAPP');
    expect(text).toContain('COACH_ONBOARDING_SKIPPED');
    expect(text).toContain('Tunisia');
  });

  it('says so when the coach never answered (204)', () => {
    const f = TestBed.createComponent(CoachOnboardingAnswersComponent); f.componentInstance.coachId = 'coach'; f.componentInstance.ngOnChanges();
    http.expectOne(url).flush(null, { status: 204, statusText: 'No Content' }); f.detectChanges();
    expect(f.nativeElement.textContent).toContain('COACH_ONBOARDING_NONE');
  });

  it('reads one answer saved before several were allowed as a list of one', () => {
    const rows = answerRows({ ...state, coachRoles: undefined, coachRole: 'GYM_OWNER', biggestChallenges: undefined });
    expect(rows[0].answers).toEqual(['COACH_ONBOARDING.ROLE.GYM_OWNER']);
    expect(rows[5].answers).toEqual(['COACH_ONBOARDING.CHALLENGE.TIME_MANAGEMENT']);
  });

  it('a coach who signed up after 2027-01-02: only the 3 questions still asked, a retired one only when answered', () => {
    const after = { ...state, hasLaptop: '', managementTools: [], biggestChallenge: '', biggestChallenges: [], businessGoals: [], targetClientsRange: '' };
    expect(answerRows(after).map((r) => r.question)).toEqual(['COACH_ONBOARDING.QUESTIONS.ROLE', 'COACH_ONBOARDING.QUESTIONS.MODE', 'COACH_ONBOARDING.QUESTIONS.ACTIVE_CLIENTS']);
    expect(answerRows({ ...after, businessGoals: ['SAVE_TIME'] }).map((r) => r.question)).toContain('COACH_ONBOARDING.QUESTIONS.GOALS');
  });
});
