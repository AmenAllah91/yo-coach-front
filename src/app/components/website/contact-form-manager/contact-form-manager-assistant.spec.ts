import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ContactFormManagerComponent } from './contact-form-manager.component';
import { CoachContactForm, ContactFormAssistantDraft, ContactFormService, ContactQuestion } from 'app/service/contact-form.service';
import { WebsiteService } from 'app/service/website.service';
import { DocumentService } from 'app/service/document.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';

/** Contact form by ChatGPT / Claude (2026-12-24): « Appliquer » fills the editor, saving clears the draft. */
describe('ContactFormManagerComponent prepared by ChatGPT / Claude', () => {
  const q = (id: string, pageTitle: string | null = null): ContactQuestion =>
    ({ id, type: 'SHORT_TEXT', label: id, help: '', options: [], required: false, highlight: false, role: null, pageTitle });

  const prepared: ContactFormAssistantDraft = {
    template: 'APPLICATION', layout: 'STEPS', title: 'Rejoindre mon coaching', intro: '3 minutes',
    questions: [q('age', 'Vous'), q('weight'), q('goal', 'Votre objectif')],
    phoneMode: 'required', style: 'SPLIT', theme: 'DARK', accentColor: '#7c3aed', language: 'en',
  };

  let saveMine: jasmine.Spy;
  let deleteAssistantDraft: jasmine.Spy;

  async function create(draft: ContactFormAssistantDraft | null) {
    const value = { slug: 'coach', coachName: 'Julie Martin', message: 'Bonjour', language: 'fr', published: true,
      questions: [{ ...q('message'), type: 'LONG_TEXT', role: 'MESSAGE' }], layout: 'ONE_PAGE' } as CoachContactForm;
    saveMine = jasmine.createSpy('saveMine').and.callFake((payload) => of({ ...value, ...payload }));
    deleteAssistantDraft = jasmine.createSpy('deleteAssistantDraft').and.returnValue(of(undefined));
    await TestBed.configureTestingModule({
      imports: [ContactFormManagerComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideHttpClient(), provideRouter([]),
        { provide: ContactFormService, useValue: {
          getMine: () => of(value), getTemplates: () => of({ templates: [], readyQuestions: [] }),
          getAssistantDraft: () => of(draft), deleteAssistantDraft, saveMine, getPublic: () => of(value) } },
        { provide: WebsiteService, useValue: { getMyLeadsSummary: () => of({ contactForm: 0 }) } },
        { provide: DocumentService, useValue: {} },
        { provide: FeatureSwitchService, useValue: { isOn: () => true } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ContactFormManagerComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('shows the banner, applies everything, and clears the draft only after saving', async () => {
    const fixture = await create(prepared);
    const page = fixture.componentInstance;
    expect(fixture.nativeElement.querySelector('.cf-assistant')).not.toBeNull();

    (fixture.nativeElement.querySelector('.cf-assistant__apply') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(page.draft.layout).toBe('STEPS');
    expect(page.draft.message).toBe('Rejoindre mon coaching');
    expect(page.draft.intro).toBe('3 minutes');
    expect(page.draft.questions!.map((item) => item.pageTitle)).toEqual(['Vous', null, 'Votre objectif']);
    expect(page.phoneMode).toBe('required');
    expect(page.draft.style).toBe('SPLIT');
    expect(page.draft.theme).toBe('DARK');
    expect(page.draft.accentColor).toBe('#7C3AED');
    expect(page.draft.language).toBe('en');
    expect(deleteAssistantDraft).not.toHaveBeenCalled();
    expect(page.canSave).toBeTrue();

    page.save();
    expect(saveMine).toHaveBeenCalledTimes(1);
    expect(deleteAssistantDraft).toHaveBeenCalledTimes(1);
    expect(page.assistantApplied).toBeFalse();
  });

  it('« Ignorer » removes it without touching the form', async () => {
    const fixture = await create(prepared);
    const page = fixture.componentInstance;
    (fixture.nativeElement.querySelector('.cf-assistant__ignore') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(deleteAssistantDraft).toHaveBeenCalledTimes(1);
    expect(page.draft.layout).toBe('ONE_PAGE');
    expect(page.draft.message).toBe('Bonjour');
    expect(fixture.nativeElement.querySelector('.cf-assistant')).toBeNull();
  });

  it('« Annuler » after « Appliquer » brings the saved form and the banner back', async () => {
    const fixture = await create(prepared);
    const page = fixture.componentInstance;
    page.applyAssistantDraft();
    page.cancelChanges();
    fixture.detectChanges();
    expect(page.draft.layout).toBe('ONE_PAGE');
    expect(page.assistantDraft).toBe(prepared);
    expect(fixture.nativeElement.querySelector('.cf-assistant__apply')).not.toBeNull();
    expect(deleteAssistantDraft).not.toHaveBeenCalled();
  });

  it('no banner without a prepared form', async () => {
    const fixture = await create(null);
    expect(fixture.nativeElement.querySelector('.cf-assistant')).toBeNull();
  });
});
