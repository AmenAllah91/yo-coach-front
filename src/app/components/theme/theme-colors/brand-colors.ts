import { AppThemeColors } from '../../../core/models/app-theme-colors.model';

/**
 * The branding page asks the coach for one color: the other colors that follow the brand in the clients' app are
 * worked out from it here (buttons, selected tab, dark cards, header). Backgrounds, texts and status colors keep
 * their value (the YoCoach ones, or what the coach set in « Réglages avancés »).
 */

type Rgb = [number, number, number];

export const YOCOACH_BLUE = '#0C86C8';

/** The colors offered as round buttons (the YoCoach blue first). */
export const BRAND_SWATCHES: string[] = [
  YOCOACH_BLUE,
  '#2563EB',
  '#16A34A',
  '#0D9488',
  '#7C3AED',
  '#E11D48',
  '#EA580C',
  '#111827',
];

export function hexToRgb(hex: string): Rgb | null {
  const value = (hex || '').trim().replace('#', '');
  // #AARRGGBB (8 digits, as the app stores some colors): the alpha is dropped.
  const six = value.length === 8 ? value.slice(2) : value;
  if (!/^[0-9a-fA-F]{6}$/.test(six)) return null;
  return [0, 2, 4].map((i) => parseInt(six.slice(i, i + 2), 16)) as Rgb;
}

export function rgbToHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** `a` moved towards `b` by `amount` (0 = a, 1 = b). */
export function mix(a: string, b: string, amount: number): string {
  const x = hexToRgb(a) ?? [0, 0, 0];
  const y = hexToRgb(b) ?? [0, 0, 0];
  return rgbToHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * amount) as Rgb);
}

function luminance(hex: string): number {
  const rgb = hexToRgb(hex) ?? [0, 0, 0];
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 (none) to 21 (black on white). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The text of a button in this color: white when it reads well enough, else a dark navy. */
export function readableTextOn(color: string): string {
  return contrast(color, '#FFFFFF') >= 3 ? '#FFFFFF' : '#0F1B2D';
}

/** A color so light that buttons and links would hardly stand out on the page background. */
export function tooLightOn(color: string, background: string): boolean {
  return contrast(color, background) < 1.8;
}

/**
 * Today's workout card in the clients' app: its text is the button text and its button the brand color (2026-12-20).
 * Dark for most colors, lighter for a very dark brand (the button would vanish), light for a light brand (dark text).
 * Same rule as BrandingPalette.activeBg of the API.
 */
export function workoutCardColor(brand: string): string {
  if (contrast(brand, '#FFFFFF') < 3) return mix(brand, '#FFFFFF', 0.7);
  if (contrast(brand, '#0F172A') < 2) return mix(brand, '#FFFFFF', 0.25);
  return mix(brand, '#0F172A', 0.8);
}

/** The theme with every brand-led color worked out from `brand`; the other colors are kept. */
export function withBrandColor(theme: AppThemeColors, brand: string): AppThemeColors {
  const primary = brand.toUpperCase();
  return {
    ...theme,
    primary,
    buttonText: readableTextOn(primary),
    secondary: mix(primary, '#000000', 0.6),
    selectedTabBg: mix(primary, '#FFFFFF', 0.88),
    activeBg: workoutCardColor(primary),
    headerStart: mix(primary, '#000000', 0.85),
    headerMid: mix(primary, '#000000', 0.78),
    headerEnd: mix(primary, '#000000', 0.7),
  };
}

/**
 * The main color of a logo: the most frequent saturated hue (white, black, greys and transparent pixels are left
 * out). Null for a black and white logo, or an image the browser does not let us read (another site without CORS).
 */
export async function logoMainColor(src: string): Promise<string | null> {
  try {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = src;
    await image.decode();
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, size, size);
    const pixels = context.getImageData(0, 0, size, size).data;

    const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
    let counted = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b, a] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
      if (a < 200) continue;
      const max = Math.max(r, g, b) / 255;
      const min = Math.min(r, g, b) / 255;
      const light = (max + min) / 2;
      const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * light - 1));
      if (saturation < 0.25 || light < 0.12 || light > 0.92) continue;
      counted++;
      const hue = hueOf(r, g, b);
      const key = Math.floor(hue / 15);
      const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.n++;
      buckets.set(key, bucket);
    }
    if (counted < 20) return null;
    const best = [...buckets.values()].sort((x, y) => y.n - x.n)[0];
    return rgbToHex([best.r / best.n, best.g / best.n, best.b / best.n]);
  } catch {
    return null;
  }
}

function hueOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
