import type { NutritionPlan } from 'app/service/nutrition.service';

/** The plans list's last pages, kept for the visit (filter, mine/all, search): shown at once, then read again. */
export const nutritionPlansCache = new Map<string, NutritionPlan[]>();

/** The same lists kept in this tab's session storage, under this prefix. */
export const NUTRITION_PLANS_SESSION_PREFIX = 'yo-coach:nutrition-plans:';

/**
 * A deleted plan leaves the kept lists (the list, or the plan's editor since 2026-12-30): coming back to the list never
 * shows it again for a moment.
 */
export function forgetCachedNutritionPlan(planId: string): void {
  nutritionPlansCache.forEach((plans, key) => {
    nutritionPlansCache.set(key, plans.filter((item) => item.id !== planId));
  });
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (!key?.startsWith(NUTRITION_PLANS_SESSION_PREFIX)) continue;
      const plans = JSON.parse(sessionStorage.getItem(key) || '[]') as NutritionPlan[];
      sessionStorage.setItem(key, JSON.stringify(plans.filter((item) => item.id !== planId)));
    }
  } catch {
    // The memory cache is already up to date.
  }
}
