import { Subject, of } from 'rxjs';
import { ClientThemeService } from './client-theme.service';
import { AppThemeColors } from '../models/app-theme-colors.model';

/** The coach's colors on the client pages and in « Voir comme mon client » (2026-12-27). */
describe('ClientThemeService', () => {
  const primary = () => document.documentElement.style.getPropertyValue('--yc-primary');
  let themes: any;
  let service: ClientThemeService;

  beforeEach(() => {
    themes = { currentSnapshot: null, getCurrent: jasmine.createSpy('getCurrent') };
    const mode: any = { isDark: false, dark$: new Subject<boolean>() };
    service = new ClientThemeService(themes, mode);
  });

  afterEach(() => {
    document.documentElement.style.removeProperty('--yc-primary');
    ClientThemeService.current = null;
  });

  it('reads the theme once for the client pages', () => {
    themes.getCurrent.and.returnValue(of({ primary: '#112233' } as AppThemeColors));
    service.ensureLoaded();
    service.ensureLoaded();
    expect(themes.getCurrent).toHaveBeenCalledTimes(1);
    expect(primary()).toBe('#112233');
  });

  it('shows the colors published since, when the preview opens again, without reloading the page', () => {
    themes.getCurrent.and.returnValue(of({ primary: '#112233' } as AppThemeColors));
    service.ensureLoaded(); // the preview was opened once: old colors
    expect(primary()).toBe('#112233');

    themes.getCurrent.and.returnValue(of({ primary: '#aa0055' } as AppThemeColors)); // published meanwhile
    service.ensureLoaded();
    expect(primary()).toBe('#112233'); // what happened before: the old colors stayed

    service.refresh(); // « Voir comme mon client » opens again
    expect(themes.getCurrent).toHaveBeenCalledTimes(2);
    expect(primary()).toBe('#aa0055');
  });

  it('shows the colors published in this tab at once, and keeps them when the server cannot be read', () => {
    themes.currentSnapshot = { primary: '#00aa66' } as AppThemeColors;
    themes.getCurrent.and.returnValue(new Subject<AppThemeColors>()); // the server has not answered yet
    service.refresh();
    expect(primary()).toBe('#00aa66');
  });
});
