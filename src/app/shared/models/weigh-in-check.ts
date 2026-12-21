import { BodyMeasurement } from 'app/service/body-measurements.service';

const KG_TO_LBS = 2.2046226218;

/** More than this change from the closest weigh-in asks before saving. */
export const UNUSUAL_WEIGH_IN_RATIO = 0.2;

export interface UnusualWeighIn {
  /** Signed, rounded: -76 for a value 76 % under the closest weigh-in. */
  percent: number;
  /** The weigh-in compared with (the closest in date). */
  closest: BodyMeasurement;
}

/** A stored body weight in kg (an older record may say « lb »). */
function storedKg(measurement: BodyMeasurement): number {
  const value = Number(measurement.value);
  const unit = String(measurement.unit || '').toLowerCase();
  return unit === 'lb' || unit === 'lbs' ? value / KG_TO_LBS : value;
}

/** Local midnight of « 2026-11-20 » (or of an ISO date-time): days compare without the time zone. */
function dayTime(value: string | null | undefined): number {
  const [y, m, d] = String(value || '').slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d).getTime() : Number.NaN;
}

/**
 * A new weigh-in far from the closest one in date (2026-11-26, as on the mobile): a typo such as « 20 » for « 120 »
 * drew a cliff in the client's curve. Body weight only, compared in kg (the stored unit). Null: nothing to ask.
 */
export function unusualWeighIn(valueKg: number, date: string, records: BodyMeasurement[]): UnusualWeighIn | null {
  const target = dayTime(date);
  if (!(valueKg > 0) || Number.isNaN(target)) return null;
  let closest: BodyMeasurement | null = null;
  let best = Number.POSITIVE_INFINITY;
  for (const record of records) {
    if (record.measurementType !== 'BODYWEIGHT' || !(storedKg(record) > 0)) continue;
    const time = dayTime(record.date);
    if (Number.isNaN(time)) continue;
    const distance = Math.abs(time - target);
    if (distance < best) {
      best = distance;
      closest = record;
    }
  }
  if (!closest) return null;
  const reference = storedKg(closest);
  const change = (valueKg - reference) / reference;
  if (Math.abs(change) <= UNUSUAL_WEIGH_IN_RATIO) return null;
  return { percent: Math.round(change * 100), closest };
}

/** « −76 » / « +25 » (a real minus sign), for the question. */
export function signedPercent(percent: number): string {
  return `${percent < 0 ? '−' : '+'}${Math.abs(percent)}`;
}

/** « 20 nov. 2026 »: the date of the weigh-in compared with, always with its year (as on the mobile). */
export function weighInDateLabel(measurement: BodyMeasurement, locale: string): string {
  const time = dayTime(measurement.date);
  return Number.isNaN(time) ? '' : new Date(time).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}
