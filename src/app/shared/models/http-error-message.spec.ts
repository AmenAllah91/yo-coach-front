import { HttpErrorResponse } from '@angular/common/http';
import { loadErrorText } from './http-error-message';

/** 2026-12-25: a client page that could not load showed « Http failure response for … ». */
describe('loadErrorText', () => {
  const fallback = 'Une erreur est survenue';

  it('never gives Angular\'s technical text', () => {
    const offline = new HttpErrorResponse({ status: 0, url: 'https://api.test/api/body-measurements/client/c1' });
    expect(offline.message).toContain('Http failure response');
    expect(loadErrorText(offline, fallback)).toBe(fallback);
    expect(loadErrorText(new HttpErrorResponse({ status: 500, url: 'https://api.test/x' }), fallback)).toBe(fallback);
    expect(loadErrorText(new Error('Cannot read properties of undefined'), fallback)).toBe(fallback);
    expect(loadErrorText(null, fallback)).toBe(fallback);
  });

  it('leaves out Spring\'s generic reasons', () => {
    expect(loadErrorText({ error: { message: 'Forbidden' } }, fallback)).toBe(fallback);
    expect(loadErrorText({ error: { message: 'No message available' } }, fallback)).toBe(fallback);
    expect(loadErrorText({ error: { message: '   ' } }, fallback)).toBe(fallback);
  });

  it('keeps the message the server wrote for the user', () => {
    const paused = new HttpErrorResponse({ status: 403, error: { message: 'Votre coaching est en pause.' } });
    expect(loadErrorText(paused, fallback)).toBe('Votre coaching est en pause.');
  });
});
