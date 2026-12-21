import { contrastRatio, dominantColors, palettesFromColors } from './photo-palette';

/** Lot 2 (2026-12-20): colors taken from the coach's photo. */
describe('photo palette', () => {
  function pixels(colors: [number, number, number][], each: number): number[] {
    const out: number[] = [];
    for (const [r, g, b] of colors) for (let i = 0; i < each; i++) out.push(r, g, b, 255);
    return out;
  }

  it('finds the main color first and leaves out greys, whites and blacks', () => {
    const found = dominantColors(pixels([[200, 40, 40], [240, 240, 240], [20, 20, 20], [120, 120, 120], [40, 90, 200]], 50)
      .concat(pixels([[200, 40, 40]], 60)));
    expect(found.length).toBe(2);
    expect(found[0]).toBe('#c82828');
  });

  it('gives no palette for a black and white photo', () => {
    expect(dominantColors(pixels([[0, 0, 0], [255, 255, 255], [128, 128, 128]], 30))).toEqual([]);
    expect(palettesFromColors([])).toEqual([]);
  });

  it('makes three palettes whose texts are always easy to read', () => {
    for (const color of ['#ffd400', '#2f5d50', '#e11d48', '#38bdf8']) {
      const palettes = palettesFromColors([color]);
      expect(palettes.map((p) => p.key)).toEqual(['light', 'soft', 'dark']);
      for (const p of palettes) {
        expect(contrastRatio(p.colors.text, p.colors.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(p.colors.text, p.colors.secondary)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(p.colors.accent, p.colors.background)).toBeGreaterThanOrEqual(2.9);
        expect(contrastRatio(p.colors.announcementText, p.colors.announcementBg)).toBeGreaterThanOrEqual(4.5);
      }
      expect(palettes[2].mode).toBe('dark');
    }
  });
});
