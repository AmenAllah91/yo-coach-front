/**
 * Pages opened without the « are you signed in? » check (2026-12-24): the pages of a coach's visitors (public site,
 * contact form). That check leaves the page for the sign-in server and comes back, so the page loaded twice.
 */
export function skipsSignInCheck(path: string): boolean {
  const clean = path.replace(/\/+$/, '');
  return clean === '/site' || clean.startsWith('/contact/');
}
