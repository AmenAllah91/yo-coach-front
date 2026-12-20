import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { WebsiteBuilderComponent } from './website-builder.component';
import { WebsiteAssistantDraft, WebsiteService } from '../../../service/website.service';
import { UsersService } from '../../../service/users.service';
import { CoachSettingsService } from '../../../service/coach-settings.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { AiQuotaService } from 'app/service/ai-quota.service';

/** Website by ChatGPT / Claude (2026-12-20): the draft of the coach's linked AI, applied or ignored in the builder. */
describe('WebsiteBuilderComponent — draft by ChatGPT / Claude', () => {
  let fixture: ComponentFixture<WebsiteBuilderComponent>;
  let component: WebsiteBuilderComponent;
  let websites: jasmine.SpyObj<WebsiteService>;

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

  async function create(site: any, waiting: WebsiteAssistantDraft | null): Promise<void> {
    websites = jasmine.createSpyObj<WebsiteService>('WebsiteService',
      ['getMyWebsite', 'getAssistantDraft', 'deleteAssistantDraft', 'saveMyWebsite']);
    websites.getMyWebsite.and.returnValue(of(site));
    websites.getAssistantDraft.and.returnValue(of(waiting));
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
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(WebsiteBuilderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows the banner when a draft is waiting', async () => {
    await create(savedSite, draft);
    const banner: HTMLElement = fixture.nativeElement.querySelector('.wb-assistant');
    expect(banner).toBeTruthy();
    expect(banner.querySelectorAll('button').length).toBe(2);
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
    expect(fixture.nativeElement.querySelector('.wb-assistant')).toBeNull();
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

  it('Ignore deletes the draft and changes nothing', async () => {
    await create(savedSite, draft);
    component.ignoreAssistantDraft();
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
});
