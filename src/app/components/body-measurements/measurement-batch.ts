/**
 * « Saisir plusieurs mesures » (2026-12-09): one window with every measure and one date, instead of one window per
 * measure; and the latest value of each measure in the list. No imports: tested in Node
 * (tests/measurement-batch.test.cjs).
 */
export interface MeasurementLike {
  measurementType: string;
  value: number;
  date: string;
  createdAt?: string;
}

export interface BatchTypeLike {
  key: string;
  min: number;
  max: number;
}

/** What is wrong with a value typed: not a number above 0, or outside what the measure allows. */
export type BatchProblem = 'POSITIVE' | 'RANGE';

/** The latest record of each measure (by its date, then by when it was saved). */
export function latestByType<T extends MeasurementLike>(measurements: T[] | null | undefined): Record<string, T> {
  const latest: Record<string, T> = {};
  for (const item of measurements ?? []) {
    if (!item?.measurementType) continue;
    const known = latest[item.measurementType];
    if (!known || isLater(item, known)) latest[item.measurementType] = item;
  }
  return latest;
}

function isLater(a: MeasurementLike, b: MeasurementLike): boolean {
  const byDate = new Date(a.date).getTime() - new Date(b.date).getTime();
  if (byDate !== 0) return byDate > 0;
  return String(a.createdAt ?? '') > String(b.createdAt ?? '');
}

/** A box left empty is not a measure: only the ones typed count. */
function typed(value: unknown): boolean {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

/** The measures typed, in the order of the window. */
export function filledTypes<T extends BatchTypeLike>(values: Record<string, unknown>, types: T[]): T[] {
  return types.filter((type) => typed(values[type.key]));
}

/**
 * The problem of each measure typed. {@code toStored}: the value in the stored unit (kg, cm), as the coach may type
 * lbs or inches.
 */
export function batchProblems<T extends BatchTypeLike>(
  values: Record<string, unknown>,
  types: T[],
  toStored: (value: number, type: T) => number,
): Record<string, BatchProblem> {
  const problems: Record<string, BatchProblem> = {};
  for (const type of filledTypes(values, types)) {
    const value = Number(values[type.key]);
    if (!Number.isFinite(value) || value <= 0) {
      problems[type.key] = 'POSITIVE';
      continue;
    }
    const stored = toStored(value, type);
    if (stored < type.min || stored > type.max) problems[type.key] = 'RANGE';
  }
  return problems;
}
