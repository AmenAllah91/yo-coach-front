import {
  YOCOACH_BLUE, escapeHtml, macrosLine, nutritionPdfAverage, nutritionPdfDays, nutritionPdfHtml, pdfBrandColor,
  programForDate, textOn, workoutPdfHtml,
} from './program-pdf';
import { workoutPdfDays } from 'app/components/clients/shared/workout-pdf';

/** Audit PDF/Excel 2026-12-23: the program PDF, premium, in the coach's colors, in 3 languages. */
describe('program-pdf', () => {
  it('uses the coach brand color, else the new YoCoach blue (never the old #0c86c8)', () => {
    expect(pdfBrandColor('#ff6600')).toBe('#FF6600');
    expect(pdfBrandColor('f60')).toBe('#FF6600');
    expect(pdfBrandColor('')).toBe(YOCOACH_BLUE);
    expect(pdfBrandColor('#0c86c8')).toBe(YOCOACH_BLUE);
    expect(pdfBrandColor('red')).toBe(YOCOACH_BLUE);
    expect(textOn('#111111')).toBe('#FFFFFF');
    expect(textOn('#FFEE88')).toBe('#0F1B2D');
  });

  it('escapes what the coach typed', () => {
    expect(escapeHtml('<b>"Squat" & co</b>')).toBe('&lt;b&gt;&quot;Squat&quot; &amp; co&lt;/b&gt;');
  });

  const plan = { name: 'Force <4 semaines>', workoutDays: [{ dayNumber: 1, workoutSessions: [{ name: 'Jambes', exercises: [
    { name: 'squat', sets: [{ reps: 8, weight: 80, restSec: 90 }] },
  ] }] }] };

  it('prints the logo, the client, the coach and the brand color', () => {
    const days = workoutPdfDays(plan, { fr: true, lang: 'fr', dateOf: () => new Date(2026, 11, 7), weight: kg => `${kg}`, showWeight: true });
    const html = workoutPdfHtml({
      lang: 'fr', brand: { color: '#FF6600', logoUrl: 'https://cdn.test/logo.png', coachName: 'Karim B.' }, name: plan.name,
      clientName: 'Julie', start: new Date(2026, 11, 7), end: new Date(2026, 11, 13), days, showWeight: true, weightUnit: 'kg',
    });
    expect(html).toContain('dir="ltr"');
    expect(html).toContain('#FF6600');
    expect(html).not.toContain('#0c86c8');
    expect(html).toContain('src="https://cdn.test/logo.png"');
    expect(html).toContain('Julie');
    expect(html).toContain('Karim B.');
    expect(html).toContain('Force &lt;4 semaines&gt;');
    expect(html).toContain('Squat');
    expect(html).toContain('1 min 30');
  });

  it('writes the coach name without a logo, and Arabic right to left without « Client » / « Coach »', () => {
    const days = workoutPdfDays(plan, { fr: false, lang: 'ar', dateOf: () => null, weight: kg => `${kg}`, showWeight: true });
    const html = workoutPdfHtml({
      lang: 'ar', brand: { color: '', coachName: 'كريم' }, name: 'قوة', clientName: 'جولي', days, showWeight: true, weightUnit: 'kg',
    });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('<span class="pp-coachmark">كريم</span>');
    expect(html).toContain('العميل');
    expect(html).toContain('المدرب');
    expect(html).not.toMatch(/>Client<|>Coach</);
    expect(html).toContain('اليوم 1');
    expect(html).toContain('1 د 30');
  });

  const nutrition = { name: 'Sèche', startDate: '2026-12-07', mealDays: [
    { dayNumber: 1, dayTargets: { calories: 2000, proteinG: 150, carbsG: 200, fatG: 60 }, meals: [
      { name: 'Petit-déjeuner', mealTime: '08:00', foods: [{ name: 'Avoine', quantity: 80, unit: 'g', calories: 300, protein: 10, carbs: 54, fat: 6 }] },
    ] },
    { dayNumber: 2, dayTargets: { calories: 2200, proteinG: 160, carbsG: 220, fatG: 70 }, meals: [] },
  ] };

  it('gives the nutrition PDF its daily P/G/L average', () => {
    const days = nutritionPdfDays(nutrition, () => null);
    expect(nutritionPdfAverage(days)).toEqual({ calories: 2100, protein: 155, carbs: 210, fat: 65 });
    expect(macrosLine({ calories: 2100, protein: 155, carbs: 210, fat: 65 }, 'en')).toBe('2,100 kcal · P 155 g · C 210 g · F 65 g');
    expect(nutritionPdfAverage([])).toBeNull();
  });

  it('prints the client, the coach, the dates and the totals of a nutrition plan', () => {
    const days = nutritionPdfDays(nutrition, (day: any) => new Date(2026, 11, 6 + day.dayNumber));
    const html = nutritionPdfHtml({
      lang: 'fr', brand: { color: '#22AA66', coachName: 'Karim' }, name: nutrition.name, clientName: 'Julie',
      start: new Date(2026, 11, 7), end: new Date(2026, 11, 8), days,
    });
    expect(html).toContain('Julie');
    expect(html).toContain('Karim');
    expect(html).toContain('Moyenne par jour');
    expect(html).toContain('G 210 g');
    expect(html).toContain('L 65 g');
    expect(html).toContain('Avoine');
    expect(html).toContain('Aucun repas prévu ce jour-là');
  });

  it('exports the program of the day picked, else the one running today', () => {
    const a = { id: 'a', startDate: '2026-12-01', endDate: '2026-12-14', workoutDays: [{}] };
    const b = { id: 'b', startDate: '2026-12-15', endDate: '2026-12-28', workoutDays: [{}] };
    const file = { id: 'f', startDate: '2026-12-01', endDate: '2026-12-31', workoutDays: [] };
    const today = new Date(2026, 11, 5);
    expect(programForDate([a, b, file], 'workoutDays', new Date(2026, 11, 20), today)?.id).toBe('b');
    expect(programForDate([a, b, file], 'workoutDays', new Date(2027, 0, 20), today)?.id).toBe('a');
    expect(programForDate([b], 'workoutDays', new Date(2026, 11, 5), today)?.id).toBe('b');
    expect(programForDate([file], 'workoutDays', today, today)).toBeNull();
  });
});
