import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { of, throwError } from 'rxjs';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { DocumentService } from 'app/service/document.service';
import { ProgressPicturesService } from 'app/service/progress-pictures.service';
import { UsersService } from 'app/service/users.service';
import { dateKey } from 'app/components/clients/shared/client-plan-utils';
import { AssignmentsApiService, FormAssignment } from '../services/assignments-api.service';
import { FormsApiService } from '../services/forms-api.service';
import { SubmissionsApiService } from '../services/submissions-api.service';
import { pagesOf } from '../checkin-pages';
import { MyAssignmentsComponent } from './my-assignments.component';

/**
 * 2026-12-25: the client's check-ins list. A check-in the coach cancelled came back after the client sent another one
 * (in red, « missed »); a failed load showed Angular's technical text.
 */
describe('MyAssignmentsComponent list (cancelled check-ins, load error)', () => {
  let component: MyAssignmentsComponent;
  let rows: FormAssignment[];
  let api: { pageMyAssignments: jasmine.Spy; getInsights: jasmine.Spy };

  const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return dateKey(date); };
  const row = (id: string, status: string, offset: number): FormAssignment =>
    ({ id, formId: 'f1', formName: 'Bilan', ownerId: 'coach', assigneeId: 'c1', status, dueAt: day(offset), assignedAt: day(offset) } as FormAssignment);

  beforeEach(() => {
    rows = [row('sent', 'SUBMITTED', -1), row('cancelled', 'CANCELED', -3), row('today', 'ASSIGNED', 0)];
    api = {
      pageMyAssignments: jasmine.createSpy('pageMyAssignments').and.callFake(() => of({ content: rows.map(item => ({ ...item })), totalPages: 1 })),
      getInsights: jasmine.createSpy('getInsights').and.returnValue(of(null)),
    };
    TestBed.configureTestingModule({
      imports: [MyAssignmentsComponent, TranslateModule.forRoot(), FeatherModule.pick({})],
      providers: [
        { provide: AssignmentsApiService, useValue: api },
        { provide: FormsApiService, useValue: {} },
        { provide: SubmissionsApiService, useValue: { submit: () => of({}) } },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: ClientThemeService, useValue: { ensureLoaded: () => undefined } },
        { provide: UsersService, useValue: {} },
        { provide: DocumentService, useValue: {} },
        { provide: ProgressPicturesService, useValue: {} },
      ],
    });
    // French, whatever the language of the browser running the tests.
    TestBed.inject(TranslateService).currentLang = 'fr';
    // Logic only (no ngOnInit, no template).
    component = TestBed.createComponent(MyAssignmentsComponent).componentInstance;
  });

  it('leaves out a cancelled check-in on opening', () => {
    component.loadPage();
    expect(component.assignments.map(item => item.id)).toEqual(['sent', 'today']);
  });

  it('a cancelled check-in does not come back, nor shows « missed », after the client sends another one', () => {
    component.loadPage();
    component.selected = component.assignments.find(item => item.id === 'today')!;
    component.form = { title: 'Bilan', questions: [] } as any;
    component.pages = pagesOf(null, 'Bilan');
    component.answers = [];
    // The server now has today's check-in sent, and still lists the cancelled one (status CANCELED).
    rows = rows.map(item => item.id === 'today' ? { ...item, status: 'SUBMITTED' } as FormAssignment : item);

    component.submit();

    expect(api.pageMyAssignments).toHaveBeenCalledTimes(2);
    expect(component.assignments.map(item => item.id)).toEqual(['sent', 'today']);
    expect(component.history.marks[day(-3)]).toBeUndefined();
    expect(Object.values(component.history.marks)).not.toContain('missed');
  });

  it('a failed load shows plain words, not « Http failure response for … »', () => {
    api.pageMyAssignments.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500, url: 'https://api.test/api/v1/assignments/me/page' })));
    component.loadPage();
    expect(component.error).toBe('Une erreur est survenue');
  });

  it('keeps a message the server wrote for the client', () => {
    api.pageMyAssignments.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { message: 'Votre coaching est en pause.' } })));
    component.loadPage();
    expect(component.error).toBe('Votre coaching est en pause.');
  });
});
