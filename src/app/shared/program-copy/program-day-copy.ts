/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Copies between the days of a program (« Copier vers… », « Dupliquer la semaine », « Coller sur… »).
 * Only the content moves: each target day keeps its own id, date, number and status (the client follows its days
 * in order, its logs stay on its day).
 */

import { emptyMeal, isDefaultMealName, sameMealName } from './meal-numbering';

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
 * « Copier ce repas vers d'autres jours » (2026-12-09, revu le 2026-12-22) : sur un jour cible, quel repas la copie
 * remplace (-1 : elle est ajoutée à la fin du jour).
 *  - Un repas nommé par le coach (« Déjeuner ») remplace le repas du même nom (majuscules et espaces ignorés), jamais un
 *    repas nommé autrement (« Collation » reste). S'il n'y en a pas, il prend sa place si elle est libre (un repas vide
 *    sans nom, ou pas de repas), sinon il est ajouté à la fin.
 *  - Un repas sans nom (« Repas 2 », « New Meal ») remplace le repas à la même place si celui-ci n'a pas de nom non plus ;
 *    sinon il est ajouté à la fin.
 * Les autres repas du jour ne bougent pas.
 */
export function mealCopyIndex(day: any, meal: any, position: number): number {
  const meals: any[] = day?.meals || [];
  const atPlace = position >= 0 && position < meals.length ? meals[position] : null;
  if (!isDefaultMealName(meal?.name)) {
    const same = meals.findIndex((other) => sameMealName(other?.name, meal?.name));
    if (same >= 0) return same;
    return atPlace && isDefaultMealName(atPlace.name) && emptyMeal(atPlace) ? position : -1;
  }
  return atPlace && isDefaultMealName(atPlace.name) ? position : -1;
}

/**
 * `position` : la place du repas copié sur son jour (0 = « Repas 1 »). Les repas sans nom sont ensuite renumérotés
 * par l'éditeur (renumberDefaultMeals).
 */
export function copyMealToDay(meal: any, target: any, position: number): void {
  const copy = freshMealCopy(clone(meal));
  target.meals = Array.isArray(target.meals) ? target.meals : [];
  const at = mealCopyIndex(target, meal, position);
  if (at >= 0) target.meals[at] = copy;
  else target.meals.push(copy);
}

/**
 * Days of week `sourceWeek` (1-based) onto the same weekday of each target week, for the days that exist.
 * `weekOffset`: the day index where week 1 starts. 0 = the program's own weeks (editor); negative = the calendar's
 * weeks (Monday to Sunday), when the program starts on another day (calendar check 2026-12-25).
 */
export function weekCopies(sourceWeek: number, targetWeeks: number[], dayCount: number, weekOffset = 0): DayCopy[] {
  const copies: DayCopy[] = [];
  const start = weekOffset + (sourceWeek - 1) * DAYS_PER_WEEK;
  targetWeeks.forEach((week) => {
    for (let offset = 0; offset < DAYS_PER_WEEK; offset++) {
      const from = start + offset;
      const to = weekOffset + (week - 1) * DAYS_PER_WEEK + offset;
      if (from >= 0 && to >= 0 && from < dayCount && to < dayCount && from !== to) copies.push({ from, to });
    }
  });
  return copies;
}
