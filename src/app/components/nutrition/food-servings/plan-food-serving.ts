import { Observable } from 'rxjs';
import { Food, FoodServing } from '@shared/models/MealPlan';
import { defaultServingOf, lineRatio, lineServing, Macros, servingMacros, servingsOf, zeroMacros } from '@shared/models/nutrition-math';
import { amountOf, editableUnit, portionsOf, servingKey } from './food-serving-rules';
import { servingLike } from './food-swap';

export const NEW_SERVING_OPTION = '__new_serving__';

export class PlanFoodServing {
  food: any = null;
  servingId: string | null = null;
  portions = 1;
  formOpen = false;
  saving = false;
  error = '';
  private canEditCatalog = false;

  constructor(
    private readonly isAdmin: () => boolean,
    /** A food of the team this assistant may not change (2026-12-24): no new unit on it. */
    private readonly isLocked: (food: any) => boolean = () => false,
  ) {}

  get options(): FoodServing[] {
    return this.food ? servingsOf(this.food) : [];
  }

  get serving(): FoodServing | null {
    return this.options.find((serving) => serving.id === this.servingId) ?? this.options[0] ?? null;
  }

  get canAdd(): boolean {
    return !!this.food?.id && (this.canEditCatalog || (!(this.food.general ?? this.food.isGeneral) && !this.isLocked(this.food)));
  }

  get quantity(): number {
    const serving = this.serving;
    return serving ? amountOf(this.portions, serving.size) : 0;
  }

  /** 2026-12-23: a gram / ml unit is typed in grams (150), a piece / cup unit in a count (2). */
  get byAmount(): boolean {
    return isMeasureUnit(this.serving?.unit);
  }

  get entry(): number | null {
    if (this.portions === null || this.portions === undefined) return null;
    return this.byAmount ? Math.round(this.quantity * 10) / 10 : this.portions;
  }

  /** An emptied field stays empty (and the line cannot be added), as before. */
  set entry(value: unknown) {
    const serving = this.serving;
    const number = Number(value);
    if (value === null || value === undefined || value === '' || !Number.isFinite(number)) {
      this.portions = null as unknown as number;
      return;
    }
    this.portions = this.byAmount && serving ? number / (Number(serving.size) > 0 ? Number(serving.size) : 100) : number;
  }

  get step(): number {
    return entryStep(this.serving?.unit);
  }

  get macros(): Macros {
    const serving = this.serving;
    return serving ? servingMacros(serving, lineRatio(this.quantity, serving.size)) : zeroMacros();
  }

  start(food: any): void {
    this.food = food;
    this.formOpen = false;
    this.saving = false;
    this.error = '';
    this.canEditCatalog = this.isAdmin();
    this.select(defaultServingOf(food));
  }

  /** « Remplacer »: the new food starts in the replaced line's unit and amount when it has that unit. */
  startLike(food: any, old: any): void {
    this.start(food);
    const like = servingLike(food, old);
    if (!like.kept) return;
    this.servingId = like.serving.id ?? null;
    this.portions = Math.round(like.portions * 100) / 100;
  }

  select(serving: FoodServing): void {
    this.servingId = serving.id ?? null;
    this.portions = 1;
  }

  choose(select: HTMLSelectElement): void {
    if (select.value === NEW_SERVING_OPTION) {
      select.value = this.servingId ?? '';
      if (this.canAdd) {
        this.formOpen = true;
        this.error = '';
      }
      return;
    }
    const serving = this.options.find((option) => option.id === select.value);
    if (serving) this.select(serving);
  }

  create(serving: FoodServing, save: (foodId: string, serving: FoodServing) => Observable<any>, updated: (food: any) => void): void {
    const food = this.food;
    if (!food?.id || this.saving) return;
    this.saving = true;
    this.error = '';
    save(food.id, serving).subscribe({
      next: (result) => {
        this.saving = false;
        if (this.food !== food) return;
        this.food = { ...food, servings: result?.servings, defaultServingId: result?.defaultServingId };
        updated(this.food);
        const key = servingKey(serving.size, serving.unit);
        const created = servingsOf(this.food).find((option) => servingKey(option.size, option.unit) === key);
        if (created) this.select(created);
        this.formOpen = false;
      },
      error: (error) => {
        this.saving = false;
        this.error = error?.status === 403 ? 'MEAL_SERVING_NOT_OWNED' : 'MEAL_SERVING_SAVE_FAILED';
      },
    });
  }

  line(pieceLabel: string): Pick<Food, 'quantity' | 'unit' | 'servingId' | 'serving'> {
    const serving = this.serving;
    return {
      quantity: this.quantity,
      unit: serving ? editableUnit(serving.unit, pieceLabel) : 'g',
      servingId: serving?.id ?? null,
      serving,
    };
  }
}

