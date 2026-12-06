import { HistorySet, HistoryWords, historySetText, lastSetsFor, setBeatsLastTime } from './exercise-history';

const words: HistoryWords = { fr: true, weight: kg => `${String(kg).replace('.', ',')} kg` };
const set = (extra: Partial<HistorySet>): HistorySet => ({
  setNumber: 1, status: 'COMPLETED', reps: null, weight: null, duration: null, durationSec: null,
  plannedReps: null, plannedWeight: null, plannedDuration: null, plannedDurationSec: null, ...extra,
});

describe('exercise history: last time', () => {
  it('a warm-up faces nothing, the other sets follow in order', () => {
    const last = { date: '2026-11-10', planId: null, dayId: null, difficulty: null, note: null, value: null,
      sets: [set({ reps: 8 }), set({ reps: 7 })] };
    expect(lastSetsFor(['WARM_UP', 'REGULAR', 'DROP_SET', 'REGULAR'], last).map(item => item?.reps ?? null))
      .toEqual([null, 8, 7, null]);
    expect(lastSetsFor(['REGULAR'], null)).toEqual([null]);
  });

  it('writes one set short, without the weight when the coach hides it', () => {
    expect(historySetText(set({ reps: 8, weight: 62.5 }), 'WEIGHT', words)).toBe('62,5 kg × 8');
    expect(historySetText(set({ reps: 8, weight: 62.5 }), 'WEIGHT', words, false)).toBe('8 rép.');
    expect(historySetText(set({ durationSec: 45, weight: 10 }), 'SEC', words)).toBe('10 kg · 45 s');
    expect(historySetText(set({ duration: 20 }), 'MIN', words)).toBe('20 min');
    expect(historySetText(set({ status: 'MISSED', reps: 8 }), 'REPS', words)).toBeNull();
  });

  it('a set beats last time only without losing anything', () => {
    const previous = set({ reps: 8, weight: 60 });
    const beats = (weight: number | null, reps: number | null, done = true) =>
      setBeatsLastTime({ done, weight, reps, duration: null }, previous, 'WEIGHT');
    expect(beats(62.5, 8)).toBeTrue();
    expect(beats(60, 9)).toBeTrue();
    expect(beats(60, 8)).toBeFalse();
    expect(beats(62.5, 6)).toBeFalse();
    expect(beats(57.5, 12)).toBeFalse();
    expect(beats(65, 10, false)).toBeFalse();
  });
});
