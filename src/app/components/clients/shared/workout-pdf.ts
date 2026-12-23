import { allExercises, isRestDay } from './client-plan-utils';
import { AppLang, currentLang, pickText } from '@shared/i18n/app-lang';

/**
 * What the workout program PDF shows (audit PDF/Excel 2026-11-23, lot 4), worked out once, in plain data:
 * - the warm-up in its own block, never numbered with the working sets;
 * - a superset (« 2A, 2B ») and a circuit (« Circuit · 3 tours · 90 s entre les tours ») titled as such;
 * - a timed set in seconds (« 45 s », « 1 min 30 »), never « — »;
 * - a day without exercise that is not a rest day says « À compléter », not « Repos ».
 */
export interface PdfSetRow { label: string; value: string; weight: string; rest: string; warmup: boolean; }
export interface PdfExercise { label: string; name: string; note: string; measure: 'REPS' | 'TIME' | 'CARDIO'; rows: PdfSetRow[]; }
export interface PdfBlock { kind: 'SINGLE' | 'SUPERSET' | 'CIRCUIT'; title: string; exercises: PdfExercise[]; }
export interface PdfDay {
  /** The day's date; null in a library program (no dates yet): « Jour 3 » is shown instead. */
  date: Date | null;
  dayNumber: number;
  title: string;
  state: 'WORKOUT' | 'REST' | 'EMPTY';
  note: string;
  warmup: PdfExercise[];
  blocks: PdfBlock[];
}

export interface WorkoutPdfOptions {
  fr: boolean;
  /** The PDF's language; by default French when `fr`, else the language shown (English or Arabic). */
  lang?: AppLang;
  dateOf: (day: any) => Date | null;
  /** The weight as the client reads it (kg or lbs), '' when none. */
  weight: (kg: number) => string;
  showWeight: boolean;
}

const WARM = new Set(['W', 'WARMUP', 'WARM_UP']);

function isWarmupSet(set: any): boolean {
  return WARM.has(String(set?.type || '').trim().toUpperCase().replace('-', '_'));
}

function int(value: unknown): number | null {
  const n = Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(n) ? null : Math.round(n);
}

/** The PDF's language: `fr` (true: French) or the language itself. */
export function pdfLang(lang: boolean | AppLang | undefined): AppLang {
  if (lang === true) return 'fr';
  if (lang === false || lang === undefined) return currentLang() === 'ar' ? 'ar' : 'en';
  return lang;
}

