import { ElementRef, NgZone } from '@angular/core';
import { of, Subject } from 'rxjs';
import { ThemeColorsComponent } from './theme-colors.component';

/** Pro preview (2026-12-20): without branding in the plan, the coach builds the colors, sees them, keeps a draft. */
describe('ThemeColorsComponent – Pro preview', () => {
  let themeService: jasmine.SpyObj<any>;
  let preview: jasmine.SpyObj<any>;
  let router: jasmine.SpyObj<any>;
  let component: ThemeColorsComponent;

  function create(locked: boolean, draft: any): void {
    themeService = jasmine.createSpyObj('AppThemeColorsService', [
      'getCurrent', 'getAssistantDraft', 'deleteAssistantDraft', 'create', 'update',
    ]);
    themeService.currentSnapshot = null;
    themeService.getCurrent.and.returnValue(of({ id: 't1', name: 'Mine', primary: '#0C86C8', background: '#F4F6F9' }));
    themeService.getAssistantDraft.and.returnValue(of(null));
    themeService.update.and.callFake((_id: string, theme: any) => of(theme));
    preview = jasmine.createSpyObj('PlanPreviewService', ['get', 'save', 'delete']);
    preview.get.and.returnValue(of(draft ? { content: draft } : null));
    preview.save.and.returnValue(of({}));
    preview.delete.and.returnValue(of(undefined));
    router = jasmine.createSpyObj('Router', ['navigateByUrl']);
    const translate: any = { instant: (key: string) => key, onLangChange: new Subject(), currentLang: 'fr' };
    const sanitizer: any = { bypassSecurityTrustResourceUrl: (url: string) => url };
    component = new ThemeColorsComponent(
      themeService, sanitizer, translate, { brandingLocked: () => of(locked) } as any,
      new ElementRef(document.createElement('div')), new NgZone({}), { isDark: false } as any, preview, router
    );
    component.ngOnInit();
  }

  afterEach(() => component.ngOnDestroy());

  it('lets a locked coach change the color and keeps it as a draft, never on the phones', () => {
    create(true, null);
    component.pickColor('#E11D48');
    expect(component.brandColor).toBe('#E11D48');
    component.saveDraftNow();
    expect(preview.save).toHaveBeenCalledTimes(1);
    expect(preview.save.calls.mostRecent().args[0]).toBe('branding');
    expect(preview.save.calls.mostRecent().args[1].primary).toBe('#E11D48');
    component.saveDraftNow(); // nothing new
    expect(preview.save).toHaveBeenCalledTimes(1);

    component.publish();
    expect(themeService.update).not.toHaveBeenCalled();
    expect(themeService.create).not.toHaveBeenCalled();
  });

  it('« Mettre en ligne » keeps the draft and opens the plans', () => {
    create(true, null);
    component.pickColor('#E11D48');
    component.goPublishWithPro();
    expect(preview.save).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalled();
  });

  it('shows the kept draft again over the published colors', () => {
    create(true, { primary: '#16A34A' });
    expect(component.brandColor).toBe('#16A34A');
    expect(component.previewDraftLoaded).toBeTrue();
  });

  it('once on the plan, « Publier » puts the draft on the phones and removes it', () => {
    create(false, { primary: '#16A34A' });
    expect(component.brandColor).toBe('#16A34A');
    expect(component.hasUnsavedChanges()).toBeTrue();
    component.publish();
    expect(themeService.update).toHaveBeenCalled();
    expect(preview.delete).toHaveBeenCalledWith('branding');
    expect(component.previewDraftLoaded).toBeFalse();
  });

  it('a coach on the plan saves no draft', () => {
    create(false, null);
    component.pickColor('#E11D48');
    component.saveDraftNow();
    expect(preview.save).not.toHaveBeenCalled();
  });
});
