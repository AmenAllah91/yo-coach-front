import { AppLang, intlLocale } from '@shared/i18n/app-lang';
import { PdfDay, PdfExercise } from 'app/components/clients/shared/workout-pdf';
import {
  NutritionTotals, capitalizeFirst, clientVisibleMeals, foodMacros, mealMacros, targetTotals,
} from 'app/components/clients/shared/client-plan-utils';

/**
 * The PDF of a program built in YoCoach (audit PDF/Excel 2026-12-23), the same for the client (his program) and the
 * coach (« Exporter en PDF » in the libraries and on a client's program): a page written here, then printed by the
 * browser (« Imprimer / enregistrer en PDF »). Premium: the coach's brand color and logo (else his name), the client,
 * the coach, the dates; French, English and Arabic (right to left). Plain functions: tested without a browser.
 */

/** The YoCoach blue, when the coach has no brand color (never the old #0c86c8). */
export const YOCOACH_BLUE = '#18ABE9';

export interface PdfBrand {
  /** The coach's brand color (#rrggbb). */
  color: string;
  /** The coach's logo; his name is written instead when there is none. */
  logoUrl?: string | null;
  coachName: string;
}

type Words = Record<string, string>;

const WORDS: Record<AppLang, Words> = {
  fr: {
    workout: 'Programme d’entraînement', nutrition: 'Plan nutrition', client: 'Client', coach: 'Coach',
    start: 'Début', end: 'Fin', day: 'Jour {n}', rest: 'Jour de repos', empty: 'Séance à venir', warmup: 'Échauffement',
    set: 'Série', reps: 'Répétitions', duration: 'Durée', restCol: 'Repos', food: 'Aliment', quantity: 'Quantité',
    p: 'P', c: 'G', f: 'L', noMeal: 'Aucun repas prévu ce jour-là', average: 'Moyenne par jour', days: '{n} jours',
    oneDay: '1 jour', footer: 'Préparé par {coach}', page: 'Page',
  },
  en: {
    workout: 'Training program', nutrition: 'Nutrition plan', client: 'Client', coach: 'Coach',
    start: 'Start', end: 'End', day: 'Day {n}', rest: 'Rest day', empty: 'Workout to come', warmup: 'Warm-up',
    set: 'Set', reps: 'Reps', duration: 'Duration', restCol: 'Rest', food: 'Food', quantity: 'Quantity',
    p: 'P', c: 'C', f: 'F', noMeal: 'No meal planned this day', average: 'Daily average', days: '{n} days',
    oneDay: '1 day', footer: 'Prepared by {coach}', page: 'Page',
  },
  ar: {
    workout: 'برنامج تدريبي', nutrition: 'برنامج غذائي', client: 'العميل', coach: 'المدرب',
    start: 'البداية', end: 'النهاية', day: 'اليوم {n}', rest: 'يوم راحة', empty: 'حصة قادمة', warmup: 'إحماء',
    set: 'المجموعة', reps: 'التكرارات', duration: 'المدة', restCol: 'الراحة', food: 'الطعام', quantity: 'الكمية',
    p: 'بروتين', c: 'كربوهيدرات', f: 'دهون', noMeal: 'لا توجد وجبة مخططة لهذا اليوم', average: 'المعدل اليومي',
    days: '{n} أيام', oneDay: 'يوم واحد', footer: 'أعدّه {coach}', page: 'صفحة',
  },
};

