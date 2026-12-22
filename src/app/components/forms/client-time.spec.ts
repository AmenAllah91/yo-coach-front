import { TranslateService } from '@ngx-translate/core';
import { clientTimeSuffix, knownZone, wallClock, withClientTime, zoneDiffers } from './client-time';

/** Send hours are the client's (2026-12-22): shown in the client's zone, said so when the coach's clock differs. */
describe('client-time', () => {
  const translate = { instant: (_: string, p: { who: string }) => `(heure de ${p.who})` } as unknown as TranslateService;
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // A zone that is never the browser's clock: +14 h or -10 h.
  const otherZone = new Date().getTimezoneOffset() === -840 ? 'Pacific/Honolulu' : 'Pacific/Kiritimati';
  const at = new Date('2026-12-15T07:00:00Z');

  it('reads the clock of a zone', () => {
    const montreal = wallClock(at, 'America/Montreal');
    expect([montreal.getDate(), montreal.getHours(), montreal.getMinutes()]).toEqual([15, 2, 0]);
    const tunis = wallClock(at, 'Africa/Tunis');
    expect(tunis.getHours()).toBe(8);
    // No zone, or one the browser does not know: the browser's clock.
    expect(wallClock(at, null).getTime()).toBe(at.getTime());
    expect(wallClock(at, 'Nowhere/Town').getTime()).toBe(at.getTime());
    expect(knownZone('Nowhere/Town')).toBeNull();
  });

  it('says « (heure de Julie) » only when the clocks differ', () => {
    expect(zoneDiffers(browserZone, at)).toBeFalse();
    expect(zoneDiffers(otherZone, at)).toBeTrue();
    expect(zoneDiffers(null, at)).toBeFalse();
    expect(clientTimeSuffix(translate, otherZone, 'Julie', at)).toBe('(heure de Julie)');
    expect(clientTimeSuffix(translate, browserZone, 'Julie', at)).toBe('');
    expect(clientTimeSuffix(translate, otherZone, '', at)).toBe('');
    expect(withClientTime('8 h', '(heure de Julie)')).toBe('8 h (heure de Julie)');
    expect(withClientTime('8 h', '')).toBe('8 h');
  });
});
