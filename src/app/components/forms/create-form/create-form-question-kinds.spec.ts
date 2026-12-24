import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { FormDetails, FormsApiService } from '../services/forms-api.service';
import { isQuestionValid } from './check-in-form-validation';
import { CreateFormComponent } from './create-form.component';
import { TeamApiService } from 'app/service/team-api.service';

/** Three more question kinds in the editor (2026-12-03): several answers, a score from 1 to 10, progress photos. */
describe('CreateFormComponent question kinds', () => {
  let fixture: ComponentFixture<CreateFormComponent>;
  let component: CreateFormComponent;
  const el = () => fixture.nativeElement as HTMLElement;
  const payload = () => (component as any).buildPayload('UNSAVED');

  beforeEach(async () => {
    const api = jasmine.createSpyObj<FormsApiService>('FormsApiService', ['getForOwner', 'createForm', 'updateForm', 'getUsage']);
    api.createForm.and.returnValue(of({ id: 'f1' } as any));
    api.updateForm.and.returnValue(of({} as any));
    api.getUsage.and.returnValue(of(null as any));
    await TestBed.configureTestingModule({
      imports: [CreateFormComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } } },
        { provide: FormsApiService, useValue: api },
        { provide: TeamApiService, useValue: { authors: () => of([]) } },
        { provide: ToastrService, useValue: jasmine.createSpyObj('ToastrService', ['success', 'error', 'info', 'warning']) },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', {
      PHOTO_QUESTION_LABEL: 'Photos de progression',
      CHECKIN_MULTIPLE_ANSWERS: 'Plusieurs réponses possibles',
      CHECKIN_SCALE_1_10: 'Note de 1 à 10',
    });
    translate.use('fr');
    fixture = TestBed.createComponent(CreateFormComponent);
    component = fixture.componentInstance;
    component.skipStarters();
    fixture.detectChanges();
  });

  it('offers progress photos in the add-question menu and saves them as PHOTO', () => {
    component.showQuestionSidebar = true;
    fixture.detectChanges();
    const item = Array.from(el().querySelectorAll<HTMLButtonElement>('.question-type-item'))
      .find(button => button.textContent?.includes('Photos de progression'));
    expect(item).toBeDefined();

    item!.click();
    fixture.detectChanges();

    expect(component.questions[0].type).toBe('progress-photo');
    expect(el().querySelectorAll('.q-photos__slot').length).toBe(3);
    expect(payload().questions[0].type).toBe('PHOTO');
  });

  it('a choice takes several answers once the switch is on', () => {
    component.addQuestion('multiple-choice');
    fixture.detectChanges();
    expect(payload().questions[0].multiple).toBeUndefined();

    const toggle = el().querySelector<HTMLInputElement>('.q-kind-toggle input')!;
    toggle.click();
    fixture.detectChanges();

    expect(component.questions[0].multiple).toBeTrue();
    expect(payload().questions[0].multiple).toBeTrue();
    expect(el().querySelector('.q-radio--box')).not.toBeNull();
  });

  it('a rating is 5 stars or a score from 1 to 10', () => {
    component.addQuestion('star-rating');
    fixture.detectChanges();
    expect(payload().questions[0].maxStars).toBe(5);

    const ten = Array.from(el().querySelectorAll<HTMLButtonElement>('.q-scale-switch button'))
      .find(button => button.textContent?.includes('1 à 10'))!;
    ten.click();
    fixture.detectChanges();

    expect(payload().questions[0].maxStars).toBe(10);
    expect(el().querySelectorAll('.q-scale--ten .q-scale__item').length).toBe(10);
    expect(isQuestionValid({ ...component.questions[0], text: 'Douleur' })).toBeTrue();
  });

  it('reads the three kinds back from a saved check-in', () => {
    const form: FormDetails = {
      title: 'Bilan',
      questions: [
        { id: 'q1', type: 'MULTIPLE_CHOICE', label: 'Gêné par', required: true, order: 0, multiple: true,
          options: [{ id: 'o1', label: 'Sommeil' }, { id: 'o2', label: 'Stress' }] },
        { id: 'q2', type: 'STAR_RATING', label: 'Douleur', required: true, order: 1, maxStars: 10 },
        { id: 'q3', type: 'PHOTO', label: 'Tes photos', required: false, order: 2 },
        { id: 'q4', type: 'STAR_RATING', label: 'Sommeil', required: true, order: 3 },
      ],
    };
    (component as any).patchFromBackend(form);

    expect(component.questions.map(q => q.type)).toEqual(['multiple-choice', 'star-rating', 'progress-photo', 'star-rating']);
    expect(component.questions[0].multiple).toBeTrue();
    expect(component.questions[1].maxStars).toBe(10);
    expect(component.questions[3].maxStars).toBe(5);
    const saved = payload().questions;
    expect(saved[0].multiple).toBeTrue();
    expect(saved[1].maxStars).toBe(10);
    expect(saved[2].type).toBe('PHOTO');
  });

  it('a number can fill the client\'s body measurements (weight or waist)', () => {
    component.addQuestion('number');
    fixture.detectChanges();
    expect(payload().questions[0].measurement).toBeUndefined();

    const select = el().querySelector<HTMLSelectElement>('.q-measure__select')!;
    expect(select.options.length).toBe(3);
    select.value = select.options[1].value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(component.questions[0].measurement).toBe('BODYWEIGHT');
    expect(payload().questions[0].measurement).toBe('BODYWEIGHT');
    expect(payload().questions[0].textFormat).toBe('NUMBER');
  });

  it('reads the measurement back only on a number question', () => {
    const form: FormDetails = {
      title: 'Bilan',
      questions: [
        { id: 'q1', type: 'TEXT', textFormat: 'NUMBER', label: 'Tour de taille', required: false, order: 0, measurement: 'WAIST' },
        { id: 'q2', type: 'TEXT', label: 'Note', required: false, order: 1, measurement: 'BODYWEIGHT' },
      ],
    };
    (component as any).patchFromBackend(form);

    expect(component.questions[0].measurement).toBe('WAIST');
    expect(component.questions[1].measurement).toBeUndefined();
    expect(payload().questions[0].measurement).toBe('WAIST');
    expect(payload().questions[1].measurement).toBeUndefined();
  });
});
