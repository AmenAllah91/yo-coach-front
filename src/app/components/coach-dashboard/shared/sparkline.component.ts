import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';

/** One point of a small curve: its value (null: nothing that week, the line breaks) and the text of its tooltip. */
export interface SparkPoint {
  value: number | null;
  title: string;
}

const WIDTH = 100;
const HEIGHT = 28;
/** Room above and under the line, so the stroke and the dot are never cut. */
const PAD = 3;

/**
 * x of each point, its y once a value is known (null: no value). Exported for the tests. The scale fits the values (the
 * curve shows how they move), at least {@code minSpan} high (a small change does not look like a big one), never below
 * {@code floor} nor above {@code ceil}.
 */
export function sparkCoordinates(points: SparkPoint[], floor?: number, ceil?: number, minSpan = 0): { x: number; y: number | null }[] {
  const values = points.map((p) => p.value).filter((v): v is number => v !== null && Number.isFinite(v));
  if (!values.length) return points.map((_, i) => ({ x: xOf(i, points.length), y: null }));
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < minSpan) {
    const middle = (min + max) / 2;
    min = middle - minSpan / 2;
    max = middle + minSpan / 2;
    if (floor !== undefined && min < floor) {
      max += floor - min;
      min = floor;
    }
    if (ceil !== undefined && max > ceil) {
      min = Math.max(floor ?? -Infinity, min - (max - ceil));
      max = ceil;
    }
  }
  const span = max - min;
  return points.map((p, i) => {
    const x = xOf(i, points.length);
    if (p.value === null || !Number.isFinite(p.value)) return { x, y: null };
    // A flat series sits in the middle.
    const ratio = span === 0 ? 0.5 : (Math.min(Math.max(p.value, min), max) - min) / span;
    return { x, y: round(HEIGHT - PAD - ratio * (HEIGHT - 2 * PAD)) };
  });
}

function xOf(index: number, count: number): number {
  return count <= 1 ? WIDTH : round((index / (count - 1)) * WIDTH);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Small curve under a figure of the dashboard (Accueil lot A, 2026-12-28): a line in the text's color, a pale area under
 * it when nothing is missing, a dot on the last value, and the detail of each point on hover (its tooltip). Nothing is
 * drawn under 2 known values.
 */
@Component({
  selector: 'app-sparkline',
  standalone: true,
  imports: [CommonModule],
  template: `
    <ng-container *ngIf="line">
      <svg class="spark" [attr.viewBox]="viewBox" preserveAspectRatio="none" role="img" [attr.aria-label]="label">
        <path *ngIf="area" class="spark-area" [attr.d]="area"></path>
        <path class="spark-line" [attr.d]="line" vector-effect="non-scaling-stroke"></path>
        <rect *ngFor="let hit of hits" class="spark-hit" [attr.x]="hit.x" y="0" [attr.width]="hit.width" [attr.height]="height">
          <title>{{ hit.title }}</title>
        </rect>
      </svg>
      <span *ngIf="dot" class="spark-dot" aria-hidden="true" [style.left.%]="dot.x" [style.top.%]="dot.y"></span>
    </ng-container>
  `,
  styles: [
    `
      :host { position: relative; display: block; height: 28px; margin-top: 8px; color: inherit; }
      .spark { display: block; width: 100%; height: 100%; overflow: visible; }
      .spark-line { fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
      .spark-area { fill: currentColor; opacity: .12; stroke: none; }
      .spark-hit { fill: transparent; }
      .spark-dot {
        position: absolute; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-radius: 50%;
        background: currentColor; box-shadow: 0 0 0 2px var(--spark-ring, rgba(255, 255, 255, .9));
        pointer-events: none;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SparklineComponent implements OnChanges {
  @Input() points: SparkPoint[] = [];
  /** The scale never goes below (e.g. 0 for a percentage or money). */
  @Input() floor?: number;
  /** The scale never goes above (e.g. 100 for a percentage). */
  @Input() ceil?: number;
  /** The scale is at least this high (e.g. 20 points of adherence): a small change stays small. */
  @Input() minSpan = 0;
  /** What the curve says, for screen readers. */
  @Input() label = '';

  readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;
  readonly height = HEIGHT;
  line = '';
  area = '';
  dot: { x: number; y: number } | null = null;
  hits: { x: number; width: number; title: string }[] = [];

  ngOnChanges(): void {
    const coordinates = sparkCoordinates(this.points || [], this.floor, this.ceil, this.minSpan);
    const known = coordinates.filter((c) => c.y !== null);
    if (known.length < 2) {
      this.line = this.area = '';
      this.dot = null;
      this.hits = [];
      return;
    }
    // A missing week breaks the line (M again), never a false straight line through it.
    let path = '';
    let drawing = false;
    for (const c of coordinates) {
      if (c.y === null) {
        drawing = false;
        continue;
      }
      path += `${drawing ? 'L' : 'M'}${c.x} ${c.y} `;
      drawing = true;
    }
    this.line = path.trim();
    const complete = known.length === coordinates.length;
    this.area = complete ? `${this.line} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z` : '';
    const last = known[known.length - 1];
    this.dot = { x: last.x, y: round(((last.y as number) / HEIGHT) * 100) };
    const step = coordinates.length > 1 ? WIDTH / (coordinates.length - 1) : WIDTH;
    this.hits = coordinates.map((c, i) => ({
      x: round(Math.max(0, c.x - step / 2)),
      width: round(Math.min(WIDTH, c.x + step / 2) - Math.max(0, c.x - step / 2)),
      title: this.points[i]?.title || '',
    }));
  }
}
