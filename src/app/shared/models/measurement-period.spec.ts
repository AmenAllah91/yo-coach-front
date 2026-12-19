import { inMeasurementPeriod, measurementDay, measurementDayKey, signedChange } from './measurement-period';

/** « Du … au … » of the measurement curves (2026-12-19). */
describe('measurement period', () => {
  it('reads the day of every API date shape', () => {
    expect(measurementDayKey('2026-11-26')).toBe('2026-11-26');
    expect(measurementDayKey('2026-11-26T00:00:00Z')).toBe('2026-11-26');
    expect(measurementDayKey({ $date: '2026-11-26T08:00:00Z' })).toBe('2026-11-26');
    expect(measurementDayKey(null)).toBe('');
    expect(measurementDay('2026-11-26')?.getDate()).toBe(26);
  });

  it('keeps both days, an empty side stays open', () => {
    expect(inMeasurementPeriod('2026-09-01', '2026-09-01', '2026-09-30')).toBeTrue();
    expect(inMeasurementPeriod('2026-09-30T00:00:00Z', '2026-09-01', '2026-09-30')).toBeTrue();
    expect(inMeasurementPeriod('2026-10-01', '2026-09-01', '2026-09-30')).toBeFalse();
    expect(inMeasurementPeriod('2026-08-31', '2026-09-01', '2026-09-30')).toBeFalse();
    expect(inMeasurementPeriod('2025-01-01', '', '2026-09-30')).toBeTrue();
    expect(inMeasurementPeriod('2027-01-01', '2026-09-01', '')).toBeTrue();
    expect(inMeasurementPeriod('2020-01-01', '', '')).toBeTrue();
  });

  it('swaps days given the wrong way round', () => {
    expect(inMeasurementPeriod('2026-09-15', '2026-09-30', '2026-09-01')).toBeTrue();
    expect(inMeasurementPeriod('2026-10-15', '2026-09-30', '2026-09-01')).toBeFalse();
  });

  it('writes the change with its sign, 0 without one', () => {
    const format = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    expect(signedChange(-3.24, format)).toBe('−3,2');
    expect(signedChange(1, format)).toBe('+1');
    expect(signedChange(0.02, format)).toBe('0');
  });
});
