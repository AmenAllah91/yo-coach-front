/**
 * Fiche client D1, D3, D4 (2026-12-29): « Faire le point avec Fenko », the curves of the last 8 weeks
 * (GET /api/coach/dashboard/client-trends/{id}) and the client's wins (GET /api/coach/dashboard/client-wins/{id}).
 * Pure functions: the cards only draw what is computed here.
 */

export interface ClientTrendWeek {
  from: string;
  to: string;
  done?: number | null;
  planned?: number | null;
  rate?: number | null;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  loggedDays?: number | null;
  targetCalories?: number | null;
  weightKg?: number | null;
}

export interface ClientTrends {
  clientId: string;
  weeks: ClientTrendWeek[];
  targetWeightKg?: number | null;
  /** What the reader may see (an assistant without the module: false). */
  training: boolean;
  nutrition: boolean;
  tracking: boolean;
}

export interface ClientWinRecord {
  name: string;
  /** WEIGHT (kg), SEC, MIN, REPS. */
  metric: string;
  value: number;
  previous?: number | null;
  date: string;
}

export interface ClientWins {
  streak: number;
  bestStreak: number;
  records: ClientWinRecord[];
  habits: { name: string; days: number }[];
}

/** One bar of a weekly chart: its height (0–100 % of the chart), its text, the week's Monday. */
export interface TrendBar {
  from: string;
  /** null: nothing that week (an empty slot, not a 0). */
  height: number | null;
  value: number | null;
  label: string;
  tone?: 'good' | 'warn' | 'bad';
}

export interface AttendanceTrend {
  bars: TrendBar[];
  /** Done / planned over the 8 weeks; null when nothing was planned. */
  rate: number | null;
  done: number;
  planned: number;
}

export interface EatenTrend {
  bars: TrendBar[];
  /** Height of the dashed line of the average target (0–100), null without target. */
  targetHeight: number | null;
  target: number | null;
  /** The last week with meals reported. */
  last: ClientTrendWeek | null;
}

export interface WeightTrend {
  /** x and y in % of the chart (y from the top); only the weeks with a weigh-in. */
  points: { x: number; y: number; kg: number; from: string }[];
  /** Change from the first to the last weekly average (kg), null with fewer than 2 weeks. */
  change: number | null;
  goalY: number | null;
  min: number;
  max: number;
}

/** Attendance tone, as everywhere: 80 % and more good, 50 % and more to watch, under it low. */
export function rateTone(rate: number | null | undefined): 'good' | 'warn' | 'bad' | undefined {
  if (rate == null) return undefined;
  return rate >= 80 ? 'good' : rate >= 50 ? 'warn' : 'bad';
}

export function attendanceTrend(trends: ClientTrends | null | undefined): AttendanceTrend | null {
  if (!trends?.training || !trends.weeks?.length) return null;
  let done = 0;
  let planned = 0;
  const bars = trends.weeks.map((week) => {
    const p = week.planned ?? 0;
    const d = week.done ?? 0;
    done += d;
    planned += p;
    if (!p) return { from: week.from, height: null, value: null, label: '–' };
    const rate = week.rate ?? Math.round((d * 100) / p);
    return { from: week.from, height: Math.max(4, Math.min(100, rate)), value: rate, label: `${d}/${p}`, tone: rateTone(rate) };
  });
  if (!planned) return { bars, rate: null, done, planned };
  return { bars, rate: Math.round((done * 100) / planned), done, planned };
}

export function eatenTrend(trends: ClientTrends | null | undefined): EatenTrend | null {
  if (!trends?.nutrition || !trends.weeks?.length) return null;
  const withMeals = trends.weeks.filter((week) => (week.loggedDays ?? 0) > 0 && week.calories != null);
  const targets = trends.weeks.map((week) => week.targetCalories ?? 0).filter((value) => value > 0);
  const target = targets.length ? Math.round(targets.reduce((a, b) => a + b, 0) / targets.length) : null;
  const top = Math.max(1, target ?? 0, ...withMeals.map((week) => week.calories ?? 0)) * 1.1;
  const bars = trends.weeks.map((week) => {
    if (!(week.loggedDays ?? 0) || week.calories == null) return { from: week.from, height: null, value: null, label: '–' };
    const kcal = week.calories;
    const ratio = week.targetCalories ? kcal / week.targetCalories : null;
    const tone = ratio == null ? undefined : ratio >= 0.9 && ratio <= 1.1 ? 'good' : ratio >= 0.75 && ratio <= 1.25 ? 'warn' : 'bad';
    return { from: week.from, height: Math.max(4, Math.round((kcal / top) * 100)), value: kcal, label: String(kcal), tone } as TrendBar;
  });
  return {
    bars,
    target,
    targetHeight: target ? Math.round((target / top) * 100) : null,
    last: withMeals.length ? withMeals[withMeals.length - 1] : null,
  };
}

