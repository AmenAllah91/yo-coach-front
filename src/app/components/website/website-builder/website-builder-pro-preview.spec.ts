import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { WebsiteBuilderComponent } from './website-builder.component';
import { WebsiteService } from '../../../service/website.service';
import { UsersService } from '../../../service/users.service';
import { CoachSettingsService } from '../../../service/coach-settings.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { AiQuotaService } from 'app/service/ai-quota.service';
import { PlanPreviewService } from 'app/service/plan-preview.service';

/** Pro preview (2026-12-20): without the website in the plan, the coach builds it, sees it, keeps a draft. */
describe('WebsiteBuilderComponent — Pro preview', () => {
  let fixture: ComponentFixture<WebsiteBuilderComponent>;
  let component: WebsiteBuilderComponent;
  let websites: jasmine.SpyObj<WebsiteService>;
  let preview: jasmine.SpyObj<PlanPreviewService>;

  const savedSite = {
    slug: 'sara', themeKey: 'studio', language: 'fr',
    profile: { image: 'https://cdn/photo.jpg', fullName: 'Sara Ben Ali', title: 'Titre en ligne', slogan: '', bio: 'Bio' },
    services: [], cta: { enabled: true, label: 'Contact', sticky: true }, testimonials: [],
    descriptionBlocks: [], video: { url: '' }, published: true, customDomainStatus: 'VERIFIED', customDomain: 'sara.tn',
  };

  async function create(locked: boolean, draft: any): Promise<void> {
    websites = jasmine.createSpyObj<WebsiteService>('WebsiteService',
      ['getMyWebsite', 'getAssistantDraft', 'deleteAssistantDraft', 'saveMyWebsite']);
    websites.getMyWebsite.and.returnValue(of(JSON.parse(JSON.stringify(savedSite))));
    websites.getAssistantDraft.and.returnValue(of(null));
    websites.saveMyWebsite.and.callFake((payload: any) => of(payload));
    preview = jasmine.createSpyObj<PlanPreviewService>('PlanPreviewService', ['get', 'save', 'delete']);
    preview.get.and.returnValue(of(draft ? { content: draft } : null));
    preview.save.and.returnValue(of({ content: {} }));
    preview.delete.and.returnValue(of(undefined));
    await TestBed.configureTestingModule({
      imports: [WebsiteBuilderComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: WebsiteService, useValue: websites },
        { provide: PlanPreviewService, useValue: preview },
        { provide: UsersService, useValue: { getUserById: () => of({ firstName: 'Sara', lastName: 'Ben Ali', login: 'sara' }) } },
        { provide: CoachSettingsService, useValue: { loadConfig: () => of({}) } },
        { provide: CoachSubscriptionStateService, useValue: { websiteLocked: () => of(locked), snapshot: null } },
        { provide: AiQuotaService, useValue: { overview: () => of({}) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(WebsiteBuilderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.wizardOpen = false;
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('a locked coach can edit everything and the main button asks for Pro', async () => {
    await create(true, null);
    const fieldset: HTMLFieldSetElement = fixture.nativeElement.querySelector('fieldset.wb-lock');
    expect(fieldset.disabled).toBeFalse();
    const primary: HTMLElement = fixture.nativeElement.querySelector('.wb-topbar .wb-button--primary');
    expect(primary.textContent).toContain('PRO_PUBLISH_BUTTON');
  });

  it('what a locked coach changes is kept as a draft, never saved online', async () => {
    await create(true, null);
    component.profile.title = 'Mon nouveau titre';
    component.saveWebsite();
    expect(websites.saveMyWebsite).not.toHaveBeenCalled();
    expect(preview.save).toHaveBeenCalledTimes(1);
    expect(preview.save.calls.mostRecent().args[0]).toBe('website');
    expect((preview.save.calls.mostRecent().args[1] as any).profile.title).toBe('Mon nouveau titre');
  });

  it('« Mettre en ligne (plan Pro) » keeps the draft and opens the plans', async () => {
    await create(true, null);
    const router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
    component.profile.title = 'Autre titre';
    component.goPublishWithPro();
    expect(preview.save).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalled();
  });

  it('the kept draft comes back over the site, the domain stays the saved one', async () => {
    await create(true, { profile: { ...savedSite.profile, title: 'Titre du brouillon' }, slug: 'sara' });
    expect(component.profile.title).toBe('Titre du brouillon');
    expect(component.customDomainStatus).toBe('VERIFIED');
    expect(component.previewDraftLoaded).toBeTrue();
  });

  it('once on the plan, saving puts the draft online and removes it', async () => {
    await create(false, { profile: { ...savedSite.profile, title: 'Titre du brouillon' }, slug: 'sara' });
    expect(fixture.nativeElement.textContent).toContain('PRO_PREVIEW_READY_TO_PUBLISH');
    expect(component.dirty).toBeTrue();
    component.saveWebsite();
    expect(websites.saveMyWebsite).toHaveBeenCalled();
    expect(preview.delete).toHaveBeenCalledWith('website');
    expect(component.previewDraftLoaded).toBeFalse();
  });
});
