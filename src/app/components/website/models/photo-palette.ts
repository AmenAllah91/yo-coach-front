import { SiteColors, SiteMode } from './website-design';

/**
 * Lot 2 (2026-12-20): colors taken from the coach's photo. The photo is read in the browser (nothing is sent),
 * its main colors become three ready palettes (light, soft, dark) whose texts are always easy to read.
 */
export interface PhotoPalette {
  key: 'light' | 'soft' | 'dark';
  label: string;
  mode: SiteMode;
  colors: SiteColors;
}

type Rgb = [number, number, number];
type Hsl = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  let h = (hex || '').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6) || '0', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
}

function rgbToHsl([r, g, b]: Rgb): Hsl {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToHex([h, s, l]: Hsl): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast of two colors, as the web measures it (1 to 21; 4.5 and more reads well). */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The same hue, darker (or lighter) until it stands out enough on the background. */
function readableOn(hsl: Hsl, background: string, min: number): string {
  const darker = luminance(background) > 0.4;
  let [h, s, l] = hsl;
  for (let i = 0; i < 40 && contrastRatio(hslToHex([h, s, l]), background) < min; i++) {
    l = darker ? Math.max(0, l - 0.025) : Math.min(1, l + 0.025);
  }
  return hslToHex([h, s, l]);
}

/**
 * The main colors of a photo, most present first. Greys, near whites and near blacks (walls, clothes, shadows)
 * are left out; a photo with no color at all gives an empty list.
 */
export function dominantColors(pixels: Uint8ClampedArray | number[], max = 3): string[] {
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const [, s, l] = rgbToHsl([r, g, b]);
    if (s < 0.25 || l < 0.12 || l > 0.9) continue;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bucket = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
    bucket.count++; bucket.r += r; bucket.g += g; bucket.b += b;
    buckets.set(key, bucket);
  }
  const sorted = [...buckets.values()].sort((a, b) => b.count - a.count)
    .map((x) => rgbToHex([x.r / x.count, x.g / x.count, x.b / x.count]));
  // Keep colors that really differ (not three shades of the same red).
  const kept: string[] = [];
  for (const hex of sorted) {
    const [h] = rgbToHsl(hexToRgb(hex));
    if (kept.every((k) => { const d = Math.abs(rgbToHsl(hexToRgb(k))[0] - h); return Math.min(d, 360 - d) > 28; })) kept.push(hex);
    if (kept.length >= max) break;
  }
  return kept;
}

/** Three palettes from the photo's colors; an empty list when the photo has no color to use. */
export function palettesFromColors(found: string[]): PhotoPalette[] {
  if (!found.length) return [];
  const main = rgbToHsl(hexToRgb(found[0]));
  const second = found[1] ? rgbToHsl(hexToRgb(found[1])) : ([(main[0] + 30) % 360, main[1], main[2]] as Hsl);
  const [h, s] = main;
  const sat = Math.max(0.35, Math.min(0.85, s));

  const light = (() => {
    const background = '#ffffff';
    const accent = readableOn([h, sat, 0.48], background, 3);
    const primary = readableOn([h, sat * 0.7, 0.2], background, 10);
    const text = hslToHex([h, 0.25, 0.12]);
    const secondary = hslToHex([h, sat * 0.6, 0.95]);
    return withBar({ primary, secondary, accent, background, text });
  })();

  const soft = (() => {
    const background = hslToHex([h, sat * 0.45, 0.975]);
    const secondary = hslToHex([second[0], Math.max(0.3, second[1]) * 0.55, 0.92]);
    const accent = readableOn([second[0], Math.max(0.45, second[1]), 0.45], background, 3);
    const primary = readableOn([h, sat * 0.65, 0.24], background, 9);
    const text = hslToHex([h, 0.3, 0.14]);
    return withBar({ primary, secondary, accent, background, text });
  })();

  const dark = (() => {
    const background = hslToHex([h, sat * 0.45, 0.07]);
    const secondary = hslToHex([h, sat * 0.35, 0.13]);
    const primary = hslToHex([h, sat * 0.5, 0.1]);
    const accent = readableOn([h, sat, 0.55], background, 4.5);
    const text = hslToHex([h, 0.15, 0.93]);
    return withBar({ primary, secondary, accent, background, text });
  })();

  return [
    { key: 'light', label: 'WB_PHOTO_PALETTE_LIGHT', mode: 'light', colors: light },
    { key: 'soft', label: 'WB_PHOTO_PALETTE_SOFT', mode: 'light', colors: soft },
    { key: 'dark', label: 'WB_PHOTO_PALETTE_DARK', mode: 'dark', colors: dark },
  ];
}

function withBar(c: Omit<SiteColors, 'announcementBg' | 'announcementText'>): SiteColors {
  const announcementText = contrastRatio(c.primary, '#ffffff') >= contrastRatio(c.primary, '#111111') ? '#ffffff' : '#111111';
  return { ...c, announcementBg: c.primary, announcementText };
}

/** Reads a picture (a file the coach picks, or the photo already on the page) at small size, in the browser. */
export function readImagePixels(source: string | Blob): Promise<Uint8ClampedArray> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = typeof source === 'string' ? source : URL.createObjectURL(source);
    if (typeof source === 'string') img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 80;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('no canvas');
        ctx.drawImage(img, 0, 0, size, size);
        resolve(ctx.getImageData(0, 0, size, size).data); // throws when the image server does not allow reading it
      } catch (e) {
        reject(e);
      } finally {
        if (typeof source !== 'string') URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => { if (typeof source !== 'string') URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}
