import { Food, FoodServing } from '@shared/models/MealPlan';
import { defaultServingOf, lineServing, servingsOf } from '@shared/models/nutrition-math';
import { editableUnit, normalizeUnit, portionsOf } from './food-serving-rules';

/*
 * « Remplacer » a food of a meal (2026-12-07): the new food takes the old one's place. It keeps the old amount when it
 * has the same unit (150 g of chicken → 150 g of turkey), else one serving of its default unit. The macros follow.
 */

/** A line as the Add Food modal gives it. */
export type SwapLine = Pick<Food, 'name' | 'quantity' | 'unit' | 'servingId' | 'serving'> & { foodRef: any };

export interface ServingLike {
  serving: FoodServing;
  portions: number;
  /** true: same unit as the old line, its amount kept. */
  kept: boolean;
}

/** A unit as two foods compare it: « Grams », « gram » and « g » are one unit. */
function unitName(unit: unknown): string {
  return normalizeUnit(editableUnit(unit, 'qty'));
}

/** The serving of `food` in the old line's unit and the number of them that makes the old amount. */
export function servingLike(food: any, old: any): ServingLike {
  const fallback: ServingLike = { serving: defaultServingOf(food), portions: 1, kept: false };
  const was = lineServing(old);
  const unit = unitName(was?.unit ?? old?.unit);
  const amount = Number(old?.quantity);
  if (!unit || !Number.isFinite(amount) || amount <= 0) return fallback;
  const same = servingsOf(food).filter((serving) => unitName(serving.unit) === unit);
  const serving = same.find((option) => Number(option.size) === Number(was?.size))
    ?? same.find((option) => option === fallback.serving)
    ?? same[0];
  const portions = serving ? portionsOf(amount, serving.size) : null;
  return serving && portions !== null ? { serving, portions, kept: true } : fallback;
}

/** « Partout »: another line of the old food keeps its own amount when the new food has its unit, else takes the chosen line. */
export function swappedLine(old: any, chosen: SwapLine, pieceLabel: string): SwapLine {
  const like = servingLike(chosen.foodRef, old);
  if (!like.kept) return { ...chosen };
  return {
    name: chosen.name,
    quantity: Number(old.quantity),
    unit: editableUnit(like.serving.unit, pieceLabel),
    servingId: like.serving.id ?? null,
    serving: like.serving,
    foodRef: chosen.foodRef,
  };
}

/** Two lines of the same food: the same catalogue food, or the same name for a line without one. */
export function sameFood(a: any, b: any): boolean {
  const left = a?.foodRef?.id;
  const right = b?.foodRef?.id;
  if (left || right) return !!left && String(left) === String(right);
  const name = (food: any) => String(food?.name ?? '').trim().toLowerCase();
  return !!name(a) && name(a) === name(b);
}

/** Same unit and amount as the old line: « Même quantité » can be said. */
export function sameAmount(old: any, line: SwapLine): boolean {
  return unitName(old?.unit) === unitName(line.unit) && Number(old?.quantity) === Number(line.quantity);
}
