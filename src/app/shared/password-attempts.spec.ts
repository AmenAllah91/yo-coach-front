import { TOO_MANY_PASSWORD_ATTEMPTS, tooManyPasswordAttemptsText } from './password-attempts';

/** Audit client 2026-12-25: 5 wrong current passwords in 15 minutes = 429 TOO_MANY_PASSWORD_ATTEMPTS with retryAfter. */
describe('« Trop d\'essais de mot de passe » text', () => {
  const translate = { instant: (key: string, params?: object) => params ? `${key} ${JSON.stringify(params)}` : key };
  const refusal = (retryAfter?: unknown) => ({ status: 429, error: { code: TOO_MANY_PASSWORD_ATTEMPTS, error: 'Too many wrong passwords.', retryAfter } });

  it('gives the wait in whole minutes, rounded up', () => {
    expect(tooManyPasswordAttemptsText(refusal(720), translate)).toBe('PASSWORD_TOO_MANY_ATTEMPTS_MINUTES {"minutes":12}');
    expect(tooManyPasswordAttemptsText(refusal(661), translate)).toBe('PASSWORD_TOO_MANY_ATTEMPTS_MINUTES {"minutes":12}');
    expect(tooManyPasswordAttemptsText(refusal(900), translate)).toBe('PASSWORD_TOO_MANY_ATTEMPTS_MINUTES {"minutes":15}');
  });

  it('says « 1 minute » under a minute', () => {
    expect(tooManyPasswordAttemptsText(refusal(1), translate)).toBe('PASSWORD_TOO_MANY_ATTEMPTS_ONE_MINUTE');
    expect(tooManyPasswordAttemptsText(refusal(60), translate)).toBe('PASSWORD_TOO_MANY_ATTEMPTS_ONE_MINUTE');
  });

  it('without a usable wait, asks to try again in a few minutes', () => {
    for (const retryAfter of [undefined, null, 0, -5, 'soon']) {
      expect(tooManyPasswordAttemptsText(refusal(retryAfter), translate)).withContext(String(retryAfter)).toBe('PASSWORD_TOO_MANY_ATTEMPTS');
    }
    expect(tooManyPasswordAttemptsText({ status: 429, error: null }, translate)).toBe('PASSWORD_TOO_MANY_ATTEMPTS');
  });

  it('leaves every other error to the page', () => {
    expect(tooManyPasswordAttemptsText({ status: 400, error: { error: 'Current password is incorrect.' } }, translate)).toBeNull();
    expect(tooManyPasswordAttemptsText({ status: 500 }, translate)).toBeNull();
    expect(tooManyPasswordAttemptsText({ status: 0, error: new ProgressEvent('error') }, translate)).toBeNull();
    expect(tooManyPasswordAttemptsText(null, translate)).toBeNull();
    expect(tooManyPasswordAttemptsText(undefined, translate)).toBeNull();
  });
});
