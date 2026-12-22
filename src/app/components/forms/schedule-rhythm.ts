import { TranslateService } from '@ngx-translate/core';
import { intlLocale } from '@shared/i18n/app-lang';
import { yearIfOther } from '@shared/models/date-year';
import { ClientScheduleItemDto } from '../../models/client-schedule.model';
import { clientTimeSuffix, knownZone, wallClock, withClientTime } from './client-time';

/**
 * A planned check-in send (client profile, « Programmés » of the answers page, 2026-12-09): how often it leaves and
 * when the next one leaves. Shared so the two pages say it the same way.
 */

/** Hour of a check-in sent once on a later date, unless the coach changes it (it left at midnight before). */
export const DEFAULT_SEND_TIME = '08:00';

/** A send that repeats (FORM_SCHEDULE with a rhythm); else it leaves once, on its date. */
export function isRepeatingSend(item: ClientScheduleItemDto | null | undefined): boolean {
  return !!item?.schedule?.frequency && item.source !== 'ONE_TIME';
}

/** "09:00:00" → "09:00". */
export function shortTime(value?: string | null): string {
  return value ? String(value).slice(0, 5) : '';
}

/** « Chaque semaine · Lundi à 08:00 », « Tous les jours à 09:00 »; a send made once: « Une seule fois ». */
export function scheduleRhythm(translate: TranslateService, item: ClientScheduleItemDto): string {
  const schedule = item.schedule;
  if (!isRepeatingSend(item)) return translate.instant('SCHED.ONE_TIME_DETAIL');
  const frequency = (schedule?.frequency || '').toUpperCase();
  const days = (schedule?.daysOfWeek || []).map((day) => translate.instant('DAY_' + day.toUpperCase())).join(', ');
  let label: string;
  switch (frequency) {
    case 'DAILY':
      label = translate.instant('SCHED.EVERY_DAY');
      break;
    case 'WEEKLY':
      label = translate.instant('SCHED.WEEKLY_ON', { days: days || '—' });
      break;
    case 'BIWEEKLY': {
      const weeks = schedule?.biweeklyWeeks ? ' (' + translate.instant('SCHED.BIWEEKLY_WEEKS_' + schedule.biweeklyWeeks) + ')' : '';
      label = translate.instant('SCHED.BIWEEKLY_ON', { days: days || '—' }) + weeks;
      break;
    }
    case 'MONTHLY':
      label = schedule?.monthlyMode === 'START'
        ? translate.instant('SCHED.MONTHLY_START')
        : schedule?.monthlyMode === 'END'
          ? translate.instant('SCHED.MONTHLY_END')
          : translate.instant('SCHED.MONTHLY_DAY', { day: schedule?.monthlyDay ?? '—' });
      break;
    default:
      return translate.instant('SCHED.ONE_TIME_DETAIL');
  }
  const time = shortTime(schedule?.time);
  return time ? label + ' ' + translate.instant('SCHED.AT_TIME', { time }) : label;
}

/**
 * When it leaves: « mar. 9 déc., 08:00 » (the year when it is not this one). With the client's zone (2026-12-22) the
 * day and hour are the client's.
 */
export function sendDate(iso: string | null | undefined, lang: string | undefined, timeZone?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const locale = intlLocale(lang, 'en-GB');
  const zone = knownZone(timeZone) ?? undefined;
  // Another year shows it: « mar. 20 juil. » alone read as a past date for a send in July 2027.
  const day = date.toLocaleDateString(locale, {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: zone, ...yearIfOther(wallClock(date, zone)),
  });
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: zone });
  return `${day}, ${time}`;
}

/** {@link sendDate} of a planned send, with « (heure de Julie) » when the client's clock is not the coach's. */
export function plannedSendDate(translate: TranslateService, item: ClientScheduleItemDto | null | undefined,
                                who: string, lang: string | undefined): string {
  const text = sendDate(item?.dueAt, lang, item?.timeZone);
  if (!text || !item?.dueAt) return text;
  return withClientTime(text, clientTimeSuffix(translate, item.timeZone, who, new Date(item.dueAt)));
}
