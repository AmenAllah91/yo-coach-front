import { BodyMeasurement } from 'app/service/body-measurements.service';
import { signedPercent, unusualWeighIn, weighInDateLabel } from './weigh-in-check';

describe('unusualWeighIn', () => {
  const record = (value: number, date: string, measurementType = 'BODYWEIGHT', unit = 'kg'): BodyMeasurement =>
    ({ clientId: 'c1', measurementType, value, unit, date });

  it('compares with the weigh-in closest in date, not the latest', () => {
    const records = [record(84, '2026-11-01'), record(100, '2026-11-25')];
    // 110 next to the 100 kg of the 25th: +10 %, nothing asked; next to the 84 kg of the 1st: +31 %.
    expect(unusualWeighIn(110, '2026-11-24', records)).toBeNull();
    const result = unusualWeighIn(110, '2026-11-02', records)!;
    expect(result.closest.value).toBe(84);
    expect(result.percent).toBe(31);
  });

  it('asks above 20 %, signed', () => {
    const records = [record(84, '2026-11-10')];
    expect(unusualWeighIn(20, '2026-11-20', records)!.percent).toBe(-76);
    expect(unusualWeighIn(105, '2026-11-20', records)!.percent).toBe(25);
    expect(unusualWeighIn(100.8, '2026-11-20', records)).toBeNull(); // exactly +20 %
  });

  it('body weight only, in kg (an older record in lb is converted)', () => {
    expect(unusualWeighIn(20, '2026-11-20', [record(90, '2026-11-10', 'WAIST', 'cm')])).toBeNull();
    expect(unusualWeighIn(80, '2026-11-20', [record(176, '2026-11-10', 'BODYWEIGHT', 'lb')])).toBeNull();
    expect(unusualWeighIn(20, '2026-11-20', [])).toBeNull();
  });

  it('« −76 » with a real minus sign, « +25 »', () => {
    expect(signedPercent(-76)).toBe('−76');
    expect(signedPercent(25)).toBe('+25');
  });

  it('the date of the weigh-in compared with keeps its year', () => {
    expect(weighInDateLabel(record(84, '2026-11-10'), 'fr-FR')).toContain('2026');
  });
});
