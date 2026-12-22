import { TranslateService } from '@ngx-translate/core';

/**
 * A planned check-in leaves at its hour at the client's place (CE 2026-12-22, ClientScheduleItemDto.timeZone).
 * Dates are shown in that zone, with « (heure de Julie) » when the coach's clock reads another hour.
 */

/** The zone when the browser knows it, else null (an unknown name would throw in toLocale*String). */
export function knownZone(timeZone: string | null | undefined): string | null {
  if (!timeZone) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return null;
  }
}

/** The clock of a zone at an instant, as a local Date with the same fields (for day names and « 8 h »). */
export function wallClock(at: Date, timeZone: string | null | undefined): Date {
  const zone = knownZone(timeZone);
  if (!zone) return new Date(at);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return new Date(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
}

/** True when the client's clock does not read the coach's (browser's) hour at that instant. */
export function zoneDiffers(timeZone: string | null | undefined, at: Date = new Date()): boolean {
  if (!knownZone(timeZone)) return false;
  const local = new Date(at);
  local.setMilliseconds(0);
  return wallClock(at, timeZone).getTime() !== local.getTime();
}

/** « (heure de Julie) » when the client's hour is not the coach's, '' otherwise (or without a name). */
export function clientTimeSuffix(translate: TranslateService, timeZone: string | null | undefined, who: string,
                                 at: Date = new Date()): string {
  if (!who || !zoneDiffers(timeZone, at)) return '';
  return translate.instant('CIWHEN.CLIENT_TIME', { who });
}

/** « 08:00 » → « 08:00 (heure de Julie) ». */
export function withClientTime(text: string, suffix: string): string {
  return text && suffix ? `${text} ${suffix}` : text;
}
