import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';
import { AssistantSignalService } from 'app/service/assistant-signal.service';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { WebsiteBuilderComponent } from './website-builder.component';
import { WebsiteAssistantDraft, WebsiteService } from '../../../service/website.service';
import { UsersService } from '../../../service/users.service';
import { CoachSettingsService } from '../../../service/coach-settings.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { AiQuotaService } from 'app/service/ai-quota.service';
import { By } from '@angular/platform-browser';
import { FenkoAskButtonComponent } from '../../yomate/fenko-ask-button.component';

/** Website by ChatGPT / Claude (2026-12-20): the draft of the coach's linked AI, put in the builder by itself, « Annuler » to undo. */
describe('WebsiteBuilderComponent — draft by ChatGPT / Claude', () => {
  let fixture: ComponentFixture<WebsiteBuilderComponent>;
  let component: WebsiteBuilderComponent;
  let websites: jasmine.SpyObj<WebsiteService>;
  let signal: Subject<void>;

  const draft: WebsiteAssistantDraft = {
    title: 'Coach perte de poids', slogan: 'Perdre sans régime triste.',
    bio: 'Je vous accompagne pas à pas avec des séances simples et des repas que vous aimez.',
    services: [{ title: 'Suivi en ligne', description: 'Programme et repas.', price: '120 TND / mois' }],
    ctaLabel: 'Je commence', descriptionBlocks: ['Ma méthode : bouger, manger mieux.'], preset: 'nature',
    language: 'en', slug: 'sara-coach', createdAt: '2026-12-20T10:00:00Z',
  };

  const savedSite = {
    slug: 'sara', themeKey: 'studio', language: 'fr',
    profile: { image: 'https://cdn/photo.jpg', fullName: 'Sara Ben Ali', title: 'Ancien titre', slogan: '', bio: 'Ancienne bio' },
    services: [{ image: 'https://cdn/service.jpg', title: 'Ancien service', price: '', description: '' }],
    cta: { enabled: true, label: 'Contact', sticky: true },
    testimonials: [{ author: 'Amel', rating: 5, text: 'Super' }],
    descriptionBlocks: [], video: { url: '' }, published: true,
  };

  async function create(site: any, waiting: WebsiteAssistantDraft | null, query: Record<string, string> = {}): Promise<void> {
    signal = new Subject<void>();
    websites = jasmine.createSpyObj<WebsiteService>('WebsiteService',
      ['getMyWebsite', 'getAssistantDraft', 'deleteAssistantDraft', 'saveMyWebsite']);
    websites.getMyWebsite.and.returnValue(of(site ? JSON.parse(JSON.stringify(site)) : site));
    websites.getAssistantDraft.and.returnValue(of(waiting ? JSON.parse(JSON.stringify(waiting)) : waiting));
    websites.deleteAssistantDraft.and.returnValue(of(undefined));
    websites.saveMyWebsite.and.callFake((payload: any) => of(payload));
    await TestBed.configureTestingModule({
      imports: [WebsiteBuilderComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: WebsiteService, useValue: websites },
        { provide: UsersService, useValue: { getUserById: () => of({ firstName: 'Sara', lastName: 'Ben Ali', login: 'sara' }) } },
        { provide: CoachSettingsService, useValue: { loadConfig: () => of({}) } },
        { provide: CoachSubscriptionStateService, useValue: { websiteLocked: () => of(false) } },
        { provide: AiQuotaService, useValue: { overview: () => of({}) } },
        { provide: AssistantSignalService, useValue: { on: () => signal } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(WebsiteBuilderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('puts a waiting draft in the page by itself, with only « Annuler » in the banner (2026-12-25)', async () => {
    await create(savedSite, draft);
    fixture.detectChanges();
    expect(component.profile.title).toBe('Coach perte de poids');
    const banner: HTMLElement = fixture.nativeElement.querySelector('.wb-assistant');
    expect(banner).toBeTruthy();
    expect(banner.querySelectorAll('button').length).toBe(1);
    expect(component.canSave).toBeTrue(); // « Enregistrer le site » puts it online
  });

  it('a draft made while the page is open comes in when the coach comes back, without a reload', async () => {
    await create(savedSite, null);
    expect(component.profile.title).toBe('Ancien titre');
    websites.getAssistantDraft.and.returnValue(of(JSON.parse(JSON.stringify(draft))));
    window.dispatchEvent(new Event('focus'));
    expect(component.profile.title).toBe('Coach perte de poids');
    component.saveWebsite();
    const payload = websites.saveMyWebsite.calls.mostRecent().args[0] as any;
    expect(payload.profile.title).toBe('Coach perte de poids');
  });

  it('the server\'s live signal puts a new draft in the open page at once', async () => {
    await create(savedSite, null);
    websites.getAssistantDraft.and.returnValue(of(JSON.parse(JSON.stringify(draft))));
    signal.next();
    expect(component.profile.title).toBe('Coach perte de poids');
  });

  it('the same draft is not put twice (the coach\'s edits after it stay)', async () => {
    await create(savedSite, draft);
    component.profile.title = 'Mon titre à moi';
    window.dispatchEvent(new Event('focus'));
    expect(component.profile.title).toBe('Mon titre à moi');
    websites.getAssistantDraft.and.returnValue(of({ ...JSON.parse(JSON.stringify(draft)), title: 'Nouveau titre', createdAt: '2026-12-25T10:00:00Z' }));
    window.dispatchEvent(new Event('focus'));
    expect(component.profile.title).toBe('Nouveau titre');
  });

  it('shows nothing without a draft', async () => {
    await create(savedSite, null);
    expect(fixture.nativeElement.querySelector('.wb-assistant')).toBeNull();
  });

  it('Apply puts the texts and style in the page, keeps photos, name, reviews and the saved address', async () => {
    await create(savedSite, draft);
    component.applyAssistantDraft();
    fixture.detectChanges();
    expect(component.profile.title).toBe('Coach perte de poids');
    expect(component.profile.bio).toContain('pas à pas');
    expect(component.profile.image).toBe('https://cdn/photo.jpg');
    expect(component.profile.fullName).toBe('Sara Ben Ali');
    expect(component.services[0].title).toBe('Suivi en ligne');
    expect(component.services[0].image).toBe('https://cdn/service.jpg');
    expect(component.cta.label).toBe('Je commence');
    expect(component.testimonials.length).toBe(1);
    expect(component.language).toBe('en');
    expect(component.siteSlug).toBe('sara');
    expect(websites.deleteAssistantDraft).not.toHaveBeenCalled(); // nothing lost before saving
  });

  it('a coach without a site gets the proposed address', async () => {
    await create(null, draft);
    component.applyAssistantDraft();
    expect(component.siteSlug).toBe('sara-coach');
  });

  it('the draft is deleted once the applied texts are saved', async () => {
    await create(savedSite, draft);
    component.applyAssistantDraft();
    component.saveWebsite();
    expect(websites.saveMyWebsite).toHaveBeenCalled();
    expect(websites.deleteAssistantDraft).toHaveBeenCalledTimes(1);
  });

  it('Annuler gives back the page as before and deletes the draft', async () => {
    await create(savedSite, draft);
    component.undoAssistantDraft();
    fixture.detectChanges();
    expect(websites.deleteAssistantDraft).toHaveBeenCalledTimes(1);
    expect(component.profile.title).toBe('Ancien titre');
    expect(fixture.nativeElement.querySelector('.wb-assistant')).toBeNull();
  });


  // --- Lot 2 (2026-12-20) ---

  it('Apply also puts the whole design, the colors and the questions of the AI', async () => {
    await create({ ...savedSite, design: { heroImage: 'https://cdn/hero.jpg' } }, {
      ...draft,
      design: { layout: 'cover', mode: 'dark', servicesStyle: 'pricing', testimonialsStyle: 'quote', sectionOrder: ['faq', 'services'] },
      colors: { primary: '#111111', secondary: '#1f1f1f', accent: '#e11d48', background: '#0a0a0a', text: '#f5f5f5', announcementBg: '#111111', announcementText: '#ffffff' },
      faq: [{ question: 'Matériel ?', answer: 'Non.' }],
    });
    component.applyAssistantDraft();
    expect(component.design.layout).toBe('cover');
    expect(component.design.servicesStyle).toBe('pricing');
    expect(component.design.sectionOrder[0]).toBe('faq');
    expect(component.design.heroImage).toBe('https://cdn/hero.jpg');
    expect(component.colors.accent).toBe('#e11d48');
    expect(component.faq).toEqual([{ question: 'Matériel ?', answer: 'Non.' }]);
  });

  it('keeps the coach colors and questions when the AI sends none', async () => {
    await create({ ...savedSite, colors: { primary: '#123456', secondary: '#eeeeee', accent: '#ff0000', background: '#ffffff', text: '#111111', announcementBg: '#123456', announcementText: '#ffffff' },
      faq: [{ question: 'Q ?', answer: 'R.' }] }, draft);
    component.applyAssistantDraft();
    expect(component.colors.primary).toBe('#123456');
    expect(component.faq.length).toBe(1);
  });

  it('adds a suggested question in one click, saves only filled questions', async () => {
    await create(savedSite, null);
    component.addFaq('WB_FAQ_SUGGEST_2');
    component.addFaq();
    expect(component.faq.length).toBe(2);
    expect(component.unusedFaqSuggestions).not.toContain('WB_FAQ_SUGGEST_2');
    component.faq[0].answer = 'Non, des haltères suffisent.';
    component.saveWebsite();
    const payload = websites.saveMyWebsite.calls.mostRecent().args[0] as any;
    expect(payload.faq).toEqual([{ question: 'WB_FAQ_SUGGEST_2', answer: 'Non, des haltères suffisent.' }]);
  });

  it('warns when the text is hard to read on the background', async () => {
    await create(savedSite, null);
    component.colors = { ...component.colors, text: '#777777', background: '#888888' };
    expect(component.textHardToRead).toBeTrue();
    component.colors = { ...component.colors, text: '#111111', background: '#ffffff' };
    expect(component.textHardToRead).toBeFalse();
  });

  it('a palette from the photo sets the colors and light or dark', async () => {
    await create(savedSite, null);
    component.photoPalettes = (await import('../models/photo-palette')).palettesFromColors(['#e11d48']);
    component.applyPhotoPalette(component.photoPalettes[2]);
    expect(component.design.mode).toBe('dark');
    expect(component.colors.background).toBe(component.photoPalettes[2].colors.background);
    expect(component.isPhotoPaletteApplied(component.photoPalettes[2])).toBeTrue();
  });

  // --- Assistant « Mon site en 5 minutes » (2026-12-20) ---

  it('opens the assistant by itself for a coach without a site, not for one with a site', async () => {
    await create(null, null);
    expect(component.wizardOpen).toBeTrue();
    expect(component.wizardPhotosOnly).toBeFalse();
    TestBed.resetTestingModule();
    await create(savedSite, null);
    expect(component.wizardOpen).toBeFalse();
  });

  it('opens only the photos from the link of ChatGPT / Claude', async () => {
    await create(savedSite, null, { assistant: 'photos' });
    expect(component.wizardOpen).toBeTrue();
    expect(component.wizardPhotosOnly).toBeTrue();
  });

  it('puts the chosen site in the page and publishes it', async () => {
    await create(savedSite, null);
    const look = { key: 'look-0', presetKey: 'noir', design: { layout: 'cover', mode: 'dark', servicesStyle: 'pricing' } as any,
      colors: { primary: '#111111', secondary: '#1f1f1f', accent: '#e11d48', background: '#0a0a0a', text: '#f5f5f5', announcementBg: '#111111', announcementText: '#ffffff' } };
    component.applyWizard({
      photosOnly: false, publish: true, photo: 'https://cdn/new.jpg', logo: 'https://cdn/logo.png',
      diplomas: [{ image: 'https://cdn/d.jpg', title: 'BPJEPS' }], pairs: [{ before: 'https://cdn/b.jpg', after: 'https://cdn/a.jpg' }],
      fullName: 'Sara Ben Ali', language: 'fr', look,
      texts: { title: 'Coach nutrition', slogan: 'Mieux manger.', bio: 'Je suis Sara, coach nutrition en ligne. J\'aide les femmes.',
        blocks: ['Ma méthode.'], services: [{ title: 'Bilan', description: 'Vos habitudes.', price: '50 TND' }], ctaLabel: 'Prendre rendez-vous',
        faq: [{ question: 'Q ?', answer: 'R.' }], stats: [{ value: '8 ans', label: 'd\'expérience' }] },
      socialLinks: { instagram: 'https://instagram.com/sara', facebook: '', tiktok: '', whatsapp: '+216 20 123 456' },
    });
    expect(component.profile.title).toBe('Coach nutrition');
    expect(component.profile.logo).toBe('https://cdn/logo.png');
    expect(component.services[0].image).toBe('https://cdn/service.jpg'); // photo of the first offer kept
    expect(component.certificates.length).toBe(1);
    expect(component.results.length).toBe(1);
    expect(component.testimonials.length).toBe(1); // reviews stay
    expect(component.design.layout).toBe('cover');
    expect(component.colors.accent).toBe('#e11d48');
    expect(component.selectedPresetKey).toBe('noir');
    expect(component.socialLinks.whatsapp).toBe('+216 20 123 456');
    expect(component.stats.length).toBe(1);
    const payload = websites.saveMyWebsite.calls.mostRecent().args[0] as any;
    expect(payload.published).toBeTrue();
    expect(payload.profile.logo).toBe('https://cdn/logo.png');
    expect(payload.faq).toEqual([{ question: 'Q ?', answer: 'R.' }]);
  });

  it('saves the photos of a coach without a site offline, waiting for the texts', async () => {
    await create(null, null, { assistant: 'photos' });
    component.applyWizard({ photosOnly: true, publish: false, photo: 'https://cdn/p.jpg', logo: '', diplomas: [], pairs: [] });
    expect(component.wizardPhotosSaved).toBeTrue();
    const payload = websites.saveMyWebsite.calls.mostRecent().args[0] as any;
    expect(payload.published).toBeFalse();
    expect(payload.profile.image).toBe('https://cdn/p.jpg');
  });

  it('Apply of ChatGPT / Claude also puts figures, links and video', async () => {
    await create(savedSite, { ...draft, stats: [{ value: '8 ans', label: 'd\'expérience' }],
      socialLinks: { instagram: 'https://instagram.com/sara' }, videoUrl: 'https://youtu.be/abc123' });
    component.applyAssistantDraft();
    expect(component.stats).toEqual([{ value: '8 ans', label: 'd\'expérience' }]);
    expect(component.socialLinks.instagram).toBe('https://instagram.com/sara');
    expect(component.video.url).toBe('https://youtu.be/abc123');
  });

  // ------------------------------------------------------------------ Fenko: one part of the site (2026-12-29)

  /** What the server sends for one part changed: the rest is the saved site, as it was. */
  function partOf(part: WebsiteAssistantDraft['part'], over: Partial<WebsiteAssistantDraft>): WebsiteAssistantDraft {
    return {
      title: 'Ancien titre', slogan: '', bio: 'Ancienne bio',
      services: [{ title: 'Ancien service', description: '', price: '' }], ctaLabel: 'Contact', descriptionBlocks: [],
      preset: '', part, basedOn: null, createdAt: '2026-12-29T10:00:00Z', ...over,
    } as WebsiteAssistantDraft;
  }

  it('one part changed by Fenko from the saved site changes only that part: the coach\'s own changes stay', async () => {
    await create(savedSite, null);
    component.profile.title = 'Mon titre à moi';
    websites.getAssistantDraft.and.returnValue(of(partOf('faq', { faq: [{ question: 'Combien ?', answer: 'Trois par semaine.' }] })));
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(component.faq).toEqual([{ question: 'Combien ?', answer: 'Trois par semaine.' }]);
    expect(component.profile.title).toBe('Mon titre à moi');
    expect(component.services[0].image).toBe('https://cdn/service.jpg');
    expect(component.activeSection).toBe('faq');
    expect(fixture.nativeElement.querySelector('.wb-assistant')).toBeTruthy(); // « Annuler » still there
    component.undoAssistantDraft();
    expect(component.faq).toEqual([]);
    expect(component.profile.title).toBe('Mon titre à moi');
  });

  it('one part made from the draft already in the page changes only that part', async () => {
    await create(savedSite, draft);
    expect(component.profile.title).toBe('Coach perte de poids');
    component.profile.bio = 'Ma bio à moi';
    websites.getAssistantDraft.and.returnValue(of({ ...JSON.parse(JSON.stringify(draft)), part: 'services',
      basedOn: draft.createdAt, createdAt: '2026-12-29T10:00:00Z',
      services: [{ title: 'Coaching en salle', description: '', price: '200 TND' }] }));
    window.dispatchEvent(new Event('focus'));
    expect(component.services.map((s) => s.title)).toEqual(['Coaching en salle']);
    expect(component.services[0].image).toBe('https://cdn/service.jpg');
    expect(component.profile.bio).toBe('Ma bio à moi');
  });

  it('one part made from a draft the page never showed puts the whole draft', async () => {
    await create(savedSite, { ...draft, part: 'services', basedOn: '2026-12-20T09:00:00Z' });
    expect(component.profile.title).toBe('Coach perte de poids');
    expect(component.services[0].title).toBe('Suivi en ligne');
  });

  it('the top, the links and the look change only what they hold', async () => {
    await create(savedSite, partOf('top', { title: 'Coach force', slogan: 'Plus fort, sans vous blesser.' }));
    expect(component.profile.title).toBe('Coach force');
    expect(component.profile.slogan).toBe('Plus fort, sans vous blesser.');
    expect(component.profile.bio).toBe('Ancienne bio');

    websites.getAssistantDraft.and.returnValue(of(partOf('links', { createdAt: '2026-12-29T11:00:00Z',
      socialLinks: { instagram: 'https://instagram.com/sara', facebook: '' }, videoUrl: 'https://youtu.be/abc123' })));
    window.dispatchEvent(new Event('focus'));
    expect(component.socialLinks.instagram).toBe('https://instagram.com/sara');
    expect(component.video.url).toBe('https://youtu.be/abc123');
    expect(component.profile.title).toBe('Coach force');

    const hero = component.design.heroImage;
    websites.getAssistantDraft.and.returnValue(of(partOf('look', { createdAt: '2026-12-29T12:00:00Z',
      design: { mode: 'dark', layout: 'cover' } })));
    window.dispatchEvent(new Event('focus'));
    expect(component.design.mode).toBe('dark');
    expect(component.design.layout).toBe('cover');
    expect(component.design.heroImage).toBe(hero);
    expect(component.activeSection).toBe('theme');
  });

  it('a part sent without a title is still put in the page', async () => {
    await create(savedSite, partOf('stats', { title: '', stats: [{ value: '8 ans', label: 'd\'expérience' }] }));
    expect(component.stats).toEqual([{ value: '8 ans', label: 'd\'expérience' }]);
    expect(component.profile.title).toBe('Ancien titre');
  });

  it('each part of a saved site offers « Changer avec Fenko » for that part only', async () => {
    await create(savedSite, null);
    component.activeSection = 'faq';
    fixture.detectChanges();
    const button = fixture.debugElement.query(By.directive(FenkoAskButtonComponent));
    expect(button.componentInstance.request).toBe('YOMATE.SUGGEST_SITE_PART_FAQ');
    expect(button.componentInstance.label).toBe('YOMATE.ASK_SITE_PART');
    component.activeSection = 'theme';
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.directive(FenkoAskButtonComponent)).componentInstance.request)
      .toBe('YOMATE.SUGGEST_SITE_PART_LOOK');
  });

  it('a coach without a site gets no « Changer avec Fenko » on the parts', async () => {
    await create(null, null);
    component.wizardOpen = false;
    component.activeSection = 'faq';
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.directive(FenkoAskButtonComponent))).toBeNull();
  });
});
