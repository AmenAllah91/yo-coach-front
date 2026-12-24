import { isPublicEntryPage } from './public-pages-preloading';
import { skipsSignInCheck } from './keycloak-config';
import { isPublicCoachHostname } from './public-coach-host';

describe('Public pages (no screens downloaded in advance, 2026-12-24)', () => {
  it('skips the coach screens on the pages of a coach\'s visitors', () => {
    expect(isPublicEntryPage('/site')).toBeTrue();
    expect(isPublicEntryPage('/contact/test-coach1')).toBeTrue();
    expect(isPublicEntryPage('/terms/test-coach1')).toBeTrue();
    expect(isPublicEntryPage('/invitation')).toBeTrue();
    expect(isPublicEntryPage('/buy/abc')).toBeTrue();
  });

  it('skips them on every page of a coach site address', () => {
    expect(isPublicCoachHostname('julie.yo-coach.app')).toBeTrue();
    expect(isPublicCoachHostname('www.coach-julie.com')).toBeTrue();
  });

  it('keeps them for the coach', () => {
    expect(isPublicEntryPage('/websites/create')).toBeFalse();
    expect(isPublicEntryPage('/dashboard')).toBeFalse();
    expect(isPublicEntryPage('/sites')).toBeFalse();
    expect(isPublicEntryPage('/grow/contact-form')).toBeFalse();
    expect(isPublicCoachHostname('account.yo-coach.app')).toBeFalse();
  });

  it('opens the visitor pages without the sign-in round trip', () => {
    expect(skipsSignInCheck('/site')).toBeTrue();
    expect(skipsSignInCheck('/contact/test-coach1')).toBeTrue();
    expect(skipsSignInCheck('/invitation/')).toBeTrue();
    expect(skipsSignInCheck('/grow/contact-form')).toBeFalse();
    expect(skipsSignInCheck('/websites/create')).toBeFalse();
  });
});
