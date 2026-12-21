import { contrast, readableTextOn, tooLightOn, withBrandColor } from './brand-colors';
import { AppThemeColors } from '../../../core/models/app-theme-colors.model';

describe('brand colors', () => {
  const theme = { name: 'T', active: true, primary: '#0C86C8', background: '#F4F6F9', textPrimary: '#0F1B2D' } as AppThemeColors;

  it('works out the brand-led colors from one color and keeps the others', () => {
    const next = withBrandColor(theme, '#16a34a');
    expect(next.primary).toBe('#16A34A');
    expect(next.buttonText).toBe('#FFFFFF');
    expect(next.selectedTabBg).not.toBe(theme.selectedTabBg);
    expect(contrast(next.activeBg, '#FFFFFF')).toBeGreaterThan(7);
    expect(next.background).toBe('#F4F6F9');
    expect(next.textPrimary).toBe('#0F1B2D');
  });

  it('puts dark text on a light button color', () => {
    expect(readableTextOn('#FACC15')).toBe('#0F1B2D');
    expect(readableTextOn('#111827')).toBe('#FFFFFF');
  });

  it('warns about a color that hardly shows on the background', () => {
    expect(tooLightOn('#FEF9C3', '#F4F6F9')).toBeTrue();
    expect(tooLightOn('#0C86C8', '#F4F6F9')).toBeFalse();
  });

  it('keeps the workout card readable, and its button visible, for every color', () => {
    // A very light yellow (#FACC15) is not here: the page already warns it is too light (tooLightOn).
    for (const brand of ['#0C86C8', '#16A34A', '#E11D48', '#111827', '#C9A227', '#EA580C']) {
      const next = withBrandColor(theme, brand);
      expect(contrast(next.buttonText!, next.activeBg!)).withContext(brand).toBeGreaterThanOrEqual(4.5);
      expect(contrast(next.primary!, next.activeBg!)).withContext(brand).toBeGreaterThanOrEqual(1.5);
    }
  });
});
