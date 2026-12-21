import type { QuestionItem } from './create-form.component';
import type { CheckinMeasurement } from '../services/forms-api.service';

/**
 * Ready-made check-in questions the coach ticks instead of writing them (2026-12-03). Each one becomes an ordinary
 * question, written in the coach's language when it is added. The ratings all read « 5 = good » (sleep, energy, hunger
 * control, stress management): the inbox flags a rating of 2/5 or less as a warning.
 */
export type StarterBlock = 'week' | 'numbers';

export interface CheckInStarter {
  id: string;
  block: StarterBlock;
  type: 'long-text' | 'multiple-choice' | 'yes-no' | 'number' | 'star-rating' | 'progress-photo';
  /** Translation key of the question. */
  label: string;
  /** Translation keys of the answers, for a choice. */
  options?: string[];
  required: boolean;
  /** Ticked when the list opens. */
  picked: boolean;
  /** Number: also saved in the client's body measurements. */
  measurement?: CheckinMeasurement;
}

export const STARTER_BLOCKS: ReadonlyArray<{ id: StarterBlock; label: string }> = [
  { id: 'week', label: 'CHECKIN_STARTER_BLOCK_WEEK' },
  { id: 'numbers', label: 'CHECKIN_STARTER_BLOCK_NUMBERS' },
];

export const CHECK_IN_STARTERS: readonly CheckInStarter[] = [
  { id: 'week', block: 'week', type: 'long-text', label: 'CHECKIN_STARTER_Q_WEEK', required: true, picked: true },
  {
    id: 'nutrition', block: 'week', type: 'multiple-choice', label: 'CHECKIN_STARTER_Q_NUTRITION', required: true, picked: true,
    options: ['CHECKIN_STARTER_OPT_PERFECT', 'CHECKIN_STARTER_OPT_MOSTLY', 'CHECKIN_STARTER_OPT_PARTLY', 'CHECKIN_STARTER_OPT_NOT_AT_ALL'],
  },
  { id: 'workouts', block: 'week', type: 'yes-no', label: 'CHECKIN_STARTER_Q_WORKOUTS', required: true, picked: true },
  { id: 'hardest', block: 'week', type: 'long-text', label: 'CHECKIN_STARTER_Q_HARDEST', required: false, picked: false },
  { id: 'coach', block: 'week', type: 'long-text', label: 'CHECKIN_STARTER_Q_COACH', required: false, picked: true },
  {
    id: 'weight', block: 'numbers', type: 'number', label: 'CHECKIN_STARTER_Q_WEIGHT', required: true, picked: true,
    measurement: 'BODYWEIGHT',
  },
  {
    id: 'waist', block: 'numbers', type: 'number', label: 'CHECKIN_STARTER_Q_WAIST', required: false, picked: false,
    measurement: 'WAIST',
  },
  { id: 'sleep', block: 'numbers', type: 'star-rating', label: 'CHECKIN_STARTER_Q_SLEEP', required: true, picked: true },
  { id: 'energy', block: 'numbers', type: 'star-rating', label: 'CHECKIN_STARTER_Q_ENERGY', required: true, picked: true },
  { id: 'hunger', block: 'numbers', type: 'star-rating', label: 'CHECKIN_STARTER_Q_HUNGER', required: true, picked: false },
  { id: 'stress', block: 'numbers', type: 'star-rating', label: 'CHECKIN_STARTER_Q_STRESS', required: true, picked: false },
  { id: 'photos', block: 'numbers', type: 'progress-photo', label: 'CHECKIN_STARTER_Q_PHOTOS', required: false, picked: false },
];

/** The kind of answer shown on the row, with the words of the add-question menu. */
export const STARTER_TYPE_LABELS: Readonly<Record<CheckInStarter['type'], string>> = {
  'long-text': 'LONG_ANSWER_LABEL',
  'multiple-choice': 'MULTIPLE_CHOICE_LABEL',
  'yes-no': 'YES_NO_LABEL',
  'number': 'NUMBER_LABEL',
  'star-rating': 'STAR_RATING_LABEL',
  'progress-photo': 'PHOTO_QUESTION_LABEL',
};

function sameText(text: string): string {
  return (text ?? '').trim().replace(/\s+/g, ' ').replace(/[’‘]/g, "'").toLocaleLowerCase();
}

/** The ready-made questions not in the check-in yet: one is there when a question has its text (case and spaces aside). */
export function availableStarters(questionTexts: string[], t: (key: string) => string): CheckInStarter[] {
  const present = new Set(questionTexts.map(sameText).filter(Boolean));
  return CHECK_IN_STARTERS.filter(s => !present.has(sameText(t(s.label))));
}

/** The ticks a list opens with: the usual questions among the ones offered. */
export function defaultStarterPicks(starters: CheckInStarter[]): Set<string> {
  return new Set(starters.filter(s => s.picked).map(s => s.id));
}

/** The ticked questions, in the list's order, written in the coach's language (no part, no condition yet). */
export function starterQuestions(
  starters: CheckInStarter[],
  picks: ReadonlySet<string>,
  t: (key: string) => string,
  newId: (prefix: string) => string,
): Array<Omit<QuestionItem, 'sectionId' | 'condition'>> {
  return starters.filter(s => picks.has(s.id)).map(s => ({
    id: newId('q'),
    type: s.type,
    text: t(s.label),
    isRequired: s.required,
    ...(s.options ? { options: s.options.map(o => t(o)), optionIds: s.options.map(() => newId('opt')) } : {}),
    ...(s.type === 'star-rating' ? { maxStars: 5 } : {}),
    ...(s.measurement ? { measurement: s.measurement } : {}),
  }));
}
