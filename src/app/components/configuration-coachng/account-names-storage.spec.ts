import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { SupportService } from 'app/service/support.service';
import { ConfigurationCoachngComponent } from './configuration-coachng.component';

/**
 * Audit client 2026-12-25: « Réglages » first showed the names and the e-mail kept in the browser, those of the account
 * signed in before on a shared computer (and kept its last name when the new account had none).
 */
describe('Settings › account names come from the signed-in account only', () => {
  const kept = ['firstName', 'lastName', 'email'];
  let saved: Record<string, string | null>;
  let savedUserId: string | null;

  const page = (account: { id: string; username: string; firstName: string; lastName: string; email: string }) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: SupportService, useValue: {} },
        { provide: FeatureSwitchService, useValue: { isOn: () => true } },
        { provide: ConfirmDialogService, useValue: {} },
        { provide: ClientThemeService, useValue: {} },
        { provide: ActivatedRoute, useValue: { queryParamMap: of() } },
      ],
    });
    const settings = { getDefaultConfig: () => CoachSettingsService.prototype.getDefaultConfig.call({}) } as any;
    const auth = { getCurrentUserDetails: () => Promise.resolve(account) } as any;
    const users = { getUserById: () => of({ login: account.username, ...account }) } as any;
    return TestBed.runInInjectionContext(() =>
      new ConfigurationCoachngComponent(settings, {} as any, auth, users, {} as any, {} as any, {} as any, {} as any, {} as any));
  };

  beforeEach(() => {
    saved = Object.fromEntries(kept.map((key) => [key, localStorage.getItem(key)]));
    savedUserId = sessionStorage.getItem('userId');
    localStorage.setItem('firstName', 'Amira');
    localStorage.setItem('lastName', 'Ben Salah');
    localStorage.setItem('email', 'amira@example.com');
  });

  afterEach(() => {
    kept.forEach((key) => saved[key] === null ? localStorage.removeItem(key) : localStorage.setItem(key, saved[key]!));
    if (savedUserId === null) sessionStorage.removeItem('userId');
    else sessionStorage.setItem('userId', savedUserId);
  });

  it('never shows the previous account, even for a moment or for a missing last name', async () => {
    const component = page({ id: 'u2', username: 'sami', firstName: 'Sami', lastName: '', email: 'sami@example.com' });
    expect(component.profile.firstName).toBe('');
    expect(component.profile.lastName).toBe('');
    expect(component.profile.email).toBe('');

    await (component as any).loadCurrentUserProfile();

    expect(component.profile.firstName).toBe('Sami');
    expect(component.profile.lastName).toBe('');
    expect(component.profile.email).toBe('sami@example.com');
  });
});
