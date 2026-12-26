import { Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin, of, catchError } from 'rxjs';
import { YoMatePoster, YoMateService } from 'app/service/yomate.service';

/** Poster sizes, in pixels (Instagram post, story / A4 print, Facebook cover). */
export const POSTER_SIZES: Record<YoMatePoster['format'], [number, number]> = {
  SQUARE: [1080, 1080],
  STORY: [1080, 1920],
  LANDSCAPE: [1920, 1080],
};
const DEFAULT_COLOR = '#18abe9';

/**
 * YoMate posters (2026-12-26): the picture drawn by OpenAI, with the coach's texts and logo written over it here,
 * sharp and spelled right. The coach downloads the result as a JPEG.
 */
@Component({
  selector: 'app-yomate-poster',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="ymp" [class.ymp--wide]="poster?.format === 'LANDSCAPE'">
      <div class="ymp-loading" *ngIf="!preview && !failed">{{ 'YOMATE.POSTER_LOADING' | translate }}</div>
      <p class="ymp-failed" *ngIf="failed">{{ 'YOMATE.POSTER_ERROR' | translate }}</p>
      <img *ngIf="preview" [src]="preview" [alt]="poster?.title || ''" class="ymp-img" />
      <button type="button" class="ym-primary ym-action" *ngIf="preview" (click)="download()">
        {{ 'YOMATE.POSTER_DOWNLOAD' | translate }}
      </button>
      <canvas #canvas hidden></canvas>
    </div>
  `,
  styles: [`
    .ymp { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; max-width: 240px; }
    .ymp--wide { max-width: 100%; }
    .ymp-img { width: 100%; border-radius: 10px; display: block; box-shadow: 0 2px 10px rgba(0,0,0,.15); }
    .ymp-loading { font-size: 13px; opacity: .7; padding: 24px 0; }
    .ymp-failed { font-size: 13px; color: #b42318; margin: 0; }
  `],
})
export class YoMatePosterComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) posterId!: string;
  @ViewChild('canvas', { static: true }) canvas!: ElementRef<HTMLCanvasElement>;

  private readonly yomate = inject(YoMateService);
  poster: YoMatePoster | null = null;
  preview = '';
  failed = false;
  private blobUrl = '';

  ngOnChanges(): void {
    this.failed = false;
    this.preview = '';
    forkJoin({
      poster: this.yomate.poster(this.posterId),
      image: this.yomate.posterImage(this.posterId),
      logo: this.yomate.posterLogo().pipe(catchError(() => of(null))),
    }).subscribe({
      next: async ({ poster, image, logo }) => {
        this.poster = poster;
        try {
          await this.draw(poster, image, poster.logo ? logo : null);
        } catch {
          this.failed = true;
        }
      },
      error: () => (this.failed = true),
    });
  }

  ngOnDestroy(): void {
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
  }

  download(): void {
    this.canvas.nativeElement.toBlob((blob) => {
      if (!blob) return;
      if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = this.blobUrl;
      a.download = `affiche-${(this.poster?.title || 'yomate').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}.jpg`;
      a.click();
    }, 'image/jpeg', 0.92);
  }

  /** Draws the poster: picture (cover), a shade where the texts go, the texts, then the logo. */
  async draw(p: YoMatePoster, image: Blob, logo: Blob | null): Promise<void> {
    const [w, h] = POSTER_SIZES[p.format] ?? POSTER_SIZES.SQUARE;
    const canvas = this.canvas.nativeElement;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const picture = await createImageBitmap(image);
    const scale = Math.max(w / picture.width, h / picture.height);
    const pw = picture.width * scale;
    const ph = picture.height * scale;
    ctx.drawImage(picture, (w - pw) / 2, (h - ph) / 2, pw, ph);
    await document.fonts?.ready;
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
    const color = p.color || DEFAULT_COLOR;
    const unit = Math.min(w, h) / 1080;
    const margin = 72 * unit;
    const maxWidth = w - margin * 2;

    // The texts, measured first to know the height of the block.
    const lines: { text: string; size: number; weight: number; fill: string; pill?: boolean; gap: number }[] = [];
    const add = (text: string | null, size: number, weight: number, fill: string, gap: number, pill = false) => {
      if (!text) return;
      ctx.font = `${weight} ${size}px ${font}`;
      for (const line of wrap(ctx, text, maxWidth)) lines.push({ text: line, size, weight, fill, gap, pill });
    };
    add(p.title, 104 * unit, 800, '#ffffff', 14 * unit);
    add(p.subtitle, 46 * unit, 500, 'rgba(255,255,255,.92)', 26 * unit);
    add(p.price, 54 * unit, 800, '#ffffff', 26 * unit, true);
    add(p.action, 40 * unit, 700, color, 0);
    const pillPad = 18 * unit;
    const blockHeight = lines.reduce((sum, l) => sum + l.size * 1.12 + l.gap + (l.pill ? pillPad * 2 : 0), 0);
    let y = p.textPlace === 'TOP' ? margin + 90 * unit
      : p.textPlace === 'CENTER' ? (h - blockHeight) / 2 : h - margin - blockHeight;

    // A shade behind the texts, so they read on any picture.
    // From the poster's edge for TOP / BOTTOM, fading on both sides for CENTER: never a hard line.
    const shadeTop = p.textPlace === 'TOP' ? 0 : Math.max(0, y - 220 * unit);
    const shadeBottom = p.textPlace === 'BOTTOM' ? h : Math.min(h, y + blockHeight + 220 * unit);
    const shade = ctx.createLinearGradient(0, shadeTop, 0, shadeBottom);
    const edge = p.textPlace === 'TOP' ? [0.8, 0] : p.textPlace === 'BOTTOM' ? [0, 0.85] : [0, 0];
    shade.addColorStop(0, `rgba(5,12,24,${edge[0]})`);
    shade.addColorStop(0.5, 'rgba(5,12,24,.62)');
    shade.addColorStop(1, `rgba(5,12,24,${edge[1]})`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, shadeTop, w, shadeBottom - shadeTop);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const line of lines) {
      ctx.font = `${line.weight} ${line.size}px ${font}`;
      ctx.direction = /[\u0600-\u06FF]/.test(line.text) ? 'rtl' : 'ltr';
      if (line.pill) {
        const tw = ctx.measureText(line.text).width + pillPad * 3;
        const th = line.size * 1.12 + pillPad * 2;
        ctx.fillStyle = color;
        roundRect(ctx, (w - tw) / 2, y, tw, th, th / 2);
        ctx.fill();
        ctx.fillStyle = line.fill;
        ctx.fillText(line.text, w / 2, y + pillPad + line.size * 0.06);
        y += th + line.gap;
      } else {
        ctx.shadowColor = 'rgba(0,0,0,.35)';
        ctx.shadowBlur = 12 * unit;
        ctx.fillStyle = line.fill;
        ctx.fillText(line.text, w / 2, y);
        ctx.shadowBlur = 0;
        y += line.size * 1.12 + line.gap;
      }
    }

    if (logo) {
      try {
        const mark = await createImageBitmap(logo);
        const side = 120 * unit;
        const s = Math.min(side / mark.width, side / mark.height);
        const lx = margin;
        const ly = p.textPlace === 'TOP' ? h - margin - mark.height * s : margin;
        ctx.drawImage(mark, lx, ly, mark.width * s, mark.height * s);
      } catch {
        // a logo that cannot be read: the poster without it
      }
    }
    this.preview = canvas.toDataURL('image/jpeg', 0.85);
  }
}

/** Cuts a text into lines no wider than the poster. */
export function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const tried = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(tried).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = tried;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
