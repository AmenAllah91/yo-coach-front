import { Component, ElementRef, HostListener, NgZone, OnDestroy, ViewChild, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FenkoLine, fenkoLine } from '../yomate/yomate-links';
import type { ShowMeTour, ShowMeTourStep } from './show-me.model';
import { reached } from './show-me.rules';
import { ShowMeService } from './show-me.service';

/** How long a button may take to appear (a window that opens, a page that loads) before the bubble says so. */
const PATIENCE_MS = 4000;
/** An optional step not on the screen after this is left out. */
const OPTIONAL_MS = 1500;
/** The left menu not on the screen (phone, menu closed) after this: the page opens directly. */
const MENU_MS = 500;

/**
 * « Montre-moi » (2026-12-28): over every page, a frame around the button to use and a bubble that says what to do.
 * The step goes on by itself when the coach clicks the button or reaches the page; « Suivant » for what is written or
 * chosen. The frame follows the button (scroll, windows that open); nothing is clicked for the coach.
 */
@Component({
  selector: 'app-show-me-tour',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './show-me-tour.component.html',
  styleUrls: ['./show-me-tour.component.scss'],
})
export class ShowMeTourComponent implements OnDestroy {
  readonly show = inject(ShowMeService);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);

  @ViewChild('frame') private frame?: ElementRef<HTMLElement>;
  @ViewChild('bubble') private bubble?: ElementRef<HTMLElement>;

  /** The button is not on the screen (after a while): the bubble says so and offers « Suivant ». */
  notFound = false;
  /** The button is there but greyed: something must be filled first. */
  greyed = false;
  /** Where the bubble stands: next to the button, or alone at the bottom (nothing framed, the end). */
  alone = true;

  private frameId = 0;
  private searchSince = 0;
  /** The step whose button was already brought into view (once per step, then the coach scrolls freely). */
  private scrolledFor = '';
  private menuOpened = false;
  private lastKey = '';

  constructor() {
    effect(() => {
      const tour = this.show.tour();
      untracked(() => this.restart(tour));
    });
  }

  get tour(): ShowMeTour | null {
    return this.show.tour();
  }

  get step(): ShowMeTourStep | null {
    const tour = this.tour;
    return tour && !tour.finished ? tour.steps[tour.index] ?? null : null;
  }

  /** « Suivant »: for a step done by writing or choosing, or when the button cannot be found. */
  get showNext(): boolean {
    const step = this.step;
    return !!step && (this.notFound || (!step.click && !step.waitFor));
  }

  get title(): string {
    return this.tour ? this.show.say(this.tour.guide.title) : '';
  }

  /** The text of the step, cut into plain words and bold labels (never HTML). */
  get lines(): FenkoLine {
    const tour = this.tour;
    const step = this.step;
    return tour && step ? fenkoLine(this.show.stepText(tour, step)) : [];
  }

  get doneLines(): FenkoLine {
    return this.tour ? fenkoLine(this.show.say(this.tour.guide.done)) : [];
  }

  next(): void {
    this.show.next();
  }

  quit(back = false): void {
    this.show.quit(back);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.tour) this.quit();
  }

  /** A click on the framed button moves the tour on, once the click did its work (a window opens...). */
  @HostListener('document:click', ['$event'])
  onClick(event: MouseEvent): void {
    const step = this.step;
    if (!step?.click || step.menu) return;
    const target = event.target as Node | null;
    if (!target || !this.targets(step).some((el) => el.contains(target))) return;
    const key = this.key();
    setTimeout(() => {
      if (this.key() === key) this.next();
    }, 250);
  }

  private key(): string {
    const tour = this.tour;
    return tour ? `${tour.guide.id}:${tour.index}:${tour.finished}` : '';
  }

  private restart(tour: ShowMeTour | null): void {
    cancelAnimationFrame(this.frameId);
    const key = this.key();
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.notFound = false;
      this.greyed = false;
      this.menuOpened = false;
      this.searchSince = performance.now();
    }
    this.alone = true;
    if (tour && !tour.finished) this.zone.runOutsideAngular(() => this.follow());
  }

  /** Every frame: is the page reached, where is the button, where do the frame and the bubble go. */
  private follow(): void {
    this.frameId = requestAnimationFrame(() => {
      const tour = this.tour;
      const step = this.step;
      if (!tour || !step) return;
      if (step.waitFor && reached(this.router.url, step.waitFor)) {
        this.zone.run(() => this.next());
        return;
      }
      const found = this.targets(step);
      const waited = performance.now() - this.searchSince;
      if (found.length) {
        this.searchSince = performance.now(); // found: if it goes away, the waiting starts again
        this.place(found[0], step);
      } else {
        this.hide();
        if (step.menu && waited > MENU_MS && !this.menuOpened) {
          // The left menu is not on the screen (a phone): the page opens, the next step starts there.
          this.menuOpened = true;
          this.zone.run(() => void this.show.openPage(tour.guide));
        } else if (step.optional && waited > OPTIONAL_MS) {
          this.zone.run(() => this.next());
          return;
        } else if (!this.notFound && waited > PATIENCE_MS) {
          this.zone.run(() => (this.notFound = true));
        }
      }
      this.follow();
    });
  }

  /** The elements of the step on the screen, best first (the left menu: the entry, else its group). */
  private targets(step: ShowMeTourStep): HTMLElement[] {
    if (step.menu) {
      const route = step.target.slice('menu:'.length);
      const entry = this.shown(`[data-guide~="menu:${route}"]`);
      return entry.length ? entry : this.shown(`[data-guide~="menu-group:${route}"]`);
    }
    return this.shown(`[data-guide~="${step.target}"]`);
  }

  private shown(selector: string): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((el) => isShown(el));
  }

  private hide(): void {
    const frame = this.frame?.nativeElement;
    if (frame) frame.style.opacity = '0';
    if (!this.alone) this.zone.run(() => (this.alone = true));
    this.bubble?.nativeElement.removeAttribute('style');
  }

  private place(target: HTMLElement, step: ShowMeTourStep): void {
    const greyed = !!step.click && (target.matches(':disabled') || target.getAttribute('aria-disabled') === 'true');
    if (this.notFound || this.greyed !== greyed || this.alone) {
      this.zone.run(() => {
        this.notFound = false;
        this.greyed = greyed;
        this.alone = false;
      });
    }
    const key = this.key();
    if (this.scrolledFor !== key) {
      this.scrolledFor = key;
      const r = target.getBoundingClientRect();
      const top = window.innerWidth < 768 ? 70 : 84;
      if (r.top < top || r.bottom > window.innerHeight - 40) target.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
    const frame = this.frame?.nativeElement;
    const bubble = this.bubble?.nativeElement;
    if (!frame || !bubble) return;
    const r = target.getBoundingClientRect();
    const narrow = window.innerWidth < 768;
    const pad = narrow ? 4 : 6;
    Object.assign(frame.style, {
      left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px`, opacity: '1',
    });
    const w = bubble.offsetWidth;
    const h = bubble.offsetHeight;
    const gap = 14;
    const edge = 12;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const below = r.bottom + gap + h + edge < vh;
    const above = r.top - gap - h > edge;
    let x: number;
    let y: number;
    if (narrow) {
      x = (vw - w) / 2;
      y = below ? r.bottom + gap : above ? r.top - gap - h : vh - h - edge;
    } else if (r.right + gap + w + edge < vw && r.height < vh / 2 && r.left < vw / 3) {
      // A button on the left (the left menu): the bubble to its right.
      x = r.right + gap;
      y = r.top + r.height / 2 - h / 2;
    } else {
      x = r.left + r.width / 2 > vw / 2 ? r.right - w : r.left;
      y = below ? r.bottom + gap : above ? r.top - gap - h : vh - h - edge;
    }
    Object.assign(bubble.style, {
      left: `${Math.max(edge, Math.min(x, vw - w - edge))}px`,
      top: `${Math.max(edge, Math.min(y, vh - h - edge))}px`,
      right: 'auto',
      bottom: 'auto',
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frameId);
  }
}

/**
 * On the screen: has a size, is not hidden, is across the window's width (not a closed side menu), and is not inside a
 * folded part (a closed group of the menu: a parent with no height that cuts what overflows). A part that scrolls
 * keeps it: the button is brought into view.
 */
export function isShown(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  if (r.right <= 0 || r.left >= document.documentElement.clientWidth) return false;
  const check = (el as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
  if (check && !check.call(el, { checkOpacity: true, checkVisibilityCSS: true })) return false;
  for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
    const p = parent.getBoundingClientRect();
    if (p.width < 2 || p.height < 2) return false;
    if (style.overflowX !== 'visible' && (r.right <= p.left || r.left >= p.right)) return false;
  }
  return true;
}