export function weightTrend(trends: ClientTrends | null | undefined): WeightTrend | null {
  if (!trends?.tracking || !trends.weeks?.length) return null;
  const count = trends.weeks.length;
  const weighed = trends.weeks
    .map((week, index) => ({ index, kg: week.weightKg ?? null, from: week.from }))
    .filter((week): week is { index: number; kg: number; from: string } => week.kg != null && week.kg > 0);
  if (!weighed.length) return { points: [], change: null, goalY: null, min: 0, max: 0 };
  const goal = trends.targetWeightKg && trends.targetWeightKg > 0 ? trends.targetWeightKg : null;
  const values = weighed.map((week) => week.kg);
  const near = goal != null && Math.abs(goal - values[values.length - 1]) <= 10 ? [goal] : [];
  let min = Math.min(...values, ...near);
  let max = Math.max(...values, ...near);
  if (max - min < 2) {
    const middle = (max + min) / 2;
    min = middle - 1;
    max = middle + 1;
  }
  const y = (kg: number) => Math.round((8 + ((max - kg) / (max - min)) * 84) * 10) / 10;
  const x = (index: number) => Math.round(((index + 0.5) / count) * 1000) / 10;
  const points = weighed.map((week) => ({ x: x(week.index), y: y(week.kg), kg: week.kg, from: week.from }));
  const change = weighed.length >= 2 ? Math.round((values[values.length - 1] - values[0]) * 10) / 10 : null;
  return { points, change, goalY: near.length ? y(goal as number) : null, min, max };
}

/** The SVG line through the weekly averages (in a 0–100 box). */
export function weightLine(trend: WeightTrend | null | undefined): string {
  return (trend?.points || []).map((point) => `${point.x},${point.y}`).join(' ');
}

/** Nothing at all to draw (a new client): the card shows one short sentence instead of three empty charts. */
export function trendsEmpty(trends: ClientTrends | null | undefined): boolean {
  const attendance = attendanceTrend(trends);
  const eaten = eatenTrend(trends);
  const weight = weightTrend(trends);
  return !(attendance?.planned) && !(eaten?.last) && !(weight?.points.length);
}

/** Nothing won lately: no run, no record, no habit run. */
export function winsEmpty(wins: ClientWins | null | undefined): boolean {
  return !wins || (!(wins.streak >= 2) && !wins.records?.length && !wins.habits?.length);
}

/** Weeks Fenko may look back on for « Faire le point ». */
export const FENKO_REVIEW_WEEKS = [2, 4, 8] as const;

/**
 * The request put in Fenko's box (never sent by itself): the client by name and id (Fenko's tools read by id),
 * the period, a 4-line review and a short message to reread before sending.
 */
export function fenkoReviewRequest(
  lang: 'fr' | 'en' | 'ar' | string,
  client: { id: string; fullName: string; firstName?: string | null },
  weeks: number,
): string {
  const fr = lang === 'fr';
  const ar = lang === 'ar';
  const first = (client.firstName || client.fullName || '').trim() || (fr ? 'ce client' : ar ? 'هذا العميل' : 'this client');
  if (fr) {
    return `Fais le point sur ${client.fullName} (identifiant ${client.id}) sur les ${weeks} dernières semaines : `
      + 'séances, nutrition, poids et questionnaires. En 4 lignes courtes : ce qui va bien, ce qui coince, '
      + `ce qu'il faut surveiller, la suite que tu proposes. Puis prépare un court message pour ${first}, `
      + 'que je relirai avant de l\'envoyer.';
  }
  if (ar) {
    return `راجع وضع ${client.fullName} (المعرّف ${client.id}) خلال آخر ${weeks} أسابيع: الحصص والتغذية والوزن والاستبيانات. `
      + 'في 4 أسطر قصيرة: ما يسير جيداً، ما يتعثّر، ما يجب مراقبته، والخطوة التالية التي تقترحها. '
      + `ثم حضّر رسالة قصيرة إلى ${first} سأراجعها قبل إرسالها.`;
  }
  return `Review ${client.fullName} (id ${client.id}) over the last ${weeks} weeks: workouts, nutrition, weight and `
    + 'check-ins. In 4 short lines: what goes well, what is stuck, what to watch, the next step you suggest. '
    + `Then draft a short message to ${first} that I will reread before sending it.`;
}
