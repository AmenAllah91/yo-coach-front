import { WizardAnswers, buildWizardTexts, suggestedOffers } from './website-wizard-texts';
import { wizardLooks } from './website-wizard-looks';
import { contrastRatio, palettesFromColors } from './photo-palette';

/** Website assistant (2026-12-20): ready-made texts and three looks, nothing invented. */
describe('website assistant — texts and looks', () => {
  function answers(over: Partial<WizardAnswers> = {}): WizardAnswers {
    return {
      language: 'fr', fullName: 'Sara Ben Ali', specialty: 'WEIGHT_LOSS', specialtyOther: '', audience: ['WOMEN'],
      location: 'BOTH', city: 'Tunis', tone: 'FRIENDLY', years: '', clients: '',
      offers: [{ title: 'Suivi perte de poids', price: '120 TND / mois', description: '' }, { title: '', price: '', description: '' }],
      instagram: '', facebook: '', tiktok: '', whatsapp: '', ...over,
    };
  }
  const seq = (...values: number[]) => { let i = 0; return () => values[i++ % values.length]; };

  it('writes the texts from the answers, in the first person, without invented figures', () => {
    const t = buildWizardTexts(answers(), seq(0));
    expect(t.title).toBe('Coach perte de poids pour femmes');
    expect(t.bio).toContain('Sara');
    expect(t.bio).toContain('à Tunis et en ligne');
    expect(t.bio).not.toMatch(/\d/);
    expect(t.stats).toEqual([]);
    expect(t.services).toEqual([{ title: 'Suivi perte de poids', price: '120 TND / mois',
      description: 'Programme, repas et questionnaire chaque semaine dans l\'app.' }]);
    expect(t.faq.length).toBe(4);
  });

  it('shows figures only when the coach typed a number', () => {
    const t = buildWizardTexts(answers({ years: '8', clients: '120' }), seq(0));
    expect(t.stats).toEqual([{ value: '8 ans', label: 'd\'expérience' }, { value: '+120', label: 'clients accompagnés' }]);
    expect(t.bio).toContain('depuis 8 ans');
    expect(buildWizardTexts(answers({ years: 'beaucoup', clients: '0' })).stats).toEqual([]);
  });

  it('changes the words from one draw to the other', () => {
    const a = buildWizardTexts(answers(), seq(0));
    const b = buildWizardTexts(answers(), seq(0.99));
    expect(a.slogan).not.toBe(b.slogan);
    expect(a.bio).not.toBe(b.bio);
  });

  it('has every text in every language and job, within the limits', () => {
    for (const language of ['fr', 'en', 'ar'] as const) {
      for (const specialty of ['WEIGHT_LOSS', 'MUSCLE', 'FITNESS', 'SPORT', 'NUTRITION', 'YOGA_PILATES', 'OTHER'] as const) {
        for (const tone of ['SERIOUS', 'FRIENDLY', 'MOTIVATING', 'PREMIUM'] as const) {
          const offers = suggestedOffers(language, specialty);
          const t = buildWizardTexts(answers({ language, specialty, tone, offers, specialtyOther: 'Boxe', city: '' }));
          expect(t.title.length).toBeGreaterThan(3);
          expect(t.title.length).toBeLessThanOrEqual(80);
          expect(t.slogan.length).toBeLessThanOrEqual(140);
          expect(t.bio.length).toBeGreaterThan(40);
          expect(t.bio.length).toBeLessThanOrEqual(1500);
          expect(t.bio).not.toContain('{');
          expect(t.slogan).not.toContain('{');
          expect(t.services.length).toBe(3);
          expect(t.ctaLabel.length).toBeLessThanOrEqual(40);
        }
      }
    }
  });

  it('uses the job the coach typed for « Autre »', () => {
    expect(buildWizardTexts(answers({ specialty: 'OTHER', specialtyOther: 'Préparation boxe', audience: ['EVERYONE'] })).title)
      .toBe('Préparation boxe');
  });

  it('gives three different looks, one dark, readable', () => {
    const looks = wizardLooks('MOTIVATING', 'MUSCLE', []);
    expect(looks.length).toBe(3);
    expect(new Set(looks.map((l) => l.design.layout)).size).toBe(3);
    expect(new Set(looks.map((l) => l.design.servicesStyle)).size).toBe(3);
    expect(looks.filter((l) => l.design.mode === 'dark').length).toBe(1);
    for (const l of looks) {
      expect(['bold', 'modern']).toContain(l.design.font as string);
      expect(contrastRatio(l.colors.text, l.colors.background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('takes the colors from the photo when it could be read', () => {
    const palettes = palettesFromColors(['#e11d48']);
    const looks = wizardLooks('FRIENDLY', 'FITNESS', palettes);
    const dark = looks.find((l) => l.design.mode === 'dark')!;
    expect(dark.colors.background).toBe(palettes[2].colors.background);
    const light = looks.filter((l) => l.design.mode === 'light').map((l) => l.colors.background);
    expect(light).toEqual([palettes[0].colors.background, palettes[1].colors.background]);
  });
});