/** « 45 s », « 1 min », « 1 min 30 »; in Arabic « 45 ث », « 1 د », « 1 د 30 ». */
export function formatSeconds(seconds: number | null, lang: boolean | AppLang): string {
  if (seconds == null || seconds <= 0) return '';
  const ar = pdfLang(lang) === 'ar';
  const sec = ar ? 'ث' : 's';
  const min = ar ? 'د' : 'min';
  if (seconds < 60) return `${seconds} ${sec}`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m} ${min} ${String(s).padStart(2, '0')}` : `${m} ${min}`;
}

/** Minutes of cardio: « 5 min », « 5 د ». */
function formatMinutes(minutes: number, lang: AppLang): string {
  return `${minutes} ${lang === 'ar' ? 'د' : 'min'}`;
}

/** The label of a warm-up set: « É1 » (fr), « W1 » (en), « إ1 » (ar). */
export function warmupSetLabel(n: number, lang: AppLang): string {
  return `${lang === 'fr' ? 'É' : lang === 'ar' ? 'إ' : 'W'}${n}`;
}

function restOf(set: any, lang: AppLang): string {
  const seconds = (int(set?.restMin) || 0) * 60 + (int(set?.restSec) || 0);
  return formatSeconds(seconds, lang);
}

function measureOf(exercise: any): PdfExercise['measure'] {
  if (String(exercise?.measure || '').toUpperCase() === 'TIME') return 'TIME';
  return exercise?.type === 'CARDIO' ? 'CARDIO' : 'REPS';
}

function valueOf(exercise: any, set: any, measure: PdfExercise['measure'], lang: AppLang): string {
  if (measure === 'TIME') return formatSeconds(int(set?.durationSec), lang) || '—';
  if (measure === 'CARDIO') {
    const minutes = int(set?.duration) ?? int(exercise?.duration);
    return minutes != null ? formatMinutes(minutes, lang) : '—';
  }
  const reps = int(set?.reps);
  return reps == null ? '—' : `${reps}`;
}

function groupId(exercise: any): string {
  return String(exercise?.supersetGroupId ?? exercise?.supersetWith ?? '').trim();
}

function pdfExercise(exercise: any, label: string, options: WorkoutPdfOptions, onlyWarmup: boolean): PdfExercise {
  const measure = measureOf(exercise);
  const lang = options.lang ?? pdfLang(options.fr);
  let work = 0;
  let warm = 0;
  const rows: PdfSetRow[] = (exercise?.sets || []).map((set: any) => {
    const warmup = onlyWarmup || isWarmupSet(set);
    const weightKg = Number(set?.weight);
    return {
      label: warmup ? warmupSetLabel(++warm, lang) : `${++work}`,
      value: valueOf(exercise, set, measure, lang),
      weight: options.showWeight && measure === 'REPS' && weightKg > 0 ? options.weight(weightKg) : '',
      rest: restOf(set, lang),
      warmup,
    };
  });
  // The warm-up rows first, then the working sets numbered from 1.
  rows.sort((a, b) => Number(b.warmup) - Number(a.warmup));
  const note = String(exercise?.coachNote || exercise?.notes || exercise?.exerciseRef?.coachNote || '').trim();
  return { label, name: String(exercise?.name || exercise?.exerciseRef?.name || '').trim(), note, measure, rows };
}

export function workoutPdfDays(plan: any, options: WorkoutPdfOptions): PdfDay[] {
  const lang = options.lang ?? pdfLang(options.fr);
  options = { ...options, lang };
  const t = (en: string, fr: string) => pickText(lang, en, fr);
  return (plan?.workoutDays || [])
    .map((day: any) => {
      const exercises = allExercises(day);
      const title = String(
        (day?.workoutSessions || []).map((s: any) => String(s?.name || '').trim()).filter(Boolean).join(' + ')
          || day?.title || day?.name || '',
      ).trim();
      const note = String(day?.description || '').trim();
      const state: PdfDay['state'] = isRestDay(day) ? 'REST' : exercises.length ? 'WORKOUT' : 'EMPTY';
      const warmup: PdfExercise[] = [];
      const blocks: PdfBlock[] = [];
      let number = 0;
      let i = 0;
      while (i < exercises.length) {
        const id = groupId(exercises[i]);
        let j = i + 1;
        if (id) while (j < exercises.length && groupId(exercises[j]) === id) j += 1;
        const members = exercises.slice(i, j);
        i = j;
        // A whole exercise of warm-up sets: the warm-up block.
        if (members.length === 1 && (members[0]?.sets || []).length && (members[0].sets as any[]).every(isWarmupSet)) {
          warmup.push(pdfExercise(members[0], '', options, true));
          continue;
        }
        number += 1;
        const circuit = !!id && String(members[0]?.groupType || '').toUpperCase() === 'CIRCUIT';
        const grouped = circuit || members.length > 1;
        const labels = members.map((_, k) => (grouped ? `${number}${String.fromCharCode(65 + k)}` : `${number}`));
        const list = members.map((exercise, k) => pdfExercise(exercise, labels[k], options, false));
        let title = '';
        if (circuit) {
          const rounds = Math.max(0, ...members.map((m: any) => (m?.sets || []).filter((s: any) => !isWarmupSet(s)).length));
          const between = formatSeconds(int(members[0]?.groupRestSec), lang);
          title = [t('Circuit', 'Circuit'),
            rounds ? t(`${rounds} round${rounds > 1 ? 's' : ''}`, `${rounds} tour${rounds > 1 ? 's' : ''}`) : '',
            between ? t(`${between} between rounds`, `${between} entre les tours`) : ''].filter(Boolean).join(' · ');
        } else if (grouped) {
          title = t('Superset', 'Superset');
        }
        blocks.push({ kind: circuit ? 'CIRCUIT' : grouped ? 'SUPERSET' : 'SINGLE', title, exercises: list });
      }
      const dayNumber = Number(day?.dayNumber) > 0 ? Number(day.dayNumber) : 0;
      return { date: options.dateOf(day), dayNumber, title, state, note, warmup, blocks } as PdfDay;
    })
    .map((day: PdfDay, index: number) => ({ ...day, dayNumber: day.dayNumber || index + 1 }))
    .sort((a: PdfDay, b: PdfDay) => (a.date && b.date ? a.date.getTime() - b.date.getTime() : 0) || a.dayNumber - b.dayNumber);
}
