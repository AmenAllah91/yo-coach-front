import { isPublicEntryPage } from './public-pages-preloading';
import { skipsSignInCheck } from './keycloak-config';

describe('Public pages (no screens downloaded in advance, 2026-12-24)', () => {
  const account = 'account.yo-coach.app';

  it('skips the coach screens on the pages of a coach\'s visitors', () => {
    expect(isPublicEntryPage('/site', account)).toBeTrue();
    expect(isPublicEntryPage('/contact/test-coach1', account)).toBeTrue();
    expect(isPublicEntryPage('/terms/test-coach1', account)).toBeTrue();
    expect(isPublicEntryPage('/invitation', account)).toBeTrue();
  });

  it('skips them on every page of a coach site address', () => {
    expect(isPublicEntryPage('/', 'julie.yo-coach.app')).toBeTrue();
    expect(isPublicEntryPage('/site', 'www.coach-julie.com')).toBeTrue();
  });

  it('keeps them for the coach', () => {
    expect(isPublicEntryPage('/websites/create', account)).toBeFalse();
    expect(isPublicEntryPage('/dashboard', account)).toBeFalse();
    expect(isPublicEntryPage('/sites', account)).toBeFalse();
    expect(isPublicEntryPage('/contact', account)).toBeFalse();
    expect(isPublicEntryPage('/websites/create', 'localhost')).toBeFalse();
  });

  it('opens the visitor pages without the sign-in round trip', () => {
    expect(skipsSignInCheck('/site')).toBeTrue();
    expect(skipsSignInCheck('/contact/test-coach1')).toBeTrue();
    expect(skipsSignInCheck('/invitation/')).toBeTrue();
    expect(skipsSignInCheck('/grow/contact-form')).toBeFalse();
    expect(skipsSignInCheck('/websites/create')).toBeFalse();
  });
});
