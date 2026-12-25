/**
 * Plain words for a call to the server that failed, instead of a technical text (« Failed to save step (500) »):
 * the translation key of HTTP_ERROR, or {@code fallback} when the cause is not one of these.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function httpErrorKey(error: any, fallback = 'HTTP_ERROR.OTHER'): string {
  const status = Number(error?.status);
  // No answer at all (offline, network cut): status 0.
  if (status === 0) return 'HTTP_ERROR.NETWORK';
  if (status >= 500) return 'HTTP_ERROR.SERVER';
  if (status === 400 || status === 422) return 'HTTP_ERROR.INVALID';
  return fallback;
}

/**
 * 2026-12-23: the server's codes for a program (workout or nutrition): PROGRAM_NOT_FOUND (404, « Ce programme n'existe
 * plus ») and UNEXPECTED_ERROR (500, an error nobody planned). The translation key, or null for another error.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function programErrorKey(error: any): string | null {
  const code = error?.error?.code;
  if (code === 'PROGRAM_NOT_FOUND') return 'HTTP_ERROR.PROGRAM_NOT_FOUND';
  if (code === 'UNEXPECTED_ERROR') return 'HTTP_ERROR.SERVER';
  return null;
}

/**
 * 2026-12-25: the text of a client page that could not load: the `message` the server wrote for the user, else
 * {@code fallback}. Never the technical text of Angular (`error.message`, « Http failure response for … »).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function loadErrorText(error: any, fallback: string): string {
  const text = error?.error?.message;
  if (typeof text !== 'string' || !text.trim() || text.length > 300) return fallback;
  return HTTP_REASONS.test(text.trim()) || /^(Http failure|No message available)/i.test(text.trim()) ? fallback : text.trim();
}

/** The generic reasons Spring puts in `error` (not a message for the coach). */
const HTTP_REASONS = /^(bad request|conflict|not found|forbidden|unauthorized|internal server error)$/i;

/**
 * 2026-12-23: the French message of a value the server refuses (400, a number above its maximum, a negative one…), or
 * '' when the refusal has no such text. Never a technical text: only `message` or `error` of a 400 body.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function serverRefusalText(error: any): string {
  if (Number(error?.status) !== 400) return '';
  const body = error?.error;
  if (typeof body === 'string') return body.length <= 300 && !/^\s*[<{]/.test(body) ? body.trim() : '';
  for (const text of [body?.message, body?.error]) {
    if (typeof text === 'string' && text.trim() && !HTTP_REASONS.test(text.trim()) && text.length <= 300) return text.trim();
  }
  return '';
}
