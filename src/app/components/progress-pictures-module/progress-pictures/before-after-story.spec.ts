import { STORY_HEIGHT, STORY_LAYOUT, STORY_WIDTH, coverCrop, drawBeforeAfterStory, storyColors } from './before-after-story';

/** Fiche client D2 (2026-12-29): the before / after story image. */
describe('before / after story image', () => {
  it('is the size of a story, the two pictures side by side inside it', () => {
    expect(STORY_WIDTH).toBe(1080);
    expect(STORY_HEIGHT).toBe(1920);
    const { before, after } = STORY_LAYOUT;
    expect(before.x + before.w).toBeLessThan(after.x);
    expect(after.x + after.w).toBeLessThanOrEqual(STORY_WIDTH - 60);
    expect(before.y + before.h).toBeLessThan(STORY_LAYOUT.summary.y);
  });

  it('crops a picture to fill its box without stretching it, a bit higher for faces', () => {
    const portrait = coverCrop(1000, 2000, { w: 465, h: 830 });
    expect(portrait.w).toBe(1000);
    expect(Math.round(portrait.h)).toBe(Math.round(1000 * 830 / 465));
    expect(portrait.y).toBeGreaterThan(0);
    expect(portrait.y).toBeLessThan((2000 - portrait.h) / 2);

    const landscape = coverCrop(2000, 1000, { w: 465, h: 830 });
    expect(landscape.h).toBe(1000);
    expect(Math.round(landscape.x)).toBe(Math.round((2000 - landscape.w) / 2));
  });

  it('uses the coach color, darker at the bottom, with a readable text color', () => {
    const blue = storyColors('#18AAE8');
    expect(blue.top).toBe('#18AAE8');
    expect(blue.bottom).toBe('#0D5E80');
    expect(storyColors(null).top).withContext('no theme: the YoCoach blue').toMatch(/^#[0-9A-F]{6}$/);
    expect(storyColors('#FFF200').ink).not.toBe('#FFFFFF');
  });

  it('draws a PNG of 1080 × 1920 from two pictures, without a logo', async () => {
    const pictureUrl = (color: string, w: number, h: number) => {
      const source = document.createElement('canvas');
      source.width = w;
      source.height = h;
      const ctx = source.getContext('2d')!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
      return source.toDataURL('image/png');
    };
    const canvas = document.createElement('canvas');
    const blob = await drawBeforeAfterStory({
      before: { url: pictureUrl('#c0392b', 300, 600), date: '1 nov. 2026' },
      after: { url: pictureUrl('#27ae60', 600, 300), date: '6 déc. 2026' },
      color: '#18AAE8',
      logoUrl: null,
      coachName: 'Coach Sami',
      title: 'Ma transformation',
      beforeLabel: 'Avant',
      afterLabel: 'Après',
      summary: '−3,2 kg · 35 jours',
    }, canvas);
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBeGreaterThan(1000);
    expect(canvas.width).toBe(1080);
    expect(canvas.height).toBe(1920);
    // The middle of the « Avant » picture is the picture, not the background.
    const pixel = canvas.getContext('2d')!.getImageData(STORY_LAYOUT.before.x + 200, STORY_LAYOUT.before.y + 200, 1, 1).data;
    expect([pixel[0], pixel[1], pixel[2]]).toEqual([0xc0, 0x39, 0x2b]);
  });
});
