import { ElementRef, NgZone } from '@angular/core';
import { of, Subject } from 'rxjs';
import { ThemeColorsComponent } from './theme-colors.component';

/** Branding by ChatGPT / Claude (2026-12-20): the color the coach's AI prepared, applied or ignored. */
describe('ThemeColorsComponent – ChatGPT / Claude color', () => {
  let themeService: jasmine.SpyObj<any>;
  let component: ThemeColorsComponent;

  function create(draft: any): void {
    themeService = jasmine.createSpyObj('AppThemeColorsService', [
      'getCurrent', 'getAssistantDraft', 'deleteAssistantDraft', 'create', 'update',
    ]);
    themeService.currentSnapshot = null;
    themeService.getCurrent.and.returnValue(of({ id: 't1', name: 'Mine', primary: '#0C86C8', background: '#F4F6F9' }));
    themeService.getAssistantDraft.and.returnValue(of(draft));
    themeService.deleteAssistantDraft.and.returnValue(of(undefined));
    themeService.update.and.callFake((_id: string, theme: any) => of(theme));
    const translate: any = { instant: (key: string) => key, onLangChange: new Subject(), currentLang: 'fr' };
    const sanitizer: any = { bypassSecurityTrustResourceUrl: (url: string) => url };
    const subscriptionState: any = { brandingLocked: () => of(false) };
    component = new ThemeColorsComponent(
      themeService, sanitizer, translate, subscriptionState,
      new ElementRef(document.createElement('div')), new NgZone({}), { isDark: false } as any,
      { get: () => of(null), save: () => of({}), delete: () => of(undefined) } as any, { navigateByUrl: () => true } as any
    );
    component.ngOnInit();
  }

  afterEach(() => component.ngOnDestroy());

  it('shows the color prepared by ChatGPT / Claude', () => {
    create({ primary: '#e11d48' });
    expect(component.assistantColor).toBe('#E11D48');
  });

  it('shows nothing without a draft', () => {
    create(null);
    expect(component.assistantColor).toBeNull();
  });

  it('applies the color on the preview, then removes the draft once published', () => {
    create({ primary: '#e11d48' });
    component.applyAssistantColor();
    expect(component.brandColor).toBe('#E11D48');
    expect(component.assistantColor).toBeNull();
    expect(component.hasUnsavedChanges()).toBeTrue();
    expect(themeService.deleteAssistantDraft).not.toHaveBeenCalled();

    component.publish();
    expect(themeService.update).toHaveBeenCalled();
    expect(themeService.deleteAssistantDraft).toHaveBeenCalledTimes(1);
    expect(component.hasUnsavedChanges()).toBeFalse();
  });

  it('ignore removes the draft and keeps the colors', () => {
    create({ primary: '#e11d48' });
    component.ignoreAssistantColor();
    expect(component.assistantColor).toBeNull();
    expect(component.brandColor).toBe('#0C86C8');
    expect(themeService.deleteAssistantDraft).toHaveBeenCalledTimes(1);
  });

  it('applies every color the AI chose, after the brand-led ones', () => {
    create({ primary: '#c9a227', colors: { background: '#111111', textPrimary: '#f5f0e6', activeBg: '#000000', unknown: '#123456' } });
    expect(component.assistantHasMore).toBeTrue();
    expect(component.assistantPreview).toEqual(['#C9A227', '#111111', '#F5F0E6']);
    component.applyAssistantColor();
    expect(component.selectedTheme.primary).toBe('#C9A227');
    expect(component.selectedTheme.background).toBe('#111111');
    expect(component.selectedTheme.textPrimary).toBe('#F5F0E6');
    expect(component.selectedTheme.activeBg).toBe('#000000');
    expect((component.selectedTheme as any).unknown).toBeUndefined();
    expect(component.selectedTheme.headerStart).not.toBe('#071018');
  });
});
