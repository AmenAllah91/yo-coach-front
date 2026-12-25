import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { AssistantSignalService } from 'app/service/assistant-signal.service';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ContactFormManagerComponent } from './contact-form-manager.component';
import { CoachContactForm, ContactFormService, ContactFormTemplates, ContactQuestion } from 'app/service/contact-form.service';
import { WebsiteService } from 'app/service/website.service';
import { DocumentService } from 'app/service/document.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';

/** « Simple » on one page, « Candidature » with pages of questions (2026-12-24). */
describe('ContactFormManagerComponent pages', () => {
  const q = (id: string, pageTitle: string | null = null): ContactQuestion =>
    ({ id, type: 'SHORT_TEXT', label: id, help: '', options: [], required: false, highlight: false, role: null, pageTitle });

  const templates: ContactFormTemplates = {
    templates: [
      { key: 'SIMPLE', layout: 'ONE_PAGE', phoneMode: 'off', title: 'Bonjour', intro: '',
        questions: [{ ...q('message'), type: 'LONG_TEXT', role: 'MESSAGE', label: 'Message' }] },
      { key: 'APPLICATION', layout: 'STEPS', phoneMode: 'required', title: 'Candidature', intro: '',
        questions: [q('age', 'Vous'), q('weight'), q('goal', 'Votre objectif'), q('level')] },
    ],
    readyQuestions: [q('country')],
  } as ContactFormTemplates;

  let saveMine: jasmine.Spy;

  async function create(form: Partial<CoachContactForm>) {
    const value = { slug: 'coach', coachName: 'Julie Martin', message: 'Bonjour', language: 'fr', published: true,
      questions: templates.templates[0].questions, layout: 'ONE_PAGE', ...form } as CoachContactForm;
    saveMine = jasmine.createSpy('saveMine').and.callFake((payload) => of({ ...value, ...payload }));
    await TestBed.configureTestingModule({
      imports: [ContactFormManagerComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideHttpClient(), provideRouter([]),
        { provide: AssistantSignalService, useValue: { on: () => NEVER } },
        { provide: ContactFormService, useValue: { getMine: () => of(value), getTemplates: () => of(templates), getAssistantDraft: () => of(null), saveMine, getPublic: () => of(value) } },
        { provide: WebsiteService, useValue: { getMyLeadsSummary: () => of({ contactForm: 2 }) } },
        { provide: DocumentService, useValue: {} },
        { provide: FeatureSwitchService, useValue: { isOn: () => true } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ContactFormManagerComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('Simple shows one list; Candidature shows its pages under « Page 1 » for name and e-mail', async () => {
    const fixture = await create({});
    const component = fixture.componentInstance;
    const page: HTMLElement = fixture.nativeElement;
    expect(component.currentTemplateKey).toBe('SIMPLE');
    expect(page.querySelectorAll('.cf-page-block').length).toBe(0);

    component.pickTemplate(templates.templates[1]);
    fixture.detectChanges();
    expect(component.currentTemplateKey).toBe('APPLICATION');
    expect(page.querySelectorAll('.cf-page-block').length).toBe(3); // name/e-mail + 2 pages
    expect(component.editorPages.map((p) => p.questions.map((x) => x.id))).toEqual([['age', 'weight'], ['goal', 'level']]);
    expect(component.dirty).toBeTrue();
  });

  it('adds a question to a page, a new page, moves across pages, removes a page, and saves the pages', async () => {
    const fixture = await create({ layout: 'STEPS', questions: templates.templates[1].questions });
    const component = fixture.componentInstance;
    expect(component.dirty).toBeFalse();

    component.toggleAddMenu(0);
    component.addNew('NUMBER');
    expect(component.editorPages[0].questions.length).toBe(3);

    component.toggleAddMenu('new');
    component.addNew('YES_NO');
    expect(component.editorPages.length).toBe(3);
    component.setPageTitle(component.editorPages[2], 'Fin');

    // « goal » opens page 2: moving it up puts it on page 1, and the page start stays in place.
    const goalIndex = component.draft.questions!.findIndex((x) => x.id === 'goal');
    component.move(goalIndex, -1);
    expect(component.editorPages[0].questions.map((x) => x.id)).toContain('goal');
    expect(component.editorPages[1].questions[0].pageTitle).toBe('Votre objectif');

    // Removing the first question of a page keeps the page with the next one.
    const pageTwo = component.editorPages[1];
    component.removeQuestion(pageTwo.questions[0]);
    expect(component.editorPages[1].questions[0].id).toBe('level');
    expect(component.pageTitleOf(component.editorPages[1])).toBe('Votre objectif');
    component.undoRemove();
    expect(component.editorPages[1].questions.length).toBe(2);

    component.removePage(component.editorPages[2]);
    expect(component.editorPages.length).toBe(2);

    component.draft.questions!.forEach((x) => (x.label = x.label || 'Q'));
    component.save();
    const payload = saveMine.calls.mostRecent().args[0];
    expect(payload.pagesSent).toBeTrue();
    expect(payload.questions[0].pageTitle).toBe('Vous');
  });
});
