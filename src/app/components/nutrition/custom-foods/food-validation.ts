export const foodNumericFields = ['servingSize', 'calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'polyols', 'saturated', 'polyunsaturated', 'monounsaturated', 'salt'] as const;
export type FoodDraft = Record<typeof foodNumericFields[number] | 'foodName' | 'servingDescription', string>;
export function foodNumber(value: string): number | null {
  const text = value.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null;
  const number = Number(text.replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}
/** Highest value the server takes for a food (2026-12-23): 10 000 (kcal or grams), never negative. */
export const FOOD_VALUE_MAX = 10000;
export function foodErrors(draft: FoodDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!draft.foodName.trim()) errors['foodName'] = 'FOOD_VALID_REQUIRED';
  else if (Array.from(draft.foodName.trim()).length > 100) errors['foodName'] = 'FOOD_VALID_NAME_LENGTH';
  if (!draft.servingDescription.trim()) errors['servingDescription'] = 'FOOD_VALID_REQUIRED';
  for (const key of foodNumericFields) {
    const required = ['servingSize', 'calories', 'protein', 'carbs', 'fat'].includes(key);
    if (!draft[key].trim()) { if (required) errors[key] = 'FOOD_VALID_REQUIRED'; continue; }
    const value = foodNumber(draft[key]);
    if (value === null) errors[key] = 'FOOD_VALID_NUMBER';
    else if (key === 'servingSize' ? value <= 0 : value < 0) errors[key] = key === 'servingSize' ? 'FOOD_VALID_POSITIVE' : 'FOOD_VALID_NONNEGATIVE';
    else if (value > FOOD_VALUE_MAX) errors[key] = 'FOOD_VALID_MAX';
  }
  // The server's rule is for 100 g / 100 ml: a value too high once brought to 100 is said on its box too.
  const size = foodNumber(draft.servingSize);
  const byWeight = /^(g|gr|grammes?|grams?|ml|millilitres?|milliliters?)$/i.test(draft.servingDescription.trim());
  if (byWeight && size !== null && size > 0 && size < 100) {
    for (const key of ['calories', 'protein', 'carbs', 'fat'] as const) {
      const value = foodNumber(draft[key]);
      if (!errors[key] && value !== null && value * 100 / size > FOOD_VALUE_MAX) errors[key] = 'FOOD_VALID_MAX_PER_100';
    }
  }
  const fats = ['saturated', 'polyunsaturated', 'monounsaturated'] as const;
  if (!errors['fat'] && fats.every(key => !errors[key])) {
    const total = foodNumber(draft.fat);
    const sum = fats.reduce((value, key) => value + (foodNumber(draft[key]) ?? 0), 0);
    // Allow only floating point rounding at the equality boundary.
    if (total !== null && (!Number.isFinite(sum) || sum - total > Number.EPSILON * Math.max(1, total, sum) * 4)) {
      errors['fat'] = 'FOOD_VALID_FAT_SUM';
      fats.forEach(key => { if (draft[key].trim()) errors[key] = 'FOOD_VALID_FAT_SUM'; });
    }
  }
  return errors;
}
export function foodImageError(file: { name: string; type: string; size: number }): string {
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  if (!['jpg', 'jpeg', 'png', 'webp'].includes(extension) || (file.type && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) return 'FOOD_VALID_IMAGE_TYPE';
  return file.size > 10 * 1024 * 1024 ? 'FOOD_VALID_IMAGE_SIZE' : '';
}

/** A food name compared with another: accents, case and extra spaces ignored (« Riz » = « riz » = « RIZ »). */
export function foodNameKey(name: unknown): string {
  return String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** The server's 409 FOOD_EXISTS (2026-12-23): { id, name, yocoach } of the food of that name, or null. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function foodExistsError(error: any): { id: string; name: string; yocoach: boolean } | null {
  const body = error?.error;
  if (error?.status !== 409 || body?.code !== 'FOOD_EXISTS') return null;
  const params = body?.params || {};
  return { id: String(params.id ?? ''), name: String(params.name ?? ''), yocoach: params.yocoach === true };
}

/** The French text of a value the server refused (400), or '' (never « Bad Request » nor a technical text). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function foodRefusalText(error: any): string {
  if (Number(error?.status) !== 400) return '';
  const body = error?.error;
  for (const text of [body?.message, body?.error]) {
    if (typeof text === 'string' && text.trim() && text.length <= 300 && !/^(bad request)$/i.test(text.trim())) return text.trim();
  }
  return '';
}