/*
 * A food already in a meal keeps the same principle as the Add Food modal: a number of servings of one of the food's
 * units (100 g, 1 egg, 4 eggs...). quantity = servings x serving size, the macros follow.
 */

/** Units the line can switch to: the food's servings, plus the line's own one if the catalog no longer has it. */
export function lineServingOptions(food: any): FoodServing[] {
  const current = lineServing(food);
  if (!current) return [];
  const options = food.foodRef ? servingsOf(food.foodRef) : [];
  const same = (option: FoodServing) =>
    (!!option.id && option.id === current.id) || servingKey(option.size, option.unit) === servingKey(current.size, current.unit);
  return options.some(same) ? options : [current, ...options];
}

/** Position of the line's unit in lineServingOptions. */
export function lineServingIndex(food: any): number {
  const current = lineServing(food);
  if (!current) return -1;
  const options = lineServingOptions(food);
  const index = options.findIndex((option) => !!option.id && option.id === current.id);
  return index >= 0 ? index : Math.max(0, options.findIndex((option) => servingKey(option.size, option.unit) === servingKey(current.size, current.unit)));
}

/** 2026-12-23: grams and millilitres are typed as they are (150 g), other units as a count of servings. */
const MEASURE_UNITS: Record<string, 'g' | 'ml'> = {
  g: 'g', gr: 'g', gram: 'g', grams: 'g', gramme: 'g', grammes: 'g',
  ml: 'ml', millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
};

export function measureUnitOf(unit: unknown): 'g' | 'ml' | null {
  return MEASURE_UNITS[String(unit ?? '').trim().toLowerCase()] ?? null;
}

export function isMeasureUnit(unit: unknown): boolean {
  return measureUnitOf(unit) !== null;
}

/** +/- of the line: 10 g / 10 ml, half a piece otherwise. */
export function entryStep(unit: unknown): number {
  return isMeasureUnit(unit) ? 10 : 0.5;
}

/** The line is typed in grams / ml. */
export function lineByAmount(food: any): boolean {
  return isMeasureUnit(lineServing(food)?.unit);
}

/** What the coach types on the line: the grams (150) for a g / ml unit, the number of servings (2) otherwise. */
export function lineEntry(food: any): number {
  if (!lineByAmount(food)) return linePortions(food);
  const amount = Number(food.quantity);
  return Number.isFinite(amount) ? Math.round(amount * 10) / 10 : Number(lineServing(food)?.size) || 100;
}

export function setLineEntry(food: any, value: unknown): boolean {
  const current = lineServing(food);
  const number = Number(value);
  if (!current || value === null || value === '' || !Number.isFinite(number) || number < 0) return false;
  if (!lineByAmount(food)) return setLinePortions(food, value);
  food.quantity = Math.round(number * 1000) / 1000;
  return true;
}

export function lineStep(food: any): number {
  return entryStep(lineServing(food)?.unit);
}

/**
 * Label of a unit in the line's list: a g / ml unit typed in grams shows « g » alone (« 100 g » would read as a
 * multiplier); two g units of the same food keep their size to tell them apart.
 */
export function servingOptionLabel(option: FoodServing, options: FoodServing[], unitLabel: (unit: unknown) => string): string {
  const measure = measureUnitOf(option.unit);
  const size = Math.round(Number(option.size) * 100) / 100;
  if (!measure) return `${size} ${unitLabel(option.unit)}`;
  const same = options.filter((other) => measureUnitOf(other.unit) === measure).length;
  return same > 1 ? `${measure} (${size} ${measure})` : measure;
}

/** Number of servings of the line's unit. */
export function linePortions(food: any): number {
  const current = lineServing(food);
  const portions = current ? portionsOf(food.quantity, current.size) : null;
  return portions === null ? 1 : Math.round(portions * 100) / 100;
}

export function setLinePortions(food: any, portions: unknown): boolean {
  const current = lineServing(food);
  const value = Number(portions);
  if (!current || portions === null || portions === '' || !Number.isFinite(value) || value < 0) return false;
  food.quantity = amountOf(value, current.size);
  return true;
}

/** Another unit: one serving of it, like when a unit is picked in the Add Food modal. */
export function setLineServing(food: any, serving: FoodServing | undefined, pieceLabel: string): boolean {
  if (!serving) return false;
  food.serving = serving;
  food.servingId = serving.id ?? null;
  food.unit = editableUnit(serving.unit, pieceLabel);
  food.quantity = amountOf(1, serving.size);
  return true;
}
