/**
 * 2026-12-24: the invitation card of a coach, drawn as a story image (1080 × 1920).
 * Two versions from the same invitation: with the code (for the coach only) and without it (to post in a story).
 */

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1920;

const BLUE = '#18ABE9';
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans Arabic", sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** The words of the card, already translated. */
export interface InviteCardTexts {
  eyebrow: string;
  forLabel: string;
  lead: string;
  founding: string;
  /** « Avant-première », the pill under the name. */
  early: string;
  offerLabel: string;
  earlyLabel: string;
  earlyValue: string;
  codeLabel: string;
  codeHidden: string;
  footer: string;
  site: string;
}

export interface InviteCardData {
  name: string;
  code: string;
  /** « Pro · 3 mois »; null: the offer is not shown. */
  offer: string | null;
  founding: boolean;
  hideCode: boolean;
  rtl: boolean;
  texts: InviteCardTexts;
}

/** YO-AB12-CD34 → YO-••••-•••• (the shape stays, nothing can be read). */
export function maskCode(code: string): string {
  return (code || 'YO-XXXX-XXXX').replace(/[A-Za-z0-9]/g, (c, i: number) => (i < 2 && /^YO/i.test(code) ? c : '•'));
}

/** Splits a text into lines no wider than maxWidth (words never cut). */
export function wrapLines(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, maxWidth: number): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const tryLine = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(tryLine).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = tryLine;
    }
  }
  if (line) lines.push(line);
  return lines;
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

/** Letter spacing where the browser has it (older Safari: plain text). Never in Arabic: it cuts the joined letters. */
function spaced(ctx: CanvasRenderingContext2D, px: number): void {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in c) c.letterSpacing = `${ctx.direction === 'rtl' ? 0 : px}px`;
}

/** The biggest font size (from max down to min) at which the name fits in 2 lines. */
function fitName(ctx: CanvasRenderingContext2D, name: string, maxWidth: number): { size: number; lines: string[] } {
  for (let size = 124; size >= 60; size -= 4) {
    ctx.font = `800 ${size}px ${FONT}`;
    const lines = wrapLines(ctx, name, maxWidth);
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= maxWidth)) return { size, lines };
  }
  ctx.font = `800 60px ${FONT}`;
  return { size: 60, lines: wrapLines(ctx, name, maxWidth).slice(0, 2) };
}

