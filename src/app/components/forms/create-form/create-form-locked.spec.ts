import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { TeamLibraryService } from 'app/service/team-library.service';
import { FormsApiService } from '../services/forms-api.service';
import { CreateFormComponent } from './create-form.component';

/** A check-in of the team, opened by an assistant who may not change the library (2026-12-24): read, copied, never saved. */
describe('CreateFormComponent: a model of the team, read only', () => {
  let api: jasmine.SpyObj<FormsApiService>;
  let fixture: ComponentFixture<CreateFormComponent>;
  let form: any;

  async function open(locked: boolean): Promise<HTMLElement> {
    api = jasmine.createSpyObj<FormsApiService>('FormsApiService', ['getForOwner', 'createForm', 'updateForm', 'getUsage']);
    api.getForOwner.and.returnValue(of(form));
    api.createForm.and.returnValue(of({ id: 'copy' } as any));
    api.getUsage.and.returnValue(of(null as any));
    const library = { load: () => undefined, locked: () => locked, authorName: () => 'Karim', lockedTitleKey: () => 'TEAM_LIBRARY.READ_ONLY_TITLE' };
    await TestBed.configureTestingModule({
      imports: [CreateFormComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'f1' }), queryParamMap: convertToParamMap({}) } } },
        { provide: FormsApiService, useValue: api },
        { provide: TeamLibraryService, useValue: library },
        { provide: ToastrService, useValue: jasmine.createSpyObj('ToastrService', ['success', 'error', 'info', 'warning']) },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CreateFormComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  beforeEach(() => {
    form = { id: 'f1', title: 'Bilan', status: 'PUBLISHED', showInSignup: true,
      questions: [{ id: 'q1', type: 'YES_NO', label: 'Bien dormi ?', required: true, order: 0 }] };
  });

  it('shows the banner, no save button, and saves nothing', async () => {
    const el = await open(true);
    expect(el.querySelector('.cf-locked')).not.toBeNull();
    expect(el.querySelector('.fb-savebtn')).toBeNull();
    expect(el.querySelector('.fb-content')!.hasAttribute('inert')).toBeTrue();
    fixture.componentInstance.triggerAutoSave();
    fixture.componentInstance.saveForm();
    expect(fixture.componentInstance.pendingChanges).toBeFalse();
    expect(api.updateForm).not.toHaveBeenCalled();
  });

  it('« Dupliquer » makes the assistant\'s copy, never the sign-up check-in', async () => {
    const el = await open(true);
    spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    el.querySelector<HTMLButtonElement>('.cf-locked__btn')!.click();
    const copy = api.createForm.calls.mostRecent().args[0] as any;
    expect(copy.title).toBe('Bilan (COPY)');
    expect(copy.showInSignup).toBeFalse();
    expect(copy.status).toBe('PUBLISHED');
    expect(copy.questions.length).toBe(1);
  });

  it('a check-in the person may change opens as before', async () => {
    const el = await open(false);
    expect(el.querySelector('.cf-locked')).toBeNull();
    expect(el.querySelector('.fb-savebtn')).not.toBeNull();
    expect(el.querySelector('.fb-content')!.hasAttribute('inert')).toBeFalse();
  });
});
