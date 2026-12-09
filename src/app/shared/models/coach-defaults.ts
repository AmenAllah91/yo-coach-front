/**
 * Coach settings added on 2026-12-09 (server: CoachSettings, phone: coach_settings.dart). A value never chosen (or
 * unknown to an older server) is the rule from before: a client is « inactif » after 7 days, a new exercise rests one
 * minute between sets, a new program lasts 4 weeks.
 */

/** « Prévenez-moi si un client ne fait rien pendant [N] jours » (Settings › Notifications). */
export const INACTIVE_DAY_CHOICES = [3, 5, 7, 14];
export const DEFAULT_INACTIVE_DAYS = 7;

/** « Repos entre les séries » (Settings › Preferences › Workouts), in seconds. */
export const DEFAULT_REST_SECONDS = 60;
export const MAX_REST_SECONDS = 600;

/** « Durée d'un nouveau programme » (Settings › Preferences › General), in weeks. */
export const DEFAULT_PROGRAM_WEEKS = 4;
/** The same choices as the creation windows (workout and nutrition), so the default is always one of theirs. */
export const PROGRAM_WEEK_CHOICES = [1, 2, 3, 4, 5, 6, 8, 10, 12];

export function inactiveDaysOf(value: unknown): number {
  const days = Number(value);
  return INACTIVE_DAY_CHOICES.includes(days) ? days : DEFAULT_INACTIVE_DAYS;
}

export function restSecondsOf(value: unknown): number {
  if (value === null || value === undefined || value === '') return DEFAULT_REST_SECONDS;
  const seconds = Number(value);
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= MAX_REST_SECONDS ? seconds : DEFAULT_REST_SECONDS;
}

/** One of the creation windows' choices (another value would leave their list without a selection). */
export function programWeeksOf(value: unknown): number {
  const weeks = Number(value);
  return PROGRAM_WEEK_CHOICES.includes(weeks) ? weeks : DEFAULT_PROGRAM_WEEKS;
}

/** A rest in seconds as the program editors store it on a set (minutes + seconds). */
export function restParts(seconds: number): { restMin: number; restSec: number } {
  const total = restSecondsOf(seconds);
  return { restMin: Math.floor(total / 60), restSec: total % 60 };
}

/** No activity for {@code days} days or more; never active counts as inactive (the client list's red date). */
export function inactiveSince(lastActivityAt: string | null | undefined, days: number, now: number = Date.now()): boolean {
  if (!lastActivityAt) return true;
  return now - new Date(lastActivityAt).getTime() >= inactiveDaysOf(days) * 86_400_000;
}