export function drawInviteCard(ctx: CanvasRenderingContext2D, data: InviteCardData, logo: CanvasImageSource | null): void {
  const W = CARD_WIDTH;
  const H = CARD_HEIGHT;
  const cx = W / 2;
  const t = data.texts;

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.direction = data.rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Night background with the blue light of the brand.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#071a33');
  bg.addColorStop(0.55, '#040d1d');
  bg.addColorStop(1, '#02060e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(cx, 560, 40, cx, 560, 760);
  glow.addColorStop(0, 'rgba(24,171,233,0.38)');
  glow.addColorStop(1, 'rgba(24,171,233,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const glow2 = ctx.createRadialGradient(W, H, 10, W, H, 700);
  glow2.addColorStop(0, 'rgba(24,171,233,0.16)');
  glow2.addColorStop(1, 'rgba(24,171,233,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Rings, like the dial of the invitation page.
  ctx.lineWidth = 2;
  for (let r = 260; r <= 760; r += 125) {
    ctx.strokeStyle = `rgba(255,255,255,${0.055 - (r - 260) / 12000})`;
    ctx.beginPath();
    ctx.arc(cx, 640, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Thin gold-blue frame.
  const frame = ctx.createLinearGradient(0, 0, W, H);
  frame.addColorStop(0, 'rgba(127,211,247,0.55)');
  frame.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  frame.addColorStop(1, 'rgba(127,211,247,0.45)');
  ctx.strokeStyle = frame;
  ctx.lineWidth = 3;
  roundRect(ctx, 44, 44, W - 88, H - 88, 48);
  ctx.stroke();

  // Logo.
  if (logo) {
    const lw = 380;
    const lh = lw * (987 / 3000);
    ctx.drawImage(logo, cx - lw / 2, 150, lw, lh);
  }

  // « INVITATION PRIVÉE » between two lines.
  ctx.font = `700 30px ${FONT}`;
  spaced(ctx, 9);
  ctx.fillStyle = '#7fd3f7';
  ctx.fillText(t.eyebrow.toUpperCase(), cx, 420);
  const ew = ctx.measureText(t.eyebrow.toUpperCase()).width;
  spaced(ctx, 0);
  for (const side of [-1, 1]) {
    const x0 = cx + side * (ew / 2 + 30);
    const line = ctx.createLinearGradient(x0, 0, x0 + side * 120, 0);
    line.addColorStop(0, 'rgba(127,211,247,0.8)');
    line.addColorStop(1, 'rgba(127,211,247,0)');
    ctx.strokeStyle = line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, 410);
    ctx.lineTo(x0 + side * 120, 410);
    ctx.stroke();
  }

  // « Réservée à » + the name, big, with a blue halo.
  ctx.font = `400 40px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.fillText(t.forLabel, cx, 545);

  const name = (data.name || '').trim() || '—';
  const fit = fitName(ctx, name, 900);
  ctx.font = `800 ${fit.size}px ${FONT}`;
  const lineH = fit.size * 1.08;
  let y = 545 + 40 + fit.size;
  ctx.shadowColor = 'rgba(24,171,233,0.65)';
  ctx.shadowBlur = 40;
  for (const l of fit.lines) {
    const g = ctx.createLinearGradient(0, y - fit.size, 0, y);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#bfe9fb');
    ctx.fillStyle = g;
    ctx.fillText(l, cx, y);
    y += lineH;
  }
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  y = y - lineH + 30;

  // Pills under the name: « Avant-première » (blue) always, « Founding Coach » (gold) when the code gives it.
  {
    ctx.font = `700 28px ${FONT}`;
    spaced(ctx, 6);
    const pills: { label: string; gold: boolean }[] = [{ label: t.early.toUpperCase(), gold: false }];
    if (data.founding) pills.push({ label: `★  ${t.founding.toUpperCase()}`, gold: true });
    if (data.rtl) pills.reverse();
    const gap = 20;
    const widths = pills.map((p) => ctx.measureText(p.label).width + 64);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (pills.length - 1);
    const py = y + 30;
    let x = cx - total / 2;
    pills.forEach((p, i) => {
      const w = widths[i];
      const stroke = ctx.createLinearGradient(x, 0, x + w, 0);
      if (p.gold) {
        stroke.addColorStop(0, '#f7dd8f');
        stroke.addColorStop(0.5, '#d4a640');
        stroke.addColorStop(1, '#f7dd8f');
      } else {
        stroke.addColorStop(0, '#7fd3f7');
        stroke.addColorStop(0.5, BLUE);
        stroke.addColorStop(1, '#7fd3f7');
      }
      ctx.fillStyle = p.gold ? 'rgba(212,166,64,0.12)' : 'rgba(24,171,233,0.16)';
      roundRect(ctx, x, py, w, 64, 32);
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = p.gold ? '#f3d27c' : '#bfe9fb';
      ctx.fillText(p.label, x + w / 2, py + 43);
      x += w + gap;
    });
    spaced(ctx, 0);
    y = py + 64;
  }

  // The message.
  ctx.font = `400 44px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.84)';
  let ly = Math.max(y + 110, 930);
  for (const l of wrapLines(ctx, t.lead, 840).slice(0, 4)) {
    ctx.fillText(l, cx, ly);
    ly += 64;
  }

  // The pass: offer on top, code below a dashed line, two notches.
  const px = 110;
  const pw = W - 220;
  const py = Math.max(ly + 50, 1200);
  const ph = 400;
  const split = py + 175;
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  roundRect(ctx, px, py, pw, ph, 40);
  ctx.fill();
  const border = ctx.createLinearGradient(px, py, px + pw, py + ph);
  border.addColorStop(0, 'rgba(127,211,247,0.9)');
  border.addColorStop(0.5, 'rgba(127,211,247,0.15)');
  border.addColorStop(1, 'rgba(127,211,247,0.7)');
  ctx.strokeStyle = border;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#040d1d';
  for (const nx of [px, px + pw]) {
    ctx.beginPath();
    ctx.arc(nx, split, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.setLineDash([14, 12]);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px + 44, split);
  ctx.lineTo(px + pw - 44, split);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = `600 26px ${FONT}`;
  spaced(ctx, 6);
  ctx.fillStyle = 'rgba(127,211,247,0.95)';
  ctx.fillText((data.offer ? t.offerLabel : t.earlyLabel).toUpperCase(), cx, py + 70);
  spaced(ctx, 0);
  ctx.font = `700 52px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  let offer = data.offer || t.earlyValue;
  while (ctx.measureText(offer).width > pw - 80 && offer.length > 4) offer = offer.slice(0, -2).trimEnd() + '…';
  ctx.fillText(offer, cx, py + 140);

  ctx.font = `600 26px ${FONT}`;
  spaced(ctx, 6);
  ctx.fillStyle = 'rgba(127,211,247,0.95)';
  ctx.fillText(t.codeLabel.toUpperCase(), cx, split + 72);
  spaced(ctx, 0);
  ctx.direction = 'ltr';
  ctx.font = `700 78px ${MONO}`;
  spaced(ctx, 4);
  ctx.fillStyle = data.hideCode ? 'rgba(255,255,255,0.55)' : '#ffffff';
  ctx.fillText(data.hideCode ? maskCode(data.code) : data.code, cx, split + 160);
  spaced(ctx, 0);
  ctx.direction = data.rtl ? 'rtl' : 'ltr';
  if (data.hideCode) {
    ctx.font = `500 28px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(`🔒 ${t.codeHidden}`, cx, split + 205);
  }

  // Footer.
  ctx.font = `400 32px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText(t.footer, cx, H - 170);
  ctx.font = `700 36px ${FONT}`;
  spaced(ctx, 2);
  ctx.fillStyle = BLUE;
  ctx.fillText(t.site, cx, H - 112);
  spaced(ctx, 0);

  ctx.restore();
}
