/** The server's code when « Changer mon mot de passe » was tried 5 times in 15 minutes (429, coach-empire, 2026-12-25). */
export const TOO_MANY_PASSWORD_ATTEMPTS = 'TOO_MANY_PASSWORD_ATTEMPTS';

interface Translator {
  instant(key: string, params?: object): string;
}

/**
 * Audit client 2026-12-25: that refusal showed the generic « could not change the password ». Its own text, with the
 * wait in whole minutes when the server gives it ({@code retryAfter}, in seconds); null for any other error.
 */
export function tooManyPasswordAttemptsText(error: unknown, translate: Translator): string | null {
  const refusal = error as { status?: number; error?: { code?: unknown; retryAfter?: unknown } | null } | null;
  if (refusal?.status !== 429 && refusal?.error?.code !== TOO_MANY_PASSWORD_ATTEMPTS) return null;
  const seconds = Number(refusal?.error?.retryAfter);
  if (!Number.isFinite(seconds) || seconds <= 0) return translate.instant('PASSWORD_TOO_MANY_ATTEMPTS');
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1
    ? translate.instant('PASSWORD_TOO_MANY_ATTEMPTS_ONE_MINUTE')
    : translate.instant('PASSWORD_TOO_MANY_ATTEMPTS_MINUTES', { minutes });
}
