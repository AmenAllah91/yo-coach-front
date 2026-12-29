import { tooManyPasswordAttemptsText } from '@shared/password-attempts';

interface Translator {
  instant(key: string, params?: object): string;
}

/**
 * The checks and refusal texts of « Réglages › Compte » (password, e-mail), shared since 2026-12-28 with « Mon compte »
 * of an assistant in a head coach's space: both pages say the same thing for the same mistake.
 */
export type PasswordField = 'oldPassword' | 'newPassword' | 'confirmPassword';
export interface PasswordForm {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

const COMMON_PASSWORDS = new Set(['password', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'azerty123']);

/** What is wrong in the password form, field by field (`currentPasswordServerError`: the server said it is wrong). */
export function passwordFormErrors(form: PasswordForm, currentPasswordServerError: string,
                                   translate: Translator): Partial<Record<PasswordField, string>> {
  const errors: Partial<Record<PasswordField, string>> = {};
  const { oldPassword, newPassword, confirmPassword } = form;

  if (!oldPassword) errors.oldPassword = translate.instant('PASSWORD_CURRENT_REQUIRED');
  if (currentPasswordServerError) errors.oldPassword = currentPasswordServerError;

  if (!newPassword) errors.newPassword = translate.instant('PASSWORD_NEW_REQUIRED');
  else if (newPassword.length < 10) errors.newPassword = translate.instant('PASSWORD_MIN_LENGTH_10');
  else if (newPassword.length > 128) errors.newPassword = translate.instant('PASSWORD_MAX_LENGTH_128');
  else if (newPassword === oldPassword) errors.newPassword = translate.instant('PASSWORD_MUST_DIFFER');
  else if (COMMON_PASSWORDS.has(newPassword.toLowerCase())) errors.newPassword = translate.instant('PASSWORD_TOO_COMMON');

  if (!confirmPassword) errors.confirmPassword = translate.instant('PASSWORD_CONFIRM_REQUIRED');
  else if (confirmPassword !== newPassword) errors.confirmPassword = translate.instant('PASSWORDS_DO_NOT_MATCH');

  return errors;
}

/**
 * A refused change of password: under « Mot de passe actuel » when it is wrong (`currentPassword`), otherwise under the
 * form (`message`: too many tries with the wait, or the generic text).
 */
export function passwordChangeRefusal(error: unknown, translate: Translator): { currentPassword?: string; message?: string } {
  const tooMany = tooManyPasswordAttemptsText(error, translate);
  if (tooMany) return { message: tooMany };
  const refusal = error as { error?: unknown } | null;
  const details = JSON.stringify(refusal?.error ?? error ?? '').toLowerCase();
  if (details.includes('current password is incorrect')) return { currentPassword: translate.instant('PASSWORD_CURRENT_INCORRECT') };
  return { message: translate.instant('PASSWORD_CHANGE_ERROR') };
}

/** What is wrong with an e-mail address typed in the account form; undefined when it is fine. */
export function emailFieldError(value: string, translate: Translator): string | undefined {
  const email = value.trim();
  if (!email) return translate.instant('ACCOUNT_EMAIL_REQUIRED');
  if (email.length > 254) return translate.instant('ACCOUNT_EMAIL_MAX_LENGTH');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return translate.instant('ACCOUNT_EMAIL_INVALID');
  return undefined;
}

/** The server's code of a refused change of address ({code} of EmailChangeService), '' when there is none. */
export function emailChangeCode(error: unknown): string {
  return String((error as { error?: { code?: unknown } } | null)?.error?.code ?? '');
}

/** The text of a refusal of the change of address (codes of the server, see EmailChangeService). */
export function emailChangeErrorText(error: unknown, translate: Translator): string {
  const keys: Record<string, string> = {
    EMAIL_IN_USE: 'ACCOUNT_EMAIL_IN_USE',
    EMAIL_INVALID: 'ACCOUNT_EMAIL_INVALID',
    EMAIL_CODE_REQUIRED: 'EMAIL_CODE_REQUIRED',
    EMAIL_CODE_EXPIRED: 'EMAIL_CODE_EXPIRED',
    EMAIL_CODE_LIMIT: 'EMAIL_CODE_LIMIT',
    EMAIL_CODE_NOT_SENT: 'EMAIL_CODE_NOT_SENT',
    TOO_MANY_EMAIL_CODES: 'PLEASE_TRY_AGAIN_LATER',
  };
  return translate.instant(keys[emailChangeCode(error)] || 'ACCOUNT_EMAIL_CHANGE_FAILED');
}
