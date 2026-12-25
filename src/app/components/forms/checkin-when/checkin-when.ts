import { TranslateService } from '@ngx-translate/core';
import { intlLocale } from '@shared/i18n/app-lang';
import { FormScheduleDto } from '../../../models/client-schedule.model';
import { clientTimeSuffix, wallClock, withClientTime } from '../client-time';

/**
 * Simple check-ins (2026-12-22): one question « Quand ? » everywhere a check-in is sent, and one sentence that says
 * exactly what will happen (« Julie recevra « Bilan » chaque lundi à 8 h, à partir du lundi 29 décembre. À remplir
 * dans les 2 jours. »). The server (CE AssignFormRequest.mode) keeps the same rules: 08:00 by default, every 2 weeks
 * counted from the first send, 2 days to answer.
 */

export type WhenChoice = 'NOW' | 'ONCE' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
export type WeekDay = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
export const WEEK_DAYS: WeekDay[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
export const WHEN_CHOICES: WhenChoice[] = ['NOW', 'ONCE', 'WEEKLY', 'BIWEEKLY', 'MONTHLY'];

export interface CheckinWhen {
  choice: WhenChoice;
  /** ONCE: the day it leaves (yyyy-mm-dd). */
  date: string;
  /** Hour it leaves, « 08:00 » unless the coach changes it. */
  time: string;
  /** WEEKLY / BIWEEKLY. */
  weekday: WeekDay;
  /** MONTHLY: 1 to 28, or the last day. */
  monthDay: number | 'END';
}

/** What the server receives (CE AssignFormRequest: mode, dueDate, sendTime, schedule). */
export interface CheckinWhenRequest {
  mode: 'NOW' | 'ONCE' | 'REPEAT';
  dueDate?: string | null;
  sendTime?: string | null;
  schedule?: {
    frequency: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
    time: string;
    daysOfWeek?: WeekDay[];
    monthlyMode?: 'SPECIFIC' | 'END';
    monthlyDay?: number;
  } | null;
}

export const DEFAULT_WHEN_TIME = '08:00';
const GRACE_DAYS = 2;

export function isoDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDay(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function weekdayOf(date: Date): WeekDay {
  return WEEK_DAYS[(date.getDay() + 6) % 7];
}

/** The usual answer: « Chaque semaine », today's weekday, at 8 h. */
export function defaultWhen(now: Date = new Date()): CheckinWhen {
  return {
    choice: 'WEEKLY',
    date: isoDay(addDays(now, 1)),
    time: DEFAULT_WHEN_TIME,
    weekday: weekdayOf(now),
    monthDay: Math.min(now.getDate(), 28),
  };
}

/** The answer a send already has (« Modifier »), or an old template's rhythm as a first answer. */
export function whenFromSchedule(schedule: FormScheduleDto | null | undefined, dueAt?: string | null,
                                 now: Date = new Date(), timeZone?: string | null): CheckinWhen {
  const base = defaultWhen(now);
  const time = schedule?.time ? String(schedule.time).slice(0, 5) : base.time;
  const frequency = (schedule?.frequency || '').toUpperCase();
  const day = (schedule?.daysOfWeek?.[0] || '').toUpperCase() as WeekDay;
  const weekday = WEEK_DAYS.includes(day) ? day : base.weekday;
  if (frequency === 'WEEKLY' || frequency === 'DAILY') return { ...base, choice: 'WEEKLY', time, weekday };
  if (frequency === 'BIWEEKLY') return { ...base, choice: 'BIWEEKLY', time, weekday };
  if (frequency === 'MONTHLY') {
    const monthDay: number | 'END' = schedule?.monthlyMode === 'END' ? 'END'
      : schedule?.monthlyMode === 'START' ? 1 : Math.min(schedule?.monthlyDay || 1, 28);
    return { ...base, choice: 'MONTHLY', time, monthDay };
  }
  if (dueAt) {
    const sent = new Date(dueAt);
    if (!Number.isNaN(sent.getTime())) {
      // The client's day and hour: what the server reads back (2026-12-22).
      const at = wallClock(sent, timeZone);
      const hh = String(at.getHours()).padStart(2, '0');
      const mm = String(at.getMinutes()).padStart(2, '0');
      return { ...base, choice: 'ONCE', date: isoDay(at), time: `${hh}:${mm}` };
    }
  }
  return base;
}

export function whenRequest(when: CheckinWhen): CheckinWhenRequest {
  const time = when.time || DEFAULT_WHEN_TIME;
  switch (when.choice) {
    case 'NOW':
      return { mode: 'NOW' };
    case 'ONCE':
      return { mode: 'ONCE', dueDate: when.date, sendTime: time };
    case 'MONTHLY':
      return {
        mode: 'REPEAT',
        schedule: when.monthDay === 'END'
          ? { frequency: 'MONTHLY', time, monthlyMode: 'END' }
          : { frequency: 'MONTHLY', time, monthlyMode: 'SPECIFIC', monthlyDay: when.monthDay },
      };
    default:
      return { mode: 'REPEAT', schedule: { frequency: when.choice, time, daysOfWeek: [when.weekday] } };
  }
}

function atTime(day: Date, time: string): Date {
  const [h, m] = (time || DEFAULT_WHEN_TIME).split(':').map(Number);
  const at = new Date(day);
  at.setHours(h || 0, m || 0, 0, 0);
  return at;
}

/** When the first check-in leaves (same rules as the server's FormScheduleCalculator). */
export function firstSend(when: CheckinWhen, now: Date = new Date()): Date {
  if (when.choice === 'NOW') return now;
  if (when.choice === 'ONCE') return atTime(parseDay(when.date), when.time);
  if (when.choice === 'MONTHLY') {
    for (let i = 0; i < 2; i++) {
      const month = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const last = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const day = when.monthDay === 'END' ? last : Math.min(when.monthDay, last);
      const candidate = atTime(new Date(month.getFullYear(), month.getMonth(), day), when.time);
      if (candidate > now) return candidate;
    }
  }
  for (let i = 0; i <= 7; i++) {
    const candidate = atTime(addDays(now, i), when.time);
    if (weekdayOf(candidate) === when.weekday && candidate > now) return candidate;
  }
  return atTime(addDays(now, 7), when.time);
}

/** A choice that cannot be sent, as a text key; null when it is fine. */
export function whenError(when: CheckinWhen, now: Date = new Date()): string | null {
  if (when.choice === 'ONCE') {
    if (!when.date) return 'CIWHEN.ERR_DAY';
    if (firstSend(when, now) <= now) return 'CIWHEN.ERR_PAST';
  }
  return null;
}

/** « 8 h », « 8 h 30 » in French; « 8:00 » otherwise. */
export function prettyTime(time: string, lang?: string): string {
  const [h, m] = (time || DEFAULT_WHEN_TIME).split(':').map(Number);
  if ((lang || 'fr').startsWith('fr')) return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
  return `${h}:${String(m || 0).padStart(2, '0')}`;
}

/** « lundi 29 décembre » (the year when it is not this one). */
export function longDay(date: Date, lang?: string): string {
  const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };
  if (date.getFullYear() !== new Date().getFullYear()) options.year = 'numeric';
  return date.toLocaleDateString(intlLocale(lang, 'fr-FR'), options);
}

/** « lundi » in the coach's language. */
export function weekdayName(day: WeekDay, lang?: string): string {
  const monday = new Date(2024, 0, 1); // a Monday
  return addDays(monday, WEEK_DAYS.indexOf(day)).toLocaleDateString(intlLocale(lang, 'fr-FR'), { weekday: 'long' });
}

function monthDayText(translate: TranslateService, day: number | 'END'): string {
  if (day === 'END') return translate.instant('CIWHEN.MONTH_END_SHORT');
  return day === 1 ? translate.instant('CIWHEN.MONTH_FIRST_SHORT') : String(day);
}

/**
 * The sentence shown before « Assigner » and after it: who gets what, when, and until when to answer.
 * {@code who}: the client's first name, or « Chacun de vos 3 clients ».
 */
export interface WhenSentenceOptions {
  /** Sends on hold: « Il partira quand votre compte sera débloqué. » at the end. */
  paused?: boolean;
  /** The client's zone: « 8 h (heure de Julie) » when the coach's clock reads another hour. */
  clientTimeZone?: string | null;
}

export function whenSentence(translate: TranslateService, when: CheckinWhen, who: string, title: string,
                             lang?: string, now: Date = new Date(), options: WhenSentenceOptions = {}): string {
  const sentence = whenSentenceText(translate, when, who, title, lang, now, options);
  return options.paused ? sentence + ' ' + translate.instant('CIWHEN.S_PAUSED') : sentence;
}

function whenSentenceText(translate: TranslateService, when: CheckinWhen, who: string, title: string,
                          lang: string | undefined, now: Date, options: WhenSentenceOptions): string {
  const first = firstSend(when, now);
  const params = {
    who: who || translate.instant('CIWHEN.WHO_CLIENT'),
    title: title || translate.instant('CIWHEN.THIS_CHECKIN'),
    time: withClientTime(prettyTime(when.time, lang), clientTimeSuffix(translate, options.clientTimeZone, who, now)),
    date: longDay(first, lang),
    first: longDay(first, lang),
    day: when.choice === 'MONTHLY' ? monthDayText(translate, when.monthDay) : weekdayName(when.weekday, lang),
  };
  const deadline = longDay(addDays(first, GRACE_DAYS), lang);
  switch (when.choice) {
    case 'NOW':
      return translate.instant('CIWHEN.S_NOW', params) + ' ' + translate.instant('CIWHEN.S_DEADLINE', { date: deadline });
    case 'ONCE':
      return translate.instant('CIWHEN.S_ONCE', params) + ' ' + translate.instant('CIWHEN.S_DEADLINE', { date: deadline });
    default: {
      const key = when.choice === 'MONTHLY' && when.monthDay === 'END' ? 'CIWHEN.S_MONTHLY_END' : 'CIWHEN.S_' + when.choice;
      return [translate.instant(key, params), translate.instant('CIWHEN.S_DEADLINE_REPEAT'),
        translate.instant('CIWHEN.S_STOP')].join(' ');
    }
  }
}

/** The short line of a planned send in a list: « Chaque lundi à 8 h », « Une seule fois, le mardi 23 décembre à 8 h ». */
export function whenLine(translate: TranslateService, schedule: FormScheduleDto | null | undefined,
                         dueAt: string | null | undefined, repeats: boolean, lang?: string,
                         timeZone?: string | null, who = ''): string {
  const frequency = (schedule?.frequency || '').toUpperCase();
  if (!repeats || !frequency) {
    const sent = dueAt ? new Date(dueAt) : null;
    if (!sent || Number.isNaN(sent.getTime())) return translate.instant('CIWHEN.L_ONCE_NODATE');
    // Day and hour at the client's place, said so when the coach's clock differs (2026-12-22).
    const at = wallClock(sent, timeZone);
    const hh = String(at.getHours()).padStart(2, '0');
    const mm = String(at.getMinutes()).padStart(2, '0');
    const time = withClientTime(prettyTime(`${hh}:${mm}`, lang), clientTimeSuffix(translate, timeZone, who, sent));
    return translate.instant('CIWHEN.L_ONCE', { date: longDay(at, lang), time });
  }
  const time = prettyTime(schedule?.time ? String(schedule.time).slice(0, 5) : DEFAULT_WHEN_TIME, lang);
  const days = (schedule?.daysOfWeek || []).map((d) => String(d).toUpperCase() as WeekDay)
    .filter((d) => WEEK_DAYS.includes(d)).map((d) => weekdayName(d, lang)).join(', ');
  switch (frequency) {
    case 'DAILY':
      return translate.instant('CIWHEN.L_DAILY', { time });
    case 'WEEKLY':
      return translate.instant('CIWHEN.L_WEEKLY', { day: days || '—', time });
    case 'BIWEEKLY':
      return schedule?.biweeklyWeeks && !schedule?.startDate
        ? translate.instant('CIWHEN.L_BIWEEKLY_OLD', { day: days || '—', time,
            weeks: translate.instant('SCHED.BIWEEKLY_WEEKS_' + schedule.biweeklyWeeks) })
        : translate.instant('CIWHEN.L_BIWEEKLY', { day: days || '—', time });
    case 'MONTHLY': {
      if (schedule?.monthlyMode === 'END') return translate.instant('CIWHEN.L_MONTHLY_END', { time });
      const day = schedule?.monthlyMode === 'START' ? 1 : (schedule?.monthlyDay || 1);
      return translate.instant('CIWHEN.L_MONTHLY', { day: monthDayText(translate, day), time });
    }
    default:
      return translate.instant('CIWHEN.L_ONCE_NODATE');
  }
}

/** What the server answered, in one sentence for the coach (2026-12-22): null when everything left as asked. */
export function whenProblem(translate: TranslateService, res: { created?: unknown[]; errors?: { reason?: string }[] } | null,
                            who: string): string | null {
  const errors = res?.errors ?? [];
  if (!errors.length) return null;
  const count = (reason: string) => errors.filter((e) => e?.reason === reason).length;
  const open = count('ALREADY_OPEN');
  const same = count('ALREADY_ASSIGNED');
  // n° 18 2026-12-25: « Une fois » on a day this questionnaire already reaches the client (planned, or sent today).
  const day = count('SAME_DAY');
  const other = errors.length - open - same - day;
  const one = errors.length === 1 && !!who;
  const parts: string[] = [];
  if (open) parts.push(translate.instant(one ? 'CIWHEN.P_OPEN_ONE' : 'CIWHEN.P_OPEN', { who, count: open }));
  if (same) parts.push(translate.instant(one ? 'CIWHEN.P_SAME_ONE' : 'CIWHEN.P_SAME', { who, count: same }));
  if (day) parts.push(translate.instant(one ? 'CIWHEN.P_DAY_ONE' : 'CIWHEN.P_DAY', { who, count: day }));
  if (other) parts.push(translate.instant('CIWHEN.P_OTHER', { count: other }));
  return parts.join(' ');
}

/** True when the answer repeats (« Chaque … »): it replaces the series this client already has for the check-in. */
export function whenRepeats(when: CheckinWhen): boolean {
  return when.choice === 'WEEKLY' || when.choice === 'BIWEEKLY' || when.choice === 'MONTHLY';
}

/** The orange « Envois en pause » text for the server's reason (2026-12-22); a reason not known reads as the plan's. */
export function pausedTextKey(reason: string | null | undefined): string {
  return reason === 'READ_ONLY' ? 'CIWHEN.PAUSED_READ_ONLY' : 'CIWHEN.PAUSED_PLAN';
}

/** A read-only account can also come back by keeping 3 clients (« Garder mes clients »). */
export function pausedKeepsClients(reason: string | null | undefined): boolean {
  return reason === 'READ_ONLY';
}
