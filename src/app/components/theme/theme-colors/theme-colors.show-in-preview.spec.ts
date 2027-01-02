import { ElementRef, NgZone } from '@angular/core';
import { of, Subject } from 'rxjs';
import { ThemeColorsComponent } from './theme-colors.component';

/**
 * « Show me what this color changes » (2026-12-28): touching a color of « Réglages avancés » asks the phone to open a
 * screen where it shows and to make it blink (yo-coach-mobile lib/theme_preview/preview_focus.dart).
 */
describe('ThemeColorsComponent – show a color on the phone', () => {
  let component: ThemeColorsComponent;
  let postMessage: jasmine.Spy;

  beforeEach(() => {
    const themeService: any = jasmine.createSpyObj('AppThemeColorsService', [
      'getCurrent', 'getAssistantDraft', 'deleteAssistantDraft', 'create', 'update',
    ]);
    themeService.currentSnapshot = null;
    themeService.getCurrent.and.returnValue(of({ id: 't1', name: 'Mine', primary: '#0C86C8' }));
    themeService.getAssistantDraft.and.returnValue(of(null));
    const preview: any = jasmine.createSpyObj('PlanPreviewService', ['get', 'save', 'delete']);
    preview.get.and.returnValue(of(null));
    const translate: any = { instant: (key: string) => key, onLangChange: new Subject(), currentLang: 'fr' };
    const sanitizer: any = { bypassSecurityTrustResourceUrl: (url: string) => url };
    component = new ThemeColorsComponent(
      themeService, sanitizer, translate, { brandingLocked: () => of(false) } as any,
      new ElementRef(document.createElement('div')), new NgZone({}), { isDark: false } as any, preview,
      jasmine.createSpyObj('Router', ['navigateByUrl'])
    );
    component.ngOnInit();
    postMessage = jasmine.createSpy('postMessage');
    component.flutterPreview = { nativeElement: { contentWindow: { postMessage } } } as any;
    component.previewReady = true;
  });

  afterEach(() => component.ngOnDestroy());

  it('sends the color to the phone and marks its row', () => {
    component.showInPreview('border');
    expect(postMessage).toHaveBeenCalledOnceWith(
      JSON.stringify({ type: 'YOCOACH_PREVIEW_FOCUS', key: 'border' }),
      window.location.origin
    );
    expect(component.shownKey).toBe('border');
  });

  it('asks once for a click (pointer, then focus), again for another color', () => {
    component.showInPreview('border');
    component.showInPreview('border');
    expect(postMessage).toHaveBeenCalledTimes(1);
    component.showInPreview('divider');
    expect(postMessage).toHaveBeenCalledTimes(2);
  });

  it('sends nothing while the phone is not listening yet', () => {
    component.previewReady = false;
    component.showInPreview('border');
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('offers only colors the clients see, each with where it shows, in the three languages', async () => {
    const keys = component.advancedGroups.flatMap((group) => group.keys);
    expect(keys).not.toContain('emptyStateBg');
    expect(keys).not.toContain('successLight');
    expect(keys.length).toBe(20);
    for (const lang of ['fr', 'en', 'ar']) {
      const texts = await (await fetch(`/assets/i18n/${lang}.json`)).json();
      for (const key of keys) {
        expect(texts[component.whereKey(key)]).withContext(`${lang} ${key}`).toBeTruthy();
      }
    }
  });
});
