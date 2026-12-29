import { pdfBrandColor, textOn } from '@shared/program-pdf/program-pdf';

/**
 * Fiche client D2 (2026-12-29): the before / after as a story image (1080 × 1920, the size of Instagram and WhatsApp
 * stories), in the coach's colors with the coach's logo: the two pictures, their dates and the change between them.
 * The client's name is never written on it. Drawn in the browser; nothing is uploaded.
 */
export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

export interface StoryPicture {
  url: string;
  /** « 3 nov. 2026 » under the picture. */
  date: string;
}

export interface StoryInput {
  before: StoryPicture;
  after: StoryPicture;
  /** The coach's main color (the YoCoach blue without one). */
  color?: string | null;
  logoUrl?: string | null;
  /** Under the logo, or alone without a logo. */
  coachName?: string | null;
  title: string;
  beforeLabel: string;
  afterLabel: string;
  /** « −3,2 kg · 35 jours ». */
  summary: string;
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Where each part goes on the 1080 × 1920 image. */
export const STORY_LAYOUT = {
  logo: { x: 340, y: 90, w: 400, h: 150 } as Rect,
  title: { x: 540, y: 340 },
  before: { x: 60, y: 430, w: 465, h: 830 } as Rect,
  after: { x: 555, y: 430, w: 465, h: 830 } as Rect,
  summary: { x: 540, y: 1520 },
  footer: { x: 540, y: 1800 },
};

/** The part of an image that fills a box without stretching it (cropped in the middle, a bit higher for faces). */
export function coverCrop(imageWidth: number, imageHeight: number, box: { w: number; h: number }): Rect {
  if (!(imageWidth > 0) || !(imageHeight > 0)) return { x: 0, y: 0, w: imageWidth, h: imageHeight };
  const scale = Math.max(box.w / imageWidth, box.h / imageHeight);
  const w = box.w / scale;
  const h = box.h / scale;
  return { x: (imageWidth - w) / 2, y: Math.max(0, (imageHeight - h) * 0.35), w, h };
}

/** The background: the coach's color at the top, darker at the bottom; the text white or dark to stay readable. */
export function storyColors(color: string | null | undefined): { top: string; bottom: string; ink: string } {
  const top = pdfBrandColor(color);
  const n = parseInt(top.slice(1), 16);
  const darker = (shift: number) => Math.round(((n >> shift) & 255) * 0.55);
  const bottom = `#${[16, 8, 0].map((shift) => darker(shift).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  return { top, bottom, ink: textOn(top) };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    // The file server allows it: without it the canvas could not be saved.
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image'));
    image.src = url;
  });
}

function roundedRect(ctx: CanvasRenderingContext2D, rect: Rect, radius: number): void {
  ctx.beginPath();
  ctx.moveTo(rect.x + radius, rect.y);
  ctx.arcTo(rect.x + rect.w, rect.y, rect.x + rect.w, rect.y + rect.h, radius);
  ctx.arcTo(rect.x + rect.w, rect.y + rect.h, rect.x, rect.y + rect.h, radius);
  ctx.arcTo(rect.x, rect.y + rect.h, rect.x, rect.y, radius);
  ctx.arcTo(rect.x, rect.y, rect.x + rect.w, rect.y, radius);
  ctx.closePath();
}

function drawPicture(ctx: CanvasRenderingContext2D, image: HTMLImageElement, box: Rect, label: string, date: string): void {
  ctx.save();
  roundedRect(ctx, box, 36);
  ctx.clip();
  const crop = coverCrop(image.naturalWidth, image.naturalHeight, box);
  ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, box.x, box.y, box.w, box.h);
  // A shade at the bottom so the label stays readable on any picture.
  const shade = ctx.createLinearGradient(0, box.y + box.h - 220, 0, box.y + box.h);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = shade;
  ctx.fillRect(box.x, box.y + box.h - 220, box.w, 220);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 46px "Inter", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(label.toUpperCase(), box.x + 32, box.y + box.h - 72);
  ctx.font = '500 32px "Inter", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(date, box.x + 32, box.y + box.h - 28);
}

/** Draws the image and gives it as a PNG; rejects when a picture cannot be read (the caller says so). */
export async function drawBeforeAfterStory(input: StoryInput, canvas: HTMLCanvasElement = document.createElement('canvas')): Promise<Blob> {
  const [before, after] = await Promise.all([loadImage(input.before.url), loadImage(input.after.url)]);
  const logo = input.logoUrl ? await loadImage(input.logoUrl).catch(() => null) : null;

  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  const colors = storyColors(input.color);

  const background = ctx.createLinearGradient(0, 0, 0, STORY_HEIGHT);
  background.addColorStop(0, colors.top);
  background.addColorStop(1, colors.bottom);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
  // The bottom is dark: the summary and the name are written in white there.
  const lowInk = '#FFFFFF';

  const L = STORY_LAYOUT;
  if (logo && logo.naturalWidth > 0) {
    const scale = Math.min(L.logo.w / logo.naturalWidth, L.logo.h / logo.naturalHeight);
    const w = logo.naturalWidth * scale;
    const h = logo.naturalHeight * scale;
    ctx.drawImage(logo, L.logo.x + (L.logo.w - w) / 2, L.logo.y + (L.logo.h - h) / 2, w, h);
  } else if (input.coachName) {
    ctx.textAlign = 'center';
    ctx.fillStyle = colors.ink;
    ctx.font = '800 64px "Inter", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(input.coachName, STORY_WIDTH / 2, L.logo.y + 100, STORY_WIDTH - 160);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = colors.ink;
  ctx.font = '800 72px "Inter", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(input.title, L.title.x, L.title.y, STORY_WIDTH - 120);

  drawPicture(ctx, before, L.before, input.beforeLabel, input.before.date);
  drawPicture(ctx, after, L.after, input.afterLabel, input.after.date);

  ctx.textAlign = 'center';
  ctx.fillStyle = lowInk;
  ctx.font = '800 96px "Inter", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(input.summary, L.summary.x, L.summary.y, STORY_WIDTH - 120);

  if (input.coachName && logo) {
    ctx.font = '600 40px "Inter", "Helvetica Neue", Arial, sans-serif';
    ctx.globalAlpha = 0.85;
    ctx.fillText(input.coachName, L.footer.x, L.footer.y, STORY_WIDTH - 160);
    ctx.globalAlpha = 1;
  }

  return new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('blob'))), 'image/png');
    } catch (error) {
      // A picture the browser does not let us read (no CORS): the canvas cannot be saved.
      reject(error);
    }
  });
}

/** Shares the image where the device can (phone), else downloads it. */
export async function shareOrDownload(blob: Blob, fileName: string, title: string): Promise<'shared' | 'downloaded'> {
  const file = typeof File !== 'undefined' ? new File([blob], fileName, { type: 'image/png' }) : null;
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  if (file && touch && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title });
      return 'shared';
    } catch {
      // Closed by the person, or not allowed here: the download below.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
