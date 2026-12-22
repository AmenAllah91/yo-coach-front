/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Copies between the days of a program (« Copier vers… », « Dupliquer la semaine », « Coller sur… »).
 * Only the content moves: each target day keeps its own id, date, number and status (the client follows its days
 * in order, its logs stay on its day).
 */

/** One copy: `from` is a day index of the program, null for the day in the clipboard. */
export interface DayCopy {
  from: number | null;
  to: number;
}

export const DAYS_PER_WEEK = 7;

const DEFAULT_DAY_TITLE = /^(day|jour)\s+\d+$/i;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value ?? null));
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** A custom title (« Push », « Jambes ») is content; « Day 3 » is the place of the day and stays on the target. */
function copyTitle(source: any, target: any): void {
  const title = String(source?.title || source?.name || '').trim();
  if (!title || DEFAULT_DAY_TITLE.test(title)) return;
  target.title = source.title;
  target.name = source.name ?? source.title;
}

export function copyWorkoutDayContent(source: any, target: any): void {
  copyTitle(source, target);
  target.description = source?.description ?? '';
  target.isRestDay = !!(source?.isRestDay ?? source?.restDay);
  target.restDay = target.isRestDay;
  target.workoutSessions = clone(source?.workoutSessions || []);
  target.session = target.workoutSessions[0] ?? null;
}

/**
 * A copied meal (already cloned) gets new ids. Its « options de repas » come too, without their ids (the server gives
 * new ones), and without the client's choice of the source day (plannedOption*).
 */
export function freshMealCopy(meal: any): any {
  const copy = { ...meal, id: newId() };
  if (Array.isArray(copy.foods)) copy.foods = copy.foods.map((food: any) => ({ ...food, id: newId() }));
  if (Array.isArray(copy.options)) {
    copy.options = copy.options.map((option: any) => ({
      ...option,
      id: null,
      foods: (option?.foods || []).map((food: any) => ({ ...food, id: newId() })),
    }));
  }
  delete copy.optionId;
  delete copy.plannedOptionId;
  delete copy.plannedOptionName;
  return copy;
}

export function copyMealDayContent(source: any, target: any): void {
  target.description = source?.description ?? '';
  target.cheatMeal = !!source?.cheatMeal;
  target.refeedDay = !!source?.refeedDay;
  target.dayTargets = source?.dayTargets ? clone(source.dayTargets) : source?.dayTargets ?? null;
  // New ids: the same meal must not appear twice in the plan.
  target.meals = clone(source?.meals || []).map((meal: any) => freshMealCopy({ ...meal, foods: meal?.foods || [] }));
}

/**
 * « Copier ce repas vers d'autres jours » (2026-12-09, corrigé le 2026-12-22) : sur le jour cible, le repas à la même
 * place (le « Repas N » que le coach voit) est remplacé ; un jour qui a moins de repas reçoit la copie à la fin.
 * Plus jamais par le nom : les nouveaux repas avaient tous le même (« New Meal ») et la copie tombait sur le premier.
 * Les autres repas du jour ne bougent pas.
 */
export function mealCopyIndex(day: any, position: number): number {
  return position >= 0 && position < (day?.meals?.length ?? 0) ? position : -1;
}

/** `position` : la place du repas copié sur son jour (0 = « Repas 1 »). */
export function copyMealToDay(meal: any, target: any, position: number): void {
  const copy = freshMealCopy(clone(meal));
  target.meals = Array.isArray(target.meals) ? target.meals : [];
  const at = mealCopyIndex(target, position);
  if (at >= 0) target.meals[at] = copy;
  else target.meals.push(copy);
}

/** Days of week `sourceWeek` (1-based) onto the same weekday of each target week, for the days that exist. */
export function weekCopies(sourceWeek: number, targetWeeks: number[], dayCount: number): DayCopy[] {
  const copies: DayCopy[] = [];
  const start = (sourceWeek - 1) * DAYS_PER_WEEK;
  targetWeeks.forEach((week) => {
    for (let offset = 0; offset < DAYS_PER_WEEK; offset++) {
      const from = start + offset;
      const to = (week - 1) * DAYS_PER_WEEK + offset;
      if (from < dayCount && to < dayCount && from !== to) copies.push({ from, to });
    }
  });
  return copies;
}
