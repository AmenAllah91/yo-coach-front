import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { FormsApiService } from '../services/forms-api.service';
import { CHECK_IN_STARTERS } from './check-in-starters';
import { CreateFormComponent } from './create-form.component';
import { TeamApiService } from 'app/service/team-api.service';

/** Ready-made check-in questions (2026-12-03): the coach ticks them instead of writing them. */
describe('CreateFormComponent ready-made questions', () => {
  let api: jasmine.SpyObj<FormsApiService>;
  let fixture: ComponentFixture<CreateFormComponent>;
  let component: CreateFormComponent;

  const el = () => fixture.nativeElement as HTMLElement;
  const boxes = (root: ParentNode = el()) => Array.from(root.querySelectorAll<HTMLInputElement>('.starter-row input'));
  const addButton = (root: ParentNode = el()) => root.querySelector<HTMLButtonElement>('.starter-actions__add')!;

  beforeEach(async () => {
    api = jasmine.createSpyObj<FormsApiService>('FormsApiService', ['getForOwner', 'createForm', 'updateForm', 'getUsage']);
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
      CHECKIN_STARTER_Q_WEIGHT: 'Poids (kg)',
      CHECKIN_STARTER_ADD_ONE: 'Ajouter 1 question',
      CHECKIN_STARTER_ADD_MANY: 'Ajouter {{count}} questions',
      CHECKIN_STARTER_ADD_NONE: 'Cochez au moins une question',
    });
    translate.use('fr');
  });

  /** Built inside each test: the autosave's wait is then the test's own clock in the fakeAsync ones. */
  function open(): void {
    fixture = TestBed.createComponent(CreateFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('opens an empty questionnaire on two plain choices, no ticks', () => {
    open();
    expect(el().querySelector('.start-choice')).not.toBeNull();
    expect(el().querySelector('.fb-emptystate')).toBeNull();
    expect(boxes().length).toBe(0);
    expect(el().querySelectorAll('.start-card__list li').length).toBe(7);
  });

  it('does not save anything before the coach chooses', fakeAsync(() => {
    open();
    tick(2000);
    expect(api.createForm).not.toHaveBeenCalled();
    fixture.destroy();
  }));

  it('puts the model questions in as ordinary questions, then saves', fakeAsync(() => {
    open();
    el().querySelector<HTMLButtonElement>('.start-card--model')!.click();
    fixture.detectChanges();
    tick(2000);

    expect(component.questions.length).toBe(7);
    expect(component.questions.find(q => q.text === 'Poids (kg)')?.type).toBe('number');
    expect(el().querySelector('.start-choice')).toBeNull();
    expect(api.createForm).toHaveBeenCalledTimes(1);
    expect(api.createForm.calls.mostRecent().args[0].questions?.length).toBe(7);
    // This editor knows the 2026-12-03 settings: the server doesn't have to protect them.
    expect((api.createForm.calls.mostRecent().args[0] as any).editorVersion).toBe(2);
    fixture.destroy();
  }));

  it('opens the add-question menu straight away when the coach chooses the blank page', fakeAsync(() => {
    open();
    el().querySelector<HTMLButtonElement>('.start-card--blank')!.click();
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    expect(el().querySelector('.start-choice')).toBeNull();
    expect(el().querySelector('.fb-emptystate')).not.toBeNull();
    expect(component.showQuestionSidebar).toBeTrue();
    fixture.destroy();
  }));

  it('opens the window from the menu with nothing ticked', () => {
    open();
    component.skipStarters();
    component.openStarterModal();
    fixture.detectChanges();

    const modal = el().querySelector('.starter-modal')!;
    expect(boxes(modal).length).toBe(CHECK_IN_STARTERS.length);
    expect(boxes(modal).some(b => b.checked)).toBeFalse();
  });

  it('offers in the window only the ones not added yet', () => {
    open();
    component.useModel();
    fixture.detectChanges();
    component.openStarterModal();
    fixture.detectChanges();

    const modal = el().querySelector('.starter-modal')!;
    expect(boxes(modal).length).toBe(CHECK_IN_STARTERS.length - 7);
    expect(boxes(modal).some(b => b.checked)).toBeFalse();
    expect(addButton(modal).disabled).toBeTrue();
    expect(addButton(modal).textContent!.trim()).toBe('Cochez au moins une question');

    boxes(modal)[0].click();
    fixture.detectChanges();
    addButton(modal).click();
    fixture.detectChanges();

    expect(component.questions.length).toBe(8);
    expect(el().querySelector('.starter-modal')).toBeNull();
  });

  it('drops the ready-made entry from the add-question menu once every one is in', () => {
    open();
    component.starterBlocks.forEach(b => component.isStarterBlockAllPicked(b.id) || component.toggleStarterBlock(b.id));
    component.addStarters();
    component.showQuestionSidebar = true;
    fixture.detectChanges();

    expect(component.questions.length).toBe(CHECK_IN_STARTERS.length);
    expect(el().querySelector('.question-type-menu')).not.toBeNull();
    expect(el().querySelector('.question-type-item--starter')).toBeNull();
  });
});
