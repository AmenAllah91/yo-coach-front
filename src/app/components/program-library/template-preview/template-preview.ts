/**
 * « Voir » of a YoCoach template (2026-12-09): its weeks, days and exercises, read only, before the coach copies it.
 * Pure functions: no Angular import, tested by tests/template-preview.test.cjs.
 */
import { daysInCalendarOrder } from '@shared/models/program-days';
import { isDefaultDayTitle } from '@shared/models/workout-day-title';

export interface PreviewExercise {
  name: string;
  /** « 4 × 8 », « 3 × 12/10/8 », « 3 × 30 s », « 2 × 20 min »; empty when the sets say nothing. */
  detail: string;
}

export interface PreviewDay {
  /** 1 to 7, the place of the day in its week. */
  number: number;
  /** A title the coach wrote (« Push »); empty for « Day 3 ». */
  title: string;
  rest: boolean;
  exercises: PreviewExercise[];
}

export interface PreviewWeek {
  number: number;
  days: PreviewDay[];
}

export interface TemplatePreview {
  weeks: PreviewWeek[];
  /** Days with at least one exercise. */
  sessions: number;
}

const DAYS_PER_WEEK = 7;

/** How a set is counted: seconds (an exercise measured in time), minutes (cardio) or repetitions. */
function measure(exercise: any): 'TIME' | 'CARDIO' | 'REPS' {
  if (String(exercise?.measure || '').toUpperCase() === 'TIME') return 'TIME';
  return String(exercise?.type || exercise?.exerciseRef?.type || '').toUpperCase() === 'CARDIO' ? 'CARDIO' : 'REPS';
}

/** « 4 × 8 »: the number of sets, then their value (all the same) or each one (12/10/8). */
export function setsDetail(exercise: any): string {
  const sets: any[] = Array.isArray(exercise?.sets) ? exercise.sets : [];
  if (!sets.length) return '';
  const kind = measure(exercise);
  const unit = kind === 'TIME' ? ' s' : kind === 'CARDIO' ? ' min' : '';
  const values = sets.map((set) => {
    const value = kind === 'TIME' ? set?.durationSec : kind === 'CARDIO' ? set?.duration : set?.reps;
    return value === null || value === undefined ? '' : String(value).trim();
  });
  if (values.some((value) => !value)) return '';
  const distinct = Array.from(new Set(values));
  return `${sets.length} × ${distinct.length === 1 ? distinct[0] : values.join('/')}${unit}`;
}

function exercisesOf(day: any): PreviewExercise[] {
  const sessions: any[] = Array.isArray(day?.workoutSessions) ? day.workoutSessions : day?.session ? [day.session] : [];
  return sessions
    .flatMap((session) => (Array.isArray(session?.exercises) ? session.exercises : []))
    .map((exercise: any) => ({
      name: String(exercise?.name || exercise?.exerciseRef?.name || '').trim(),
      detail: setsDetail(exercise),
    }))
    .filter((exercise: PreviewExercise) => !!exercise.name);
}

/** The template's days in calendar order, 7 per week (a last week started counts). */
export function templatePreview(days: any[] | null | undefined): TemplatePreview {
  const ordered = daysInCalendarOrder(Array.isArray(days) ? days.filter(Boolean) : []);
  const weeks: PreviewWeek[] = [];
  let sessions = 0;
  ordered.forEach((day: any, index: number) => {
    const rest = !!(day?.isRestDay || day?.restDay);
    const exercises = rest ? [] : exercisesOf(day);
    if (exercises.length) sessions += 1;
    const weekIndex = Math.floor(index / DAYS_PER_WEEK);
    if (!weeks[weekIndex]) weeks[weekIndex] = { number: weekIndex + 1, days: [] };
    const title = day?.title || day?.name;
    weeks[weekIndex].days.push({
      number: (index % DAYS_PER_WEEK) + 1,
      title: isDefaultDayTitle(title) ? '' : String(title).trim(),
      rest,
      exercises,
    });
  });
  return { weeks, sessions };
}
