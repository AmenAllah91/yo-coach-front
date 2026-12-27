import { ClientThemeService } from 'app/core/service/client-theme.service';
import { ElementRef, NgZone } from '@angular/core';
import { of, Subject } from 'rxjs';
import { ThemeColorsComponent } from './theme-colors.component';

/** Branding by ChatGPT / Claude (2026-12-20): the color the coach's AI prepared, on the phone by itself (2026-12-25), « Annuler » to undo. */
describe('ThemeColorsComponent – ChatGPT / Claude color', () => {
  let themeService: jasmine.SpyObj<any>;
  let component: ThemeColorsComponent;

  let current: any = null;
  let signal: Subject<void>;
  let clientTheme: jasmine.SpyObj<ClientThemeService>;

  function create(draft: any): void {
    current = draft;
    clientTheme = jasmine.createSpyObj('ClientThemeService', ['apply']);
    signal = new Subject<void>();
    themeService = jasmine.createSpyObj('AppThemeColorsService', [
      'getCurrent', 'getAssistantDraft', 'deleteAssistantDraft', 'create', 'update',
    ]);
    themeService.currentSnapshot = null;
    themeService.getCurrent.and.returnValue(of({ id: 't1', name: 'Mine', primary: '#0C86C8', background: '#F4F6F9' }));
    themeService.getAssistantDraft.and.callFake(() => of(current));
    themeService.deleteAssistantDraft.and.returnValue(of(undefined));
    themeService.update.and.callFake((_id: string, theme: any) => of(theme));
    const translate: any = { instant: (key: string) => key, onLangChange: new Subject(), currentLang: 'fr' };
    const sanitizer: any = { bypassSecurityTrustResourceUrl: (url: string) => url };
    const subscriptionState: any = { brandingLocked: () => of(false) };
    component = new ThemeColorsComponent(
      themeService, sanitizer, translate, subscriptionState,
      new ElementRef(document.createElement('div')), new NgZone({}), { isDark: false } as any,
      { get: () => of(null), save: () => of({}), delete: () => of(undefined) } as any, { navigateByUrl: () => true } as any,
      { on: () => signal } as any, clientTheme
    );
    component.ngOnInit();
  }

  afterEach(() => component.ngOnDestroy());

  it('puts the colors prepared by ChatGPT / Claude on the phone by itself', () => {
    create({ primary: '#e11d48' });
    expect(component.brandColor).toBe('#E11D48');
    expect(component.assistantApplied).toBeTrue();
    expect(component.assistantShown).toEqual(['#E11D48']);
  });

  it('shows nothing without a draft', () => {
    create(null);
    expect(component.assistantApplied).toBeFalse();
    expect(component.brandColor).toBe('#0C86C8');
  });

  it('removes the draft once published', () => {
    create({ primary: '#e11d48' });
    expect(component.hasUnsavedChanges()).toBeTrue();
    expect(themeService.deleteAssistantDraft).not.toHaveBeenCalled();
    component.publish();
    expect(themeService.update).toHaveBeenCalled();
    expect(themeService.deleteAssistantDraft).toHaveBeenCalledTimes(1);
    expect(component.hasUnsavedChanges()).toBeFalse();
  });

  it('gives the published colors to « Voir comme mon client » at once (2026-12-27)', () => {
    create({ primary: '#e11d48' });
    component.publish();
    expect(clientTheme.apply).toHaveBeenCalledWith(jasmine.objectContaining({ id: 't1', active: true }));
  });

  it('« Annuler » puts back the colors from before and removes the draft', () => {
    create({ primary: '#e11d48' });
    component.undoAssistantColor();
    expect(component.assistantApplied).toBeFalse();
    expect(component.brandColor).toBe('#0C86C8');
    expect(themeService.deleteAssistantDraft).toHaveBeenCalledTimes(1);
  });

  it('colors prepared while the page is open come in when the coach comes back, only once', () => {
    create(null);
    current = { primary: '#e11d48' };
    window.dispatchEvent(new Event('focus'));
    expect(component.brandColor).toBe('#E11D48');
    component.pickColor('#123456');
    window.dispatchEvent(new Event('focus'));
    expect(component.brandColor).toBe('#123456');
  });

  it('the server\'s live signal puts new colors on the phone at once', () => {
    create(null);
    current = { primary: '#e11d48' };
    signal.next();
    expect(component.brandColor).toBe('#E11D48');
  });

  it('applies every color the AI chose, after the brand-led ones', () => {
    create({ primary: '#c9a227', colors: { background: '#111111', textPrimary: '#f5f0e6', activeBg: '#000000', unknown: '#123456' } });
    expect(component.assistantShown).toEqual(['#C9A227', '#111111', '#F5F0E6']);
    expect(component.selectedTheme.primary).toBe('#C9A227');
    expect(component.selectedTheme.background).toBe('#111111');
    expect(component.selectedTheme.textPrimary).toBe('#F5F0E6');
    expect(component.selectedTheme.activeBg).toBe('#000000');
    expect((component.selectedTheme as any).unknown).toBeUndefined();
    expect(component.selectedTheme.headerStart).not.toBe('#071018');
  });
});
