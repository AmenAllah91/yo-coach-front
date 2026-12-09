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
