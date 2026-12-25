import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { SupportService } from 'app/service/support.service';
import { ConfigurationCoachngComponent } from './configuration-coachng.component';

/**
 * Audit client 2026-12-25: since the server allows 5 tries of « Changer mon mot de passe » per account in 15 minutes,
 * the 6th got the generic « Impossible de modifier votre mot de passe ». Réglages › Mot de passe now says to wait.
 */
describe('Settings › password: too many attempts', () => {
  const texts: Record<string, string> = {
    PASSWORD_CHANGE_ERROR: 'Impossible de modifier votre mot de passe. Veuillez réessayer.',
    PASSWORD_CURRENT_INCORRECT: 'Le mot de passe actuel est incorrect.',
    PASSWORD_TOO_MANY_ATTEMPTS: 'Trop d\'essais de mot de passe. Réessayez dans quelques minutes.',
    PASSWORD_TOO_MANY_ATTEMPTS_MINUTES: 'Trop d\'essais de mot de passe. Réessayez dans {{minutes}} minutes.',
  };
  const translate = {
    instant: (key: string, params?: Record<string, unknown>) =>
      (texts[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(params?.[name] ?? '')),
  };

  const page = (answer: () => any) => {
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
    const users = { updateMyPassword: answer } as any;
    const component = TestBed.runInInjectionContext(() =>
      new ConfigurationCoachngComponent(settings, {} as any, {} as any, users, {} as any, translate as any, {} as any, {} as any, {} as any));
    component.passwordFormModel = { oldPassword: 'old-password-1', newPassword: 'New-password-2026', confirmPassword: 'New-password-2026' };
    return component;
  };

  it('says how many minutes to wait', () => {
    const component = page(() => throwError(() => ({ status: 429,
      error: { code: 'TOO_MANY_PASSWORD_ATTEMPTS', error: 'Too many wrong passwords.', retryAfter: 712 } })));
    component.changePassword();
    expect(component.passwordError).toBe('Trop d\'essais de mot de passe. Réessayez dans 12 minutes.');
    expect(component.currentPasswordServerError).toBe('');
    expect(component.isChangingPassword).toBeFalse();
  });

  it('without the wait, asks to try again in a few minutes', () => {
    const component = page(() => throwError(() => ({ status: 429, error: { code: 'TOO_MANY_PASSWORD_ATTEMPTS' } })));
    component.changePassword();
    expect(component.passwordError).toBe('Trop d\'essais de mot de passe. Réessayez dans quelques minutes.');
  });

  it('keeps the wrong current password and the other errors as before', () => {
    const wrong = page(() => throwError(() => ({ status: 400, error: { error: 'Current password is incorrect.' } })));
    wrong.changePassword();
    expect(wrong.currentPasswordServerError).toBe('Le mot de passe actuel est incorrect.');
    expect(wrong.passwordError).toBe('');

    TestBed.resetTestingModule();
    const broken = page(() => throwError(() => ({ status: 500 })));
    broken.changePassword();
    expect(broken.passwordError).toBe('Impossible de modifier votre mot de passe. Veuillez réessayer.');
  });
});
