import { langToSend } from './user-language-sync.service';

/** The user's language told to the server (2026-12-22): once per language in a row. */
describe('user-language-sync', () => {
  it('sends a new language, not the one sent last', () => {
    expect(langToSend('en', null)).toBe('en');
    expect(langToSend('ar', 'fr')).toBe('ar');
    expect(langToSend('fr', 'fr')).toBeNull();
    expect(langToSend('en-US', 'en')).toBeNull();
    expect(langToSend('xx', null)).toBe('fr');
  });
});
