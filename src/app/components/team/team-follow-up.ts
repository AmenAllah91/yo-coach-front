import { TeamFollowUpMember, TeamMember } from '../../service/team-api.service';
import { TeamModule, moduleLevel } from '../../service/team-space.service';

/**
 * Équipe 2026-12-29: the follow-up of each assistant on the head coach's team page, as Trainerize, Everfit and TrueCoach
 * show it: his clients, his last visit, the messages and questionnaires that wait for him, and how his clients train.
 * Pure functions: the page builds each line once, when the team or the follow-up is read (no polling).
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The window of the adherence when the server does not say it. */
export const FOLLOW_UP_DAYS = 28;
/** Not seen for more than 7 days: worth a look. */
const SEEN_WARN_DAYS = 7;
/** A client who waits for an answer for more than 24 h: worth a look. */
const WAIT_WARN_MS = DAY;
/** Under 50 % of the planned workouts done: worth a look. */
const ADHERENCE_WARN = 50;

/** A text of the follow-up: a translation key and its values. */
export interface FollowUpText {
  key: string;
  params: Record<string, unknown>;
}

export type FollowUpKind = 'CLIENTS' | 'SEEN' | 'MESSAGES' | 'CHECKINS' | 'ADHERENCE';

export interface FollowUpChip {
  kind: FollowUpKind;
  icon: string;
  text: FollowUpText;
  /** Said right after the text, with its own punctuation: « · téléphone », « (depuis 2 jours) ». */
  more: FollowUpText | null;
  /** Shown on hover (title). */
  hint: FollowUpText | null;
  /** Worth a look: the soft warning colour of the app, never a red alarm. */
  warn: boolean;
}

export interface FollowUpLine {
  chips: FollowUpChip[];
}

const t = (key: string, params: Record<string, unknown> = {}): FollowUpText => ({ key: `TEAM_FOLLOW_UP.${key}`, params });

/** « 1 client » / « 12 clients »: ngx-translate has no plural rules, the project uses _ONE and _MANY. */
const counted = (key: string, count: number, params: Record<string, unknown> = {}): FollowUpText =>
  t(`${key}_${count === 1 ? 'ONE' : 'MANY'}`, { count, ...params });

export function parseDate(at: string | null | undefined): Date | null {
  if (!at) return null;
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Whole calendar days from [from] to [now], in the coach's own time: 0 today (and for a date in the future). */
export function calendarDaysAgo(from: Date, now: Date): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.max(0, Math.round((end - start) / DAY)); // round: a change of hour (DST) makes a day 23 or 25 h
}

/** « Vu aujourd'hui » / « Vu hier » / « Vu il y a 3 jours » / « Jamais connecté ». */
export function lastSeenText(at: Date | null, now: Date): FollowUpText {
  if (!at) return t('SEEN_NEVER');
  const days = calendarDaysAgo(at, now);
  if (days === 0) return t('SEEN_TODAY');
  if (days === 1) return t('SEEN_YESTERDAY');
  return t('SEEN_DAYS_AGO', { count: days });
}

/** « (depuis 20 min) » / « (depuis 5 h) » / « (depuis 1 jour) » / « (depuis 3 jours) ». */
export function waitingSinceText(since: Date, now: Date): FollowUpText {
  const waited = Math.max(0, now.getTime() - since.getTime());
  if (waited < HOUR) return t('SINCE_MINUTES', { count: Math.max(1, Math.floor(waited / MINUTE)) });
  if (waited < DAY) return t('SINCE_HOURS', { count: Math.floor(waited / HOUR) });
  return counted('SINCE_DAYS', Math.floor(waited / DAY));
}

/** The right of the assistant on a module is « Aucun »: what belongs to it is not shown. */
function noRight(member: TeamMember | null | undefined, module: TeamModule): boolean {
  return !!member && moduleLevel(member.permissions, module) === 'NONE';
}

/**
 * The chips of one assistant, in the order a head coach reads them. A count the server leaves null (his right is
 * « Aucun ») is left out; the adherence says « — » when nothing was planned, never « 0 % ».
 *
 * [formatDate] writes the exact moment of the last visit (hint), in the language of the app.
 */
export function followUpLine(data: TeamFollowUpMember, member: TeamMember | null | undefined, days: number | null | undefined,
                             now: Date = new Date(), formatDate: (date: Date) => string = (date) => date.toISOString()): FollowUpLine {
  const span = days && days > 0 ? days : FOLLOW_UP_DAYS;
  const chips: FollowUpChip[] = [];

  const clients = Math.max(0, data.clients ?? 0);
  chips.push({ kind: 'CLIENTS', icon: 'users', text: clients ? counted('CLIENTS', clients) : t('CLIENTS_NONE'), more: null,
    hint: null, warn: false });

  const seen = parseDate(data.lastSeenAt);
  const channel = seen && (data.lastChannel === 'WEB' || data.lastChannel === 'APP') ? data.lastChannel : null;
  chips.push({
    kind: 'SEEN',
    icon: channel === 'APP' ? 'smartphone' : channel === 'WEB' ? 'monitor' : 'clock',
    text: lastSeenText(seen, now),
    more: channel ? t(`CHANNEL_${channel}`) : null,
    hint: seen ? t('SEEN_HINT', { date: formatDate(seen) }) : null,
    // A suspended assistant cannot come in: his absence says nothing.
    warn: !!seen && member?.status !== 'SUSPENDED' && calendarDaysAgo(seen, now) > SEEN_WARN_DAYS,
  });

  if (data.messagesWaiting != null && !noRight(member, 'CHAT')) {
    const waiting = Math.max(0, data.messagesWaiting);
    const since = waiting ? parseDate(data.oldestWaitingAt) : null;
    chips.push({
      kind: 'MESSAGES', icon: 'message-square',
      text: waiting ? counted('MESSAGES', waiting) : t('MESSAGES_NONE'),
      more: since ? waitingSinceText(since, now) : null,
      hint: t('MESSAGES_HINT'),
      warn: !!since && now.getTime() - since.getTime() > WAIT_WARN_MS,
    });
  }

  if (data.checkInsToReview != null && !noRight(member, 'TRACKING')) {
    const toReview = Math.max(0, data.checkInsToReview);
    chips.push({ kind: 'CHECKINS', icon: 'clipboard-list', text: toReview ? counted('CHECKINS', toReview) : t('CHECKINS_NONE'),
      more: null, hint: null, warn: false });
  }

  if (!noRight(member, 'TRAINING')) {
    const rate = data.adherenceRate;
    const planned = data.adherencePlanned;
    // Nothing planned: « — », never « 0 % ».
    const shown = rate != null && Number.isFinite(rate) && planned !== 0 ? Math.min(100, Math.max(0, Math.round(rate))) : null;
    chips.push({
      kind: 'ADHERENCE', icon: 'activity',
      text: shown === null ? t('ADHERENCE_EMPTY') : t('ADHERENCE', { rate: shown }),
      more: null,
      hint: shown === null ? t('ADHERENCE_EMPTY_HINT', { days: span })
        : planned ? t('ADHERENCE_HINT', { done: data.adherenceDone ?? 0, planned, days: span }) : null,
      warn: shown !== null && shown < ADHERENCE_WARN,
    });
  }

  return { chips };
}

/** The follow-up is shown for the members who work (or worked) in the team: not for an invitation. */
export function hasFollowUp(member: TeamMember): boolean {
  return member.status === 'ACTIVE' || member.status === 'SUSPENDED';
}
