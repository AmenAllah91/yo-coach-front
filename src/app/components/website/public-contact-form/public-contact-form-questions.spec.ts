import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';
import { CoachContactForm, ContactFormService, ContactQuestion } from 'app/service/contact-form.service';
import { PublicContactFormComponent } from './public-contact-form.component';

/** The coach's questions, on one page or one at a time (2026-12-21). */
describe('PublicContactFormComponent questions', () => {
  let submitLead: jasmine.Spy;

  const q = (id: string, type: ContactQuestion['type'], required: boolean, options: string[] = [], role: string | null = null): ContactQuestion =>
    ({ id, type, label: id, options, required, highlight: false, role });

  const questions: ContactQuestion[] = [
    q('age', 'NUMBER', true),
    q('goal', 'SINGLE_CHOICE', true, ['Muscle', 'Gras']),
    q('blockers', 'MULTI_CHOICE', false, ['Temps', 'Nutrition']),
    q('motivation', 'SCALE', true),
    q('ready', 'YES_NO', true),
    q('message', 'LONG_TEXT', false, [], 'MESSAGE'),
  ];

  const form: CoachContactForm = {
    slug: 'coach', coachName: 'Julie Martin', message: 'Candidature', language: 'fr', published: true,
    questions, layout: 'ONE_PAGE',
  };

  async function create(value: CoachContactForm) {
    submitLead = jasmine.createSpy('submitLead').and.returnValue(of(undefined));
    await TestBed.configureTestingModule({
      imports: [PublicContactFormComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideHttpClient(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ slug: 'coach' }) } } },
        { provide: ContactFormService, useValue: { getPublic: () => of(value), submitLead } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PublicContactFormComponent);
    fixture.detectChanges();
    return fixture;
  }

  function fillContact(component: PublicContactFormComponent) {
    component.lead.fullName = 'Jane Doe';
    component.lead.email = 'jane@example.com';
    component.lead.termsAccepted = true;
  }

  it('rates like the check-ins: 5 stars or 1 to 10, and 0 to 10 for an older form', async () => {
    const stars = { ...q('stars', 'SCALE', true), scaleMax: 5 };
    const ten = { ...q('ten', 'SCALE', true), scaleMax: 10 };
    const old = q('old', 'SCALE', true);
    const fixture = await create({ ...form, questions: [stars, ten, old] });
    const page: HTMLElement = fixture.nativeElement;
    const marks = (id: string) => Array.from(page.querySelectorAll<HTMLElement>(`[data-question="${id}"] .scale__marks button`));
    expect(marks('stars').map((b) => b.textContent!.trim())).toEqual(['★', '★', '★', '★', '★']);
    expect(marks('ten').map((b) => b.textContent!.trim())).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    expect(marks('old').length).toBe(11);

    marks('stars')[3].click();
    fixture.detectChanges();
    expect(marks('stars').filter((b) => b.classList.contains('is-lit')).length).toBe(4);
    expect(fixture.componentInstance.answers['stars']).toBe('4');
    expect(page.querySelector('[data-question="stars"] .scale__ends')).toBeNull();
  });

  it('shows every question on one page and sends the answers in order', async () => {
    const fixture = await create(form);
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelectorAll('[data-question]').length).toBe(6);
    const component = fixture.componentInstance;
    fillContact(component);
    component.submit();
    expect(submitLead).not.toHaveBeenCalled();
    expect(component.shownError(questions[0])).toBe('CF_ERROR_REQUIRED');

    component.answers['age'] = 'trente';
    expect(component.questionError(questions[0])).toBe('CF_ERROR_NUMBER');
    component.answers['age'] = '31';
    component.choose(questions[1], 'Gras');
    component.choose(questions[2], 'Nutrition');
    component.choose(questions[2], 'Temps');
    component.choose(questions[2], 'Nutrition');
    component.choose(questions[3], '9');
    component.choose(questions[4], 'YES');
    component.answers['message'] = '  À bientôt ';
    component.submit();

    const payload = submitLead.calls.mostRecent().args[1];
    expect(payload.answers).toEqual([
      { questionId: 'age', values: ['31'] },
      { questionId: 'goal', values: ['Gras'] },
      { questionId: 'blockers', values: ['Temps'] },
      { questionId: 'motivation', values: ['9'] },
      { questionId: 'ready', values: ['YES'] },
      { questionId: 'message', values: ['À bientôt'] },
    ]);
    expect(payload.message).toBe('À bientôt');
  });

  it('a form from before (no questions) still asks one required message', async () => {
    const fixture = await create({ ...form, questions: undefined, layout: undefined });
    const component = fixture.componentInstance;
    expect(component.questions.length).toBe(1);
    fillContact(component);
    component.submit();
    expect(submitLead).not.toHaveBeenCalled();
    component.answers['message'] = 'Bonjour';
    component.submit();
    expect(submitLead.calls.mostRecent().args[1].message).toBe('Bonjour');
  });

  it('one question at a time: welcome, contact, then each question; a missing answer stops on its screen', async () => {
    const fixture = await create({ ...form, layout: 'STEPS' });
    const component = fixture.componentInstance;
    const page: HTMLElement = fixture.nativeElement;
    expect(component.step).toBe(0);
    expect(page.textContent).toContain('CF_START');

    component.start();
    fixture.detectChanges();
    expect(page.querySelector('#fullName')).not.toBeNull();
    component.next();
    expect(component.step).toBe(1); // name and e-mail first
    fillContact(component);
    component.next();
    expect(component.step).toBe(2);
    expect(component.stepQuestions[0]?.id).toBe('age');
    component.next();
    expect(component.step).toBe(2); // required
    component.answers['age'] = '30';
    component.next();
    expect(component.stepQuestions[0]?.id).toBe('goal');
    component.back();
    expect(component.stepQuestions[0]?.id).toBe('age');

    component.step = component.stepCount;
    fixture.detectChanges();
    expect(page.querySelector('.submit[type=submit]')).not.toBeNull();
    component.submit();
    expect(submitLead).not.toHaveBeenCalled();
    expect(component.stepQuestions[0]?.id).toBe('goal'); // back to the first unanswered one
  });

  it('page by page: the questions of one page are shown together, under its title', async () => {
    const paged = questions.map((question) => ({ ...question }));
    paged[0].pageTitle = 'Vous';
    paged[3].pageTitle = 'Votre coaching';
    const fixture = await create({ ...form, layout: 'STEPS', questions: paged });
    const component = fixture.componentInstance;
    expect(component.stepCount).toBe(3); // contact, then 2 pages
    component.start();
    fillContact(component);
    component.next();
    fixture.detectChanges();
    expect(component.stepQuestions.map((question) => question.id)).toEqual(['age', 'goal', 'blockers']);
    expect(fixture.nativeElement.querySelector('.step-title').textContent).toContain('Vous');
    component.answers['age'] = '30';
    component.next();
    expect(component.step).toBe(2); // « goal » is required, on the same page
    component.answers['goal'] = 'Muscle';
    component.next();
    expect(component.stepQuestions.map((question) => question.id)).toEqual(['motivation', 'ready', 'message']);
    expect(component.isLastStep).toBeTrue();
  });

  it('uses the coach color and background', async () => {
    const fixture = await create({ ...form, accentColor: '#FFDD00', theme: 'DARK' });
    const main: HTMLElement = fixture.nativeElement.querySelector('main');
    expect(main.style.getPropertyValue('--cf-accent')).toBe('#FFDD00');
    expect(fixture.componentInstance.accentText).toBe('#111827'); // dark text on a light color
    expect(main.style.colorScheme).toBe('dark');
  });

  it('takes the Branding color and logo when the form has no color of its own', async () => {
    const fixture = await create({ ...form, brandColor: '#E63946', brandLogo: 'https://files.test/logo.png' });
    const main: HTMLElement = fixture.nativeElement.querySelector('main');
    expect(main.style.getPropertyValue('--cf-accent')).toBe('#E63946');
    const logo: HTMLImageElement = fixture.nativeElement.querySelector('.avatar img');
    expect(logo.getAttribute('src')).toBe('https://files.test/logo.png');

    // A logo that does not load gives the initials back.
    logo.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.avatar img')).toBeNull();
    expect(fixture.nativeElement.querySelector('.avatar').textContent.trim()).toBeTruthy();
  });

  it('a color chosen for the form wins over the Branding color', async () => {
    const fixture = await create({ ...form, accentColor: '#16A34A', brandColor: '#E63946' });
    expect(fixture.nativeElement.querySelector('main').style.getPropertyValue('--cf-accent')).toBe('#16A34A');
  });
});