export function pdfWord(lang: AppLang, key: string, values: Record<string, string | number> = {}): string {
  const text = (WORDS[lang] || WORDS.fr)[key] ?? WORDS.en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** A #rrggbb color the PDF can use: the coach's, else the YoCoach blue (also for the old default #0c86c8). */
export function pdfBrandColor(value: unknown): string {
  const text = String(value ?? '').trim();
  let hex = /^#?([0-9a-f]{6})$/i.exec(text)?.[1];
  const short = /^#?([0-9a-f]{3})$/i.exec(text)?.[1];
  if (!hex && short) hex = short.split('').map(c => c + c).join('');
  if (!hex || hex.toLowerCase() === '0c86c8') return YOCOACH_BLUE;
  return `#${hex.toUpperCase()}`;
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(pdfBrandColor(hex).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** The color mixed with white (`amount` 0-1 of white): the light tints of the page. */
export function tint(hex: string, amount: number): string {
  const mix = rgb(hex).map(c => Math.round(c + (255 - c) * amount));
  return `#${mix.map(c => c.toString(16).padStart(2, '0')).join('')}`;
}

/** White or dark text on the brand color, whichever reads best. */
export function textOn(hex: string): string {
  const [r, g, b] = rgb(hex).map(c => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.45 ? '#0F1B2D' : '#FFFFFF';
}

/** A darker brand color for text on white (titles, labels), still readable when the brand color is very light. */
export function inkOf(hex: string): string {
  if (textOn(hex) === '#FFFFFF') return pdfBrandColor(hex);
  const mix = rgb(hex).map(c => Math.round(c * 0.55));
  return `#${mix.map(c => c.toString(16).padStart(2, '0')).join('')}`;
}

export function pdfLongDate(date: Date | null | undefined, lang: AppLang): string {
  if (!date) return '—';
  return new Intl.DateTimeFormat(intlLocale(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

function shortDate(date: Date | null | undefined, lang: AppLang): string {
  if (!date) return '—';
  return new Intl.DateTimeFormat(intlLocale(lang), { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

function dayTitle(date: Date | null, dayNumber: number, lang: AppLang): string {
  const label = date ? pdfLongDate(date, lang) : pdfWord(lang, 'day', { n: dayNumber });
  return capitalizeFirst(label);
}

function numberText(value: number, lang: AppLang): string {
  return new Intl.NumberFormat(intlLocale(lang)).format(Math.round(value));
}

/** The page: A4, the brand color on the titles, right to left in Arabic, the color kept when printed. */
export function pdfDocumentHtml(title: string, lang: AppLang, color: string, body: string): string {
  const brand = pdfBrandColor(color);
  const on = textOn(brand);
  const ink = inkOf(brand);
  const soft = tint(brand, 0.9);
  const line = tint(brand, 0.78);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const style = `
  @page{size:A4;margin:12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
  body{margin:0;color:#0f1b2d;font-family:-apple-system,"Segoe UI",Roboto,Arial,"Noto Sans Arabic",Tahoma,sans-serif;font-size:11px;line-height:1.45;background:#fff}
  .pp{max-width:780px;margin:0 auto;padding:8px}
  .pp-band{height:6px;border-radius:999px;background:${brand}}
  .pp-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:18px 0 8px}
  .pp-logo{max-height:56px;max-width:180px;object-fit:contain}
  .pp-coachmark{font-size:16px;font-weight:800;color:${ink};letter-spacing:.2px}
  .pp-kind{padding:5px 12px;border-radius:999px;background:${soft};color:${ink};font-size:10px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase}
  h1{margin:14px 0 6px;font-size:28px;line-height:1.2;color:#0f1b2d}
  .pp-intro{margin:0 0 6px;color:#546175;font-size:12px;white-space:pre-line}
  .pp-meta{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:16px 0 6px}
  .pp-meta div{padding:10px 12px;border:1px solid ${line};border-radius:10px;background:${soft}}
  .pp-meta small{display:block;color:#5b6678;font-size:9px;font-weight:700;letter-spacing:.6px;text-transform:uppercase}
  .pp-meta strong{display:block;margin-top:4px;font-size:12px}
  .pp-summary{margin:10px 0 0;padding:12px 14px;border-radius:12px;background:${brand};color:${on};font-size:12px;font-weight:600}
  .pp-summary b{font-size:16px;margin-inline-end:4px}
  .pp-day{margin-top:14px;border:1px solid #e5e9f0;border-radius:12px;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
  .pp-day h2{margin:0;padding:10px 14px;background:${brand};color:${on};font-size:12.5px;font-weight:700}
  .pp-day.is-rest h2{background:${soft};color:${ink}}
  .pp-rest{margin:0;padding:14px;text-align:center;color:#7d889b;font-size:11px;font-style:italic}
  .pp-note{margin:0;padding:10px 14px 0;color:#546175;font-size:10.5px;white-space:pre-line}
  .pp-totals{padding:9px 14px;font-size:11px;color:#3b4658;background:${soft};border-bottom:1px solid ${line}}
  .pp-block{padding-bottom:6px}
  .pp-block--group{margin:8px 10px;border-inline-start:3px solid ${brand};border-radius:6px;background:${soft}}
  .pp-block--warmup{margin:8px 10px;border-inline-start:3px solid #d97706;border-radius:6px;background:#fffbeb}
  .pp-block__title{margin:0;padding:8px 12px 0;color:${ink};font-size:9.5px;font-weight:800;letter-spacing:1px;text-transform:uppercase}
  .pp-block--warmup .pp-block__title{color:#b45309}
  .pp-ex{padding:9px 14px 0;font-size:11.5px;font-weight:700}
  .pp-ex b{display:inline-block;min-width:22px;margin-inline-end:7px;padding:1px 6px;border-radius:5px;background:${brand};color:${on};font-size:9.5px;text-align:center}
  .pp-ex-note{margin:2px 14px 0;color:#546175;font-size:10px;font-style:italic}
  .pp-meal{padding:10px 14px 2px;font-size:12px;font-weight:700}
  .pp-meal span{color:#5b6678;font-weight:600}
  table{width:100%;border-collapse:collapse;font-size:10px}
  th,td{padding:6px 14px;border-top:1px solid #eef1f4;text-align:start}
  th{color:#5b6678;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.4px}
  tr.is-warm td{color:#b45309}
  .pp-foot{margin-top:22px;padding-top:10px;border-top:1px solid #e5e9f0;color:#7d889b;font-size:9.5px;text-align:center}
  @media print{.pp{padding:0}}`;
  return `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>`
    + `<style>${style}</style></head><body><main class="pp">${body}</main></body></html>`;
}

interface CoverInput {
  lang: AppLang;
  brand: PdfBrand;
  kind: 'workout' | 'nutrition';
  name: string;
  description?: string | null;
  clientName?: string | null;
  start?: Date | null;
  end?: Date | null;
  /** Shown when the program has no dates (a library program): « 28 jours ». */
  dayCount?: number;
}

function coverHtml(input: CoverInput): string {
  const { lang, brand } = input;
  const mark = brand.logoUrl
    ? `<img class="pp-logo" src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.coachName)}">`
    : `<span class="pp-coachmark">${escapeHtml(brand.coachName)}</span>`;
  const meta: string[] = [];
  if (input.clientName) meta.push(`<div><small>${pdfWord(lang, 'client')}</small><strong>${escapeHtml(input.clientName)}</strong></div>`);
  if (brand.coachName) meta.push(`<div><small>${pdfWord(lang, 'coach')}</small><strong>${escapeHtml(brand.coachName)}</strong></div>`);
  if (input.start || input.end) {
    meta.push(`<div><small>${pdfWord(lang, 'start')}</small><strong>${escapeHtml(shortDate(input.start, lang))}</strong></div>`);
    meta.push(`<div><small>${pdfWord(lang, 'end')}</small><strong>${escapeHtml(shortDate(input.end, lang))}</strong></div>`);
  } else if (input.dayCount) {
    const days = input.dayCount === 1 ? pdfWord(lang, 'oneDay') : pdfWord(lang, 'days', { n: input.dayCount });
    meta.push(`<div><small>${pdfWord(lang, 'duration')}</small><strong>${escapeHtml(days)}</strong></div>`);
  }
  return `<div class="pp-band"></div><header class="pp-head">${mark}<span class="pp-kind">${pdfWord(lang, input.kind)}</span></header>`
    + `<h1>${escapeHtml(capitalizeFirst(input.name))}</h1>`
    + (input.description ? `<p class="pp-intro">${escapeHtml(input.description)}</p>` : '')
    + (meta.length ? `<section class="pp-meta">${meta.join('')}</section>` : '');
}

function footHtml(lang: AppLang, brand: PdfBrand): string {
  return brand.coachName ? `<footer class="pp-foot">${escapeHtml(pdfWord(lang, 'footer', { coach: brand.coachName }))}</footer>` : '';
}

export interface WorkoutPdfInput {
  lang: AppLang;
  brand: PdfBrand;
  name: string;
  description?: string | null;
  clientName?: string | null;
  start?: Date | null;
  end?: Date | null;
  days: PdfDay[];
  /** The weight column (the coach's « show the weight » setting) and its unit (kg / lbs). */
  showWeight: boolean;
  weightUnit: string;
}

function exerciseHtml(exercise: PdfExercise, input: WorkoutPdfInput): string {
  const { lang } = input;
  const weight = input.showWeight && exercise.measure === 'REPS';
  const head = `<div class="pp-ex">${exercise.label ? `<b>${escapeHtml(exercise.label)}</b>` : ''}${escapeHtml(capitalizeFirst(exercise.name))}</div>`
    + (exercise.note ? `<p class="pp-ex-note">${escapeHtml(exercise.note)}</p>` : '');
  if (!exercise.rows.length) return head;
  const th = `<tr><th>${pdfWord(lang, 'set')}</th><th>${pdfWord(lang, exercise.measure === 'REPS' ? 'reps' : 'duration')}</th>`
    + (weight ? `<th>${escapeHtml(input.weightUnit)}</th>` : '') + `<th>${pdfWord(lang, 'restCol')}</th></tr>`;
  const rows = exercise.rows.map(row => `<tr${row.warmup ? ' class="is-warm"' : ''}><td>${escapeHtml(row.label)}</td><td>${escapeHtml(row.value)}</td>`
    + (weight ? `<td>${escapeHtml(row.weight || '—')}</td>` : '') + `<td>${escapeHtml(row.rest || '—')}</td></tr>`).join('');
  return `${head}<table><thead>${th}</thead><tbody>${rows}</tbody></table>`;
}

/** The whole page of a workout program. */
export function workoutPdfHtml(input: WorkoutPdfInput): string {
  const { lang } = input;
  const days = input.days.map(day => {
    const title = dayTitle(day.date, day.dayNumber, lang) + (day.title ? ` · ${capitalizeFirst(day.title)}` : '');
    let body = day.note ? `<p class="pp-note">${escapeHtml(day.note)}</p>` : '';
    if (day.state === 'REST') body += `<p class="pp-rest">${pdfWord(lang, 'rest')}</p>`;
    if (day.state === 'EMPTY') body += `<p class="pp-rest">${pdfWord(lang, 'empty')}</p>`;
    if (day.warmup.length) {
      body += `<div class="pp-block pp-block--warmup"><p class="pp-block__title">${pdfWord(lang, 'warmup')}</p>`
        + day.warmup.map(exercise => exerciseHtml(exercise, input)).join('') + '</div>';
    }
    body += day.blocks.map(block => `<div class="pp-block${block.kind !== 'SINGLE' ? ' pp-block--group' : ''}">`
      + (block.title ? `<p class="pp-block__title">${escapeHtml(block.title)}</p>` : '')
      + block.exercises.map(exercise => exerciseHtml(exercise, input)).join('') + '</div>').join('');
    return `<section class="pp-day${day.state !== 'WORKOUT' ? ' is-rest' : ''}"><h2>${escapeHtml(title)}</h2>${body}</section>`;
  }).join('');
  const cover = coverHtml({
    lang, brand: input.brand, kind: 'workout', name: input.name, description: input.description,
    clientName: input.clientName, start: input.start, end: input.end, dayCount: input.days.length,
  });
  return pdfDocumentHtml(input.name, lang, input.brand.color, cover + days + footHtml(lang, input.brand));
}

/* ------------------------------------------------------------------ nutrition */

export interface PdfFood { name: string; quantity: string; calories: number; protein: number; carbs: number; fat: number; }
export interface PdfMeal { name: string; time: string; calories: number; foods: PdfFood[]; }
export interface PdfNutritionDay { date: Date | null; dayNumber: number; name: string; target: NutritionTotals; meals: PdfMeal[]; }

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** The days of a nutrition plan, in order, with their target and the meals the client sees. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function nutritionPdfDays(plan: any, dateOf: (day: any) => Date | null): PdfNutritionDay[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (plan?.mealDays || []).map((day: any, index: number) => ({
    date: dateOf(day),
    dayNumber: Number(day?.dayNumber) > 0 ? Number(day.dayNumber) : index + 1,
    name: String(day?.name || '').trim(),
    target: targetTotals(day),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    meals: clientVisibleMeals(day).map((meal: any) => ({
      name: String(meal?.name || '').trim(),
      time: /^(\d{1,2}):(\d{2})/.exec(String(meal?.mealTime || '').trim())?.[0] || '',
      calories: mealMacros(meal).calories,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      foods: (meal?.foods || []).map((food: any) => {
        const m = foodMacros(food);
        const quantity = Number(food?.quantity);
        const unit = String(food?.unit || food?.foodRef?.servingDescription || food?.foodRef?.unit || 'g');
        return {
          name: String(food?.name || food?.foodRef?.name || '').trim(),
          quantity: `${Number.isFinite(quantity) ? round1(quantity) : String(food?.quantity ?? '')} ${unit}`.trim(),
          calories: Math.round(m.calories), protein: round1(m.protein), carbs: round1(m.carbs), fat: round1(m.fat),
        };
      }),
    })),
  })).sort((a: PdfNutritionDay, b: PdfNutritionDay) =>
    (a.date && b.date ? a.date.getTime() - b.date.getTime() : 0) || a.dayNumber - b.dayNumber);
}

/** P / G / L per day, on average over the days that have something planned (rounded). */
export function nutritionPdfAverage(days: PdfNutritionDay[]): NutritionTotals | null {
  const planned = days.filter(day => day.target.calories > 0);
  if (!planned.length) return null;
  const sum = planned.reduce((total, day) => ({
    calories: total.calories + day.target.calories, protein: total.protein + day.target.protein,
    carbs: total.carbs + day.target.carbs, fat: total.fat + day.target.fat,
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  const n = planned.length;
  return {
    calories: Math.round(sum.calories / n), protein: Math.round(sum.protein / n),
    carbs: Math.round(sum.carbs / n), fat: Math.round(sum.fat / n),
  };
}

/** « 2 150 kcal · P 150 g · G 200 g · L 70 g » (P/C/F in English, words in Arabic). */
export function macrosLine(totals: NutritionTotals, lang: AppLang): string {
  return `${numberText(totals.calories, lang)} kcal · ${pdfWord(lang, 'p')} ${Math.round(totals.protein)} g · `
    + `${pdfWord(lang, 'c')} ${Math.round(totals.carbs)} g · ${pdfWord(lang, 'f')} ${Math.round(totals.fat)} g`;
}

export interface NutritionPdfInput {
  lang: AppLang;
  brand: PdfBrand;
  name: string;
  description?: string | null;
  clientName?: string | null;
  start?: Date | null;
  end?: Date | null;
  days: PdfNutritionDay[];
}

/** The whole page of a nutrition plan: the cover with the daily average, then one block per day. */
export function nutritionPdfHtml(input: NutritionPdfInput): string {
  const { lang } = input;
  const average = nutritionPdfAverage(input.days);
  const summary = average
    ? `<p class="pp-summary">${pdfWord(lang, 'average')} · ${escapeHtml(macrosLine(average, lang))}</p>` : '';
  const days = input.days.map(day => {
    const title = dayTitle(day.date, day.dayNumber, lang) + (day.name ? ` · ${capitalizeFirst(day.name)}` : '');
    let body = `<div class="pp-totals">${escapeHtml(macrosLine(day.target, lang))}</div>`;
    if (!day.meals.length) body += `<p class="pp-rest">${pdfWord(lang, 'noMeal')}</p>`;
    body += day.meals.map(meal => {
      const head = `<div class="pp-meal">${escapeHtml(capitalizeFirst(meal.name))}`
        + (meal.time ? ` <span>· ${escapeHtml(meal.time)}</span>` : '')
        + ` <span>— ${numberText(meal.calories, lang)} kcal</span></div>`;
      if (!meal.foods.length) return head;
      const rows = meal.foods.map(food => `<tr><td>${escapeHtml(capitalizeFirst(food.name))}</td><td>${escapeHtml(food.quantity)}</td>`
        + `<td>${food.calories}</td><td>${food.protein}</td><td>${food.carbs}</td><td>${food.fat}</td></tr>`).join('');
      return `${head}<table><thead><tr><th>${pdfWord(lang, 'food')}</th><th>${pdfWord(lang, 'quantity')}</th><th>kcal</th>`
        + `<th>${pdfWord(lang, 'p')}</th><th>${pdfWord(lang, 'c')}</th><th>${pdfWord(lang, 'f')}</th></tr></thead><tbody>${rows}</tbody></table>`;
    }).join('');
    return `<section class="pp-day"><h2>${escapeHtml(title)}</h2>${body}</section>`;
  }).join('');
  const cover = coverHtml({
    lang, brand: input.brand, kind: 'nutrition', name: input.name, description: input.description,
    clientName: input.clientName, start: input.start, end: input.end, dayCount: input.days.length,
  });
  return pdfDocumentHtml(input.name, lang, input.brand.color, cover + summary + days + footHtml(lang, input.brand));
}

/* ------------------------------------------------------------------ printing */

/**
 * Opens the print window at once, on the click itself (a window opened after a request is blocked by the browser).
 * null when the browser blocked it.
 */
export function openPdfWindow(): Window | null {
  const win = window.open('', '_blank', 'width=960,height=800');
  if (win) {
    win.document.write('<!doctype html><title>PDF</title><p style="font-family:Arial,sans-serif;padding:24px;color:#546175">…</p>');
  }
  return win;
}

/** Writes the page into the window, then prints it once drawn (images included: the coach's logo). */
export function printInWindow(win: Window, html: string): void {
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  let printed = false;
  const print = () => {
    if (printed || win.closed) return;
    printed = true;
    win.print();
  };
  win.addEventListener('load', () => setTimeout(print, 80));
  setTimeout(print, 2500);
}

/**
 * The program the « PDF » button of the client's page exports (2026-12-23, a program button, no longer in one
 * workout): the one running on the day picked, else the one running today, else the next, else the last one.
 * Programs without days (files) are left out.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function programForDate(plans: any[], daysKey: 'workoutDays' | 'mealDays', day: Date, today: Date = new Date()): any | null {
  const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const built = (plans || []).filter((plan: any) => (plan?.[daysKey] || []).length);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const covers = (plan: any, iso: string) => {
    const start = String(plan?.startDate || '').slice(0, 10);
    const end = String(plan?.stoppedAt || plan?.endDate || '').slice(0, 10);
    return (!start || start <= iso) && (!end || iso <= end);
  };
  const picked = key(day);
  const now = key(today);
  const byStart = [...built].sort((a, b) => String(a?.startDate || '').localeCompare(String(b?.startDate || '')));
  return built.find(plan => covers(plan, picked))
    ?? built.find(plan => covers(plan, now))
    ?? byStart.find(plan => String(plan?.startDate || '').slice(0, 10) > now)
    ?? byStart[byStart.length - 1]
    ?? null;
}
