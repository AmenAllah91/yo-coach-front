/**
 * « Votre client peut changer cet aliment » (2026-12-09): the ⇄ mark of the plan editor. The same answer as the client
 * app's « Changer » button (CE FoodReplacementGroupServiceImpl.getFoodRefIdsWithReplacementGroups): a food of an active
 * replacement group of the coach, or a plan food with the same name as one of them (an old copy of the same food).
 * Read from the coach's groups, so a plan not saved yet gets the marks too. No imports: tested in Node
 * (tests/client-swap-mark.test.cjs).
 */
export interface SwapGroupLike {
  active?: boolean | null;
  foods?: Array<{ foodRefId?: string | null; name?: string | null } | null> | null;
}

export interface SwappableFoods {
  ids: Set<string>;
  names: Set<string>;
}

export interface PlanFoodLike {
  name?: string | null;
  foodRef?: { id?: string | null } | null;
}

const nameKey = (name: string | null | undefined): string => String(name ?? '').trim().toLowerCase();

/** The foods the client may swap, from the coach's replacement groups (only the active ones count, as on the server). */
export function swappableFoods(groups: SwapGroupLike[] | null | undefined): SwappableFoods {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const group of groups ?? []) {
    if (group?.active !== true) continue;
    for (const item of group.foods ?? []) {
      if (!item?.foodRefId) continue;
      ids.add(item.foodRefId);
      const key = nameKey(item.name);
      if (key) names.add(key);
    }
  }
  return { ids, names };
}

/** A food typed by hand (no catalogue food) is never swapped by the client. */
export function clientCanSwap(food: PlanFoodLike | null | undefined, swappable: SwappableFoods | null | undefined): boolean {
  const id = food?.foodRef?.id;
  if (!id || !swappable) return false;
  if (swappable.ids.has(id)) return true;
  const key = nameKey(food?.name);
  return !!key && swappable.names.has(key);
}

export interface ClientPlanFoodLike {
  manual?: boolean | null;
  foodRefId?: string | null;
  foodRef?: { id?: string | null; _id?: string | null } | string | null;
}

/**
 * The client's « Changer » on the website (2026-12-09, as in the app: nutrition_detail_screen _canSwap): only for a food
 * the server lists as swappable (GET /api/food-replacement-groups/plan/{id}/food-ref-ids, the same-name foods included).
 * Nothing while that list is not known (null), nor for a food typed by hand.
 */
export function clientCanSwapFromIds(food: ClientPlanFoodLike | null | undefined, ids: ReadonlySet<string> | null | undefined): boolean {
  if (!food || food.manual || !ids) return false;
  const ref = food.foodRef;
  const id = String((typeof ref === 'string' ? ref : ref?.id || ref?._id) || food.foodRefId || '').trim();
  return !!id && ids.has(id);
}

/** The answer of the server, cleaned (ids as text, no blanks). */
export function swappableIdsFromServer(ids: unknown): Set<string> {
  const result = new Set<string>();
  if (!Array.isArray(ids)) return result;
  for (const id of ids) {
    const text = String(id ?? '').trim();
    if (text) result.add(text);
  }
  return result;
}
