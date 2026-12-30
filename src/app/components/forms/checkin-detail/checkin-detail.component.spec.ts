import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { QuestionType } from '../../../models/forms.model';
import { AssignmentsApiService, FormAssignment } from '../services/assignments-api.service';
import { FormsApiService } from '../services/forms-api.service';
import { DocumentService } from '../../../service/document.service';
import { SubmissionsApiService } from '../services/submissions-api.service';
import { YoMateService } from '../../../service/yomate.service';
import { FeatureSwitchService } from '../../../service/feature-switch.service';
import { TeamSpaceService } from '../../../service/team-space.service';
import { CheckinDetailComponent, CheckinReviewed, DetailQuestion } from './checkin-detail.component';

/** One check-in as the coach reads it, the same in the inbox and in the client profile (2026-12-03). */
describe('CheckinDetailComponent', () => {
  const words: Record<string, string> = {
    CHECKIN_PHOTOS_ONE: '1 photo', CHECKIN_PHOTOS_MANY: '{{count}} photos', CHK_REMOVED_OPTION: 'Choix retiré',
    CHK_DELTA_SINCE: '{{change}} (avant : {{was}}, le {{date}})', CHK_MARK_REVIEWED: 'Marquer comme relu',
    CHK_REVIEW_AND_NEXT: 'Relu, suivant', CHK_NOT_ANSWERED_TITLE: 'Pas encore rempli', YES: 'Oui', NO: 'Non',
    CHK_COMPARE_PHOTOS: 'Comparer avec le {{date}}', CHK_COMPARE_TITLE: 'Comparer les photos',
  };

  describe('reading the answers', () => {
    // Only the reading helpers: no screen, no request.
    const component: CheckinDetailComponent = Object.create(CheckinDetailComponent.prototype);
    (component as any).translate = { instant: (key: string, params?: any) => (words[key] ?? key).replace('{{count}}', params?.count) };

    const choice: DetailQuestion = { id: 'q1', type: QuestionType.MULTIPLE_CHOICE, label: 'Gêné par', required: true, order: 0, multiple: true,
      options: [{ id: 'o1', label: 'Sommeil' }, { id: 'o2', label: 'Stress' }] };

    it('reads several answers as their labels', () => {
      const answer: any = { questionId: 'q1', type: QuestionType.MULTIPLE_CHOICE, selectedOptionId: 'o2', selectedOptionIds: ['o2', 'o1'] };
      expect(component.optionLabels(choice, answer)).toEqual(['Stress', 'Sommeil']);
      expect(component.answerText(answer, choice)).toBe('Stress, Sommeil');
      expect(component.hasValue(answer)).toBeTrue();
    });

    it('reads a score from 1 to 10 as a score', () => {
      const pain: DetailQuestion = { id: 'q2', type: QuestionType.STAR_RATING, label: 'Douleur', required: true, order: 1, maxStars: 10 };
      expect(component.isScale(pain)).toBeTrue();
      expect(component.answerText({ questionId: 'q2', type: QuestionType.STAR_RATING, rating: 8 } as any, pain)).toBe('8 / 10');
    });

    it('counts the photos, and keeps the text an older app sent', () => {
      const photo: DetailQuestion = { id: 'q3', type: QuestionType.PHOTO, label: 'Photos', required: false, order: 2 };
      const sent: any = { questionId: 'q3', type: QuestionType.PHOTO, photos: [{ pictureId: 'p1' }, { pictureId: 'p2' }] };
      expect(component.hasValue(sent)).toBeTrue();
      expect(component.answerText(sent, photo)).toBe('2 photos');

      const old: any = { questionId: 'q3', type: QuestionType.PHOTO, text: 'pas de photo' };
      expect(component.hasValue(old)).toBeTrue();
      expect(component.answerText(old, photo)).toBe('pas de photo');
    });

    it('reads a number the French way, whatever the client typed, and leaves a sentence as it is', () => {
      (component as any).translate.currentLang = 'fr';
      const weight: DetailQuestion = { id: 'w', type: QuestionType.TEXT, textFormat: 'NUMBER', label: 'Poids', required: true, order: 0 } as any;
      expect(component.answerText({ questionId: 'w', type: QuestionType.TEXT, text: '72.4' } as any, weight)).toBe('72,4');
      expect(component.answerText({ questionId: 'w', type: QuestionType.TEXT, text: '72,45' } as any, weight)).toBe('72,45');
      expect(component.answerText({ questionId: 'w', type: QuestionType.TEXT, text: 'environ 72' } as any, weight)).toBe('environ 72');
      (component as any).translate.currentLang = undefined;
    });
  });

  describe('on screen', () => {
    let fixture: ComponentFixture<CheckinDetailComponent>;
    let component: CheckinDetailComponent;
    let assignments: jasmine.SpyObj<AssignmentsApiService>;
    let yomate: { openChat: jasmine.Spy; available: ReturnType<typeof signal<boolean>> };
    const el = () => fixture.nativeElement as HTMLElement;
    const sent: FormAssignment = {
      id: 'a1', formId: 'f1', ownerId: 'coach', assigneeId: 'c1', status: 'SUBMITTED', submittedAt: '2026-12-01T18:40:00Z',
    } as FormAssignment;

    beforeEach(async () => {
      yomate = { openChat: jasmine.createSpy('openChat'), available: signal(true) };
      assignments = jasmine.createSpyObj<AssignmentsApiService>('AssignmentsApiService',
        ['ownerPreviews', 'reviewAssignment', 'cancelCorrection']);
      assignments.ownerPreviews.and.returnValue(of({
        a1: { assignmentId: 'a1', items: [], note: null, alert: false,
          deltas: [{ questionId: 'w', label: 'Poids', kind: 'NUMBER', current: 72.4, previous: 73.2, previousAt: '2026-11-24T10:00:00Z', maxStars: null }],
          photosBefore: [{ questionId: 'p', previousAt: '2026-11-24T10:00:00Z',
            photos: [{ pictureId: 'old', imageUrl: 'client-progress-pictures/c-compare/old.jpg', pose: 'FRONT' }] }] },
      } as any));
      assignments.reviewAssignment.and.callFake((id: string, feedback: string | null) =>
        of({ ...sent, status: 'REVIEWED', coachFeedback: feedback } as FormAssignment));
      const forms = jasmine.createSpyObj<FormsApiService>('FormsApiService', ['getFormById']);
      forms.getFormById.and.returnValue(of({
        title: 'Bilan',
        questions: [
          { id: 'w', type: 'TEXT', textFormat: 'NUMBER', label: 'Poids (kg)', required: true, order: 0 },
          { id: 'm', type: 'STAR_RATING', label: 'Motivation', required: true, order: 1, maxStars: 10 },
          { id: 'p', type: 'PHOTO', label: 'Photos', required: false, order: 2 },
        ],
      } as any));
      const submissions = jasmine.createSpyObj<SubmissionsApiService>('SubmissionsApiService', ['getByAssignmentId']);
      submissions.getByAssignmentId.and.returnValue(of({ answers: [
        { questionId: 'w', type: QuestionType.TEXT, text: '72.4' },
        { questionId: 'm', type: QuestionType.STAR_RATING, rating: 8 },
        { questionId: 'p', type: QuestionType.PHOTO, photos: [{ pictureId: 'new', imageUrl: 'client-progress-pictures/c-compare/new.jpg', pose: 'FRONT' }] },
      ] } as any));
      const documents = jasmine.createSpyObj('DocumentService', ['getFilesInFolder', 'simpleGenerateFileUrl', 'refreshStoredFileUrl']);
      documents.getFilesInFolder.and.returnValue(of(['https://files.test/b/client-progress-pictures/c-compare/new.jpg?sig=1',
        'https://files.test/b/client-progress-pictures/c-compare/old.jpg?sig=1']));

      await TestBed.configureTestingModule({
        imports: [CheckinDetailComponent, TranslateModule.forRoot()],
        providers: [
          { provide: AssignmentsApiService, useValue: assignments },
          { provide: FormsApiService, useValue: forms },
          { provide: SubmissionsApiService, useValue: submissions },
          { provide: DocumentService, useValue: documents },
          { provide: YoMateService, useValue: yomate },
          { provide: FeatureSwitchService, useValue: { isOn: (code: string) => code === 'ai.yomate' } },
          { provide: TeamSpaceService, useValue: { isTeamSpace: () => false } },
        ],
      }).compileComponents();
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('fr', words);
      translate.use('fr');
      fixture = TestBed.createComponent(CheckinDetailComponent);
      component = fixture.componentInstance;
      component.assignment = sent;
      component.ngOnChanges({ assignment: { currentValue: sent } as any });
      fixture.detectChanges();
    });

    it('shows each answer with its change since last time, read once', () => {
      const text = el().textContent || '';
      expect(text).toContain('Poids (kg)');
      expect(text).toContain('72,4');
      expect(text).toContain('8 / 10');
      expect(el().querySelector('.cd-q__delta')?.textContent).toContain('↓0,8');
      expect(assignments.ownerPreviews).toHaveBeenCalledTimes(1);
    });

    it('puts this week\'s photos beside the previous check-in\'s', () => {
      const compare = el().querySelector<HTMLButtonElement>('.cd-compare');
      expect(compare?.textContent).toContain('Comparer avec le');
      compare!.click();
      fixture.detectChanges();

      const window = el().querySelector('app-checkin-photos-compare');
      expect(window).not.toBeNull();
      const images = Array.from(window!.querySelectorAll('img')).map(img => img.getAttribute('src'));
      expect(images).toEqual(['https://files.test/b/client-progress-pictures/c-compare/old.jpg?sig=1',
        'https://files.test/b/client-progress-pictures/c-compare/new.jpg?sig=1']);
    });

    it('uses the changes the page already read, without asking again', () => {
      assignments.ownerPreviews.calls.reset();
      component.preview = null;
      const other = { ...sent, id: 'a2' } as FormAssignment;
      component.assignment = other;
      component.ngOnChanges({ assignment: { currentValue: other } as any });
      fixture.detectChanges();
      expect(assignments.ownerPreviews).not.toHaveBeenCalled();
      expect(el().querySelector('.cd-q__delta')).toBeNull();
    });

    it('marks it reviewed with the comment, then asks for the next one', () => {
      let done: CheckinReviewed | undefined;
      component.reviewed.subscribe(e => (done = e));
      component.hasNext = true;
      fixture.detectChanges();
      component.feedback = 'Bravo';

      const buttons = Array.from(el().querySelectorAll<HTMLButtonElement>('.cd-actions .cd-btn'));
      expect(buttons.map(b => b.textContent?.trim())).toEqual(['Marquer comme relu', 'Relu, suivant']);
      buttons[1].click();

      expect(assignments.reviewAssignment).toHaveBeenCalledWith('a1', 'Bravo');
      expect(done?.goNext).toBeTrue();
      expect(done?.updated.status).toBe('REVIEWED');
    });

    // G5 2026-12-25: « Demander une correction » no longer hides the answers the client sent.
    it('keeps showing the answers sent while a correction is asked, and cancels the request', () => {
      const sentBack = { ...sent, id: 'a4', status: 'ASSIGNED', submittedAt: undefined,
        correctionRequestedAt: '2026-12-08T10:00:00Z', correctionNote: 'Il manque la photo' } as FormAssignment;
      assignments.cancelCorrection.and.returnValue(of({ ...sentBack, status: 'SUBMITTED', submittedAt: sent.submittedAt,
        correctionRequestedAt: null, correctionNote: null } as FormAssignment));
      let back: FormAssignment | undefined;
      component.correctionCanceled.subscribe(a => (back = a));
      component.assignment = sentBack;
      component.ngOnChanges({ assignment: { currentValue: sentBack } as any });
      fixture.detectChanges();

      const banner = el().querySelector('[data-testid="checkin-correction-pending"]');
      expect(banner).not.toBeNull();
      expect(el().textContent).toContain('72,4');
      expect(el().textContent).toContain('Il manque la photo');
      expect(el().querySelectorAll('.cd-waiting').length).toBe(1); // not « Pas encore rempli »
      banner!.querySelector<HTMLButtonElement>('button')!.click();

      expect(assignments.cancelCorrection).toHaveBeenCalledWith('a4');
      expect(back?.status).toBe('SUBMITTED');
    });

    it('shows the questions only when the check-in is not answered yet', () => {
      const waiting = { ...sent, id: 'a3', status: 'ASSIGNED', submittedAt: undefined } as FormAssignment;
      component.assignment = waiting;
      component.ngOnChanges({ assignment: { currentValue: waiting } as any });
      fixture.detectChanges();
      expect(el().querySelector('.cd-waiting')).not.toBeNull();
      expect(el().querySelector('.cd-feedback')).toBeNull();
      expect(el().querySelector('.cd-actions')).toBeNull();
      expect(el().querySelector('.fenko-ask')).toBeNull(); // nothing to sum up yet
    });

    it('« Résumer les réponses » opens Fenko on these answers (2026-12-29, Fenko lot 2)', () => {
      component.clientName = 'Sami';
      fixture.detectChanges();
      const button = el().querySelector<HTMLButtonElement>('.cd-fenko .fenko-ask')!;
      expect(button.textContent).toContain('YOMATE.ASK_SUMMARY');
      button.click();
      expect(yomate.openChat).toHaveBeenCalledWith('YOMATE.SUGGEST_SUMMARY', { kind: 'CHECK_IN', id: 'a1', label: 'Sami' });
    });
  });
});
