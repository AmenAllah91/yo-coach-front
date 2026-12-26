import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { WebsiteBuilderComponent } from './website-builder.component';
import { WebsiteService } from '../../../service/website.service';
import { UsersService } from '../../../service/users.service';
import { CoachSettingsService } from '../../../service/coach-settings.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { AiQuotaService } from 'app/service/ai-quota.service';
import { PlanPreviewService } from 'app/service/plan-preview.service';

/** 2026-12-25: while the coach's site is on its way, the page never shows an empty, « Non enregistré » site. */
describe('WebsiteBuilderComponent — while the site loads', () => {
  let fixture: ComponentFixture<WebsiteBuilderComponent>;
  let component: WebsiteBuilderComponent;
  let site$: Subject<any>;
  let websites: jasmine.SpyObj<WebsiteService>;

  beforeEach(async () => {
    site$ = new Subject<any>();
    websites = jasmine.createSpyObj<WebsiteService>('WebsiteService',
      ['getMyWebsite', 'getAssistantDraft', 'deleteAssistantDraft', 'saveMyWebsite']);
    websites.getMyWebsite.and.returnValue(site$);
    websites.getAssistantDraft.and.returnValue(of(null));
    websites.saveMyWebsite.and.callFake((payload: any) => of(payload));
    const preview = jasmine.createSpyObj<PlanPreviewService>('PlanPreviewService', ['get', 'save', 'delete']);
    preview.get.and.returnValue(of(null));
    await TestBed.configureTestingModule({
      imports: [WebsiteBuilderComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: WebsiteService, useValue: websites },
        { provide: PlanPreviewService, useValue: preview },
        { provide: UsersService, useValue: { getUserById: () => of({ firstName: 'Sara', lastName: 'Ben Ali', login: 'sara' }) } },
        { provide: CoachSettingsService, useValue: { loadConfig: () => of({}) } },
        { provide: CoachSubscriptionStateService, useValue: { websiteLocked: () => of(false), snapshot: null } },
        { provide: AiQuotaService, useValue: { overview: () => of({}) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(WebsiteBuilderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => component.ngOnDestroy());

  function topbar(): HTMLElement {
    return fixture.nativeElement.querySelector('.wb-topbar');
  }

  it('shows « loading », no address and no « never saved » state, and cannot save nor preview', () => {
    expect(component.loading).toBeTrue();
    expect(topbar().querySelector('.wb-address--loading')).not.toBeNull();
    expect(topbar().querySelector('button.wb-address')).toBeNull();
    expect(topbar().textContent).toContain('LOADING');
    expect(topbar().textContent).not.toContain('WB_STATE_NEVER_SAVED');
    expect(component.canSave).toBeFalse();
    component.saveWebsite();
    expect(websites.saveMyWebsite).not.toHaveBeenCalled();
    const buttons = Array.from(topbar().querySelectorAll<HTMLButtonElement>('button.wb-button'));
    const preview = buttons.find((b) => b.textContent?.trim() === 'VIEW')!;
    expect(preview.disabled).toBeTrue();
  });

  it('shows the saved site once it came', () => {
    site$.next({
      slug: 'sara', themeKey: 'studio', language: 'fr', published: true,
      profile: { image: '', fullName: 'Sara Ben Ali', title: 'Coach', slogan: '', bio: '' },
      services: [], cta: { enabled: true, label: 'Contact', sticky: true }, testimonials: [], descriptionBlocks: [], video: { url: '' },
    });
    site$.complete();
    fixture.detectChanges();
    expect(component.loading).toBeFalse();
    expect(topbar().querySelector('.wb-address--loading')).toBeNull();
    expect(topbar().querySelector('button.wb-address')?.textContent).toContain('sara.');
    expect(topbar().textContent).toContain('CHANGES_SAVED'); // online and saved: « Enregistré », no « Hors ligne »
    expect(topbar().querySelector('.wb-offline')).toBeNull();
    expect(topbar().textContent).not.toContain('LOADING');
  });
  /** 2026-12-26: YoMate, « Voir », « ⋯ », « Enregistrer »; ChatGPT / Claude and the old AI button are gone. */
  describe('top bar', () => {
    function arrive(published = true): void {
      site$.next({
        slug: 'sara', themeKey: 'studio', language: 'fr', published,
        profile: { image: '', fullName: 'Sara Ben Ali', title: 'Coach', slogan: '', bio: '' },
        services: [], cta: { enabled: true, label: 'Contact', sticky: true }, testimonials: [], descriptionBlocks: [], video: { url: '' },
      });
      site$.complete();
      fixture.detectChanges();
    }

    it('has YoMate, Voir, ⋯ and the save button only', () => {
      arrive();
      const labels = Array.from(topbar().querySelectorAll<HTMLButtonElement>('.wb-topbar__actions > button, .wb-more > button'))
        .map((b) => b.textContent?.trim());
      expect(labels).toEqual(['✨WB_YOMATE_BUTTON', 'VIEW', '', 'CHANGES_SAVED']);
      expect(topbar().textContent).not.toContain('AI_SITE_BUTTON');
      expect(topbar().textContent).not.toContain('WIZ_OPEN'); // in « ⋯ » now
    });

    it('« Voir » opens the site online when it is saved and online, the preview otherwise', () => {
      arrive();
      const open = spyOn(component, 'openPublicSite');
      const preview = spyOn(component, 'openPreview');
      component.openView();
      expect(open).toHaveBeenCalled();
      (component as any).savedSnapshot = 'before'; // a change not saved yet
      component.openView();
      expect(preview).toHaveBeenCalled();
    });

    it('an offline site says « Hors ligne » next to its address', () => {
      arrive(false);
      expect(component.viewOpensLiveSite).toBeFalse();
      expect(topbar().querySelector('.wb-offline')?.textContent).toContain('WB_STATE_OFFLINE');
    });

    it('« ⋯ » opens « Mon site en 5 minutes »', () => {
      arrive();
      topbar().querySelector<HTMLButtonElement>('.wb-more > button')!.click();
      fixture.detectChanges();
      const items = Array.from(topbar().querySelectorAll<HTMLButtonElement>('.wb-more__menu button'));
      expect(items.map((b) => b.textContent?.trim())).toEqual(['WIZ_OPEN', 'VIEW_PREVIEW']);
      items[0].click();
      fixture.detectChanges();
      expect(component.wizardOpen).toBeTrue();
      expect(component.moreOpen).toBeFalse();
    });
  });
});
