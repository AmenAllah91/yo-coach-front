/**
 * « Jusqu'au … » or « Sans fin » when a check-in that repeats is assigned (2026-12-09). Before, an end date was
 * required and its box had no name. « Sans fin » is sent as noEndDate (CE AssignFormRequest, same day): the series
 * runs until the coach stops it. No imports: tested in Node (tests/checkin-until.test.cjs).
 */
export interface UntilChoice {
  /** « Sans fin » ticked. */
  noEnd: boolean;
  /** The last day (yyyy-mm-dd) when « Sans fin » is not ticked. */
  until: string;
}

/** « Sans fin » first: nothing to fill in to send a check-in every week. */
export function defaultUntil(): UntilChoice {
  return { noEnd: true, until: '' };
}

/** What is missing, as a translation key; null when the choice can be sent. {@code today}: yyyy-mm-dd. */
export function untilError(choice: UntilChoice, today: string): string | null {
  if (choice.noEnd) return null;
  if (!choice.until) return 'CHECKIN_UNTIL_REQUIRED';
  if (today && choice.until < today) return 'CHECKIN_UNTIL_PAST';
  return null;
}

/** The fields of the request for a check-in that repeats. */
export function untilFields(choice: UntilChoice): { endDate: string | null; noEndDate?: boolean } {
  return choice.noEnd ? { endDate: null, noEndDate: true } : { endDate: choice.until || null };
}

/** « Programmer » when the check-in goes out later (a rhythm or a chosen date), « Assigner » when it goes now. */
export function assignButtonKey(recurring: boolean, laterDate: boolean): string {
  return recurring || laterDate ? 'CHECKIN_PROGRAM_BUTTON' : 'ASSIGN_FORM';
}
