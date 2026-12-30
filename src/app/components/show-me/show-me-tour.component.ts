import { Component, ElementRef, HostListener, NgZone, OnDestroy, ViewChild, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FenkoLine, fenkoLine } from '../yomate/yomate-links';
import type { ShowMeGuide, ShowMeTour, ShowMeTourStep } from './show-me.model';
import { reached } from './show-me.rules';
import { ShowMeService } from './show-me.service';

/** How long a button may take to appear (a window that opens, a page that loads) before the bubble says so. */
const PATIENCE_MS = 4000;
/**
 * An optional step is left out as soon as a later step is on the screen for this long (2026-12-29: a window that does
 * not open, a site already made); at the end of a guide, when it does not come after OPTIONAL_MS; else after
 * OPTIONAL_LONG_MS (a page that loads slowly).
 */
const LATER_MS = 300;
const OPTIONAL_MS = 1500;
const OPTIONAL_LONG_MS = 8000;
/** The left menu not on the screen (phone, menu closed) after this: the page opens directly. */
const MENU_MS = 500;
/**
 * 2026-12-30: after the click that saves (the last step), « C'est fait ! » only once it worked: a red message or a field
 * in error keeps the step; a green message, or this long without the site's loader, ends the guide.
 */
const SAVED_MS = 1200;
const SAVE_MAX_MS = 10000;
/** What the site shows when something did not work: a red message, a field in error. */
// `data-guide-error`: a red message of a window that has no class of its own for it.
const ERROR_SIGNS = '.toast-error, .is-invalid, [aria-invalid="true"], .invalid-feedback, .field-error, .form-error, [data-guide-error]';
const SUCCESS_SIGNS = '.toast-success';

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
  /** 2026-12-30: the page shows its empty list instead of the button (no client, no program...): what is missing. */
  emptyFound = false;
  /** The click that saves is being checked (« Un instant… »), or it did not work (a red message). */
  checking = false;
  failed = false;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;

  private frameId = 0;
  private searchSince = 0;
  /** The step whose button was already brought into view (once per step, then the coach scrolls freely). */
  private scrolledFor = '';
  private menuOpened = false;
  /** A later step seen on the screen while an optional step is not: its index, since when. */
  private later = { index: -1, since: 0 };
  /** Where the bubble went in a window with no room beside it, kept a moment (not measured again at every frame). */
  private spot = { id: '', at: 0, x: 0, y: 0 };
  private lastKey = '';

  /**
   * Heard before the page (capture): the windows of the site stop their clicks so as not to close themselves
   * ((click)="$event.stopPropagation()"), and a click inside them never reached the document (2026-12-29).
   */
  private readonly clicked = (event: MouseEvent) => this.zone.run(() => this.onClick(event));

  constructor() {
    effect(() => {
      const tour = this.show.tour();
      untracked(() => this.restart(tour));
    });
    document.addEventListener('click', this.clicked, true);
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
    return !!step && !this.emptyFound && !this.checking && (this.notFound || (!step.click && !step.waitFor));
  }

  /** What is missing, said instead of the step (« Vous n'avez pas encore de programme… »). */
  get emptyLines(): FenkoLine {
    const empty = this.emptyFound ? this.step?.empty : undefined;
    return empty ? fenkoLine(this.show.say(empty.text)) : [];
  }

  /** The guide that makes what is missing (« Créer un programme »), when this coach can follow it here. */
  get emptyGuide(): ShowMeGuide | null {
    const id = this.emptyFound ? this.step?.empty?.guide : undefined;
    const guide = id ? this.show.guide(id) : undefined;
    return guide && this.show.isAvailable(guide) ? guide : null;
  }

  startEmptyGuide(): void {
    const guide = this.emptyGuide;
    if (guide) void this.show.show(guide.id, null, this.tour?.source ?? 'list');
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
  onClick(event: MouseEvent): void {
    const step = this.step;
    const tour = this.tour;
    if (!tour || !step?.click || step.menu || this.checking) return;
    // The clicked element itself: the window it opens covers it a moment later (then it is no longer « shown »).
    const target = event.target as Node | null;
    const clicked = target instanceof Element ? target : target?.parentElement;
    if (!clicked?.closest(`[data-guide~="${step.target}"]`)) return;
    const key = this.key();
    // 2026-12-30: the click that saves (nothing but optional steps after it): « C'est fait ! » only once it worked.
    if (tour.steps.slice(tour.index + 1).every((s) => s.optional)) {
      this.check(key);
      return;
    }
    setTimeout(() => {
      if (this.key() === key) this.next();
    }, 250);
  }

  /**
   * After the click that saves: a new red message or field in error keeps the step (« Ça n'a pas marché… »), the coach
   * fixes it and clicks again; a green message, or a moment without the site's loader, goes on.
   */
  private check(key: string): void {
    const seen = (selector: string) => new Set(Array.from(document.querySelectorAll<HTMLElement>(selector)));
    const errorsBefore = seen(ERROR_SIGNS);
    const successBefore = seen(SUCCESS_SIGNS);
    const fresh = (selector: string, before: Set<HTMLElement>) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector)).some((el) => !before.has(el) && isShown(el));
    const started = performance.now();
    this.checking = true;
    this.failed = false;
    const look = () => {
      this.checkTimer = null;
      if (this.key() !== key) {
        this.checking = false;
        return;
      }
      const waited = performance.now() - started;
      if (fresh(ERROR_SIGNS, errorsBefore)) {
        this.zone.run(() => {
          this.checking = false;
          this.failed = true;
          this.show.missing(`failed:${this.step?.target ?? ''}`);
        });
        return;
      }
      const busy = !!document.querySelector('.loader-wrapper');
      if (fresh(SUCCESS_SIGNS, successBefore) || (waited > SAVED_MS && !busy) || waited > SAVE_MAX_MS) {
        this.zone.run(() => {
          this.checking = false;
          this.next();
        });
        return;
      }
      this.checkTimer = setTimeout(look, 150);
    };
    this.checkTimer = setTimeout(look, 250);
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
      this.emptyFound = false;
      this.checking = false;
      this.failed = false;
      if (this.checkTimer) clearTimeout(this.checkTimer);
      this.checkTimer = null;
      this.menuOpened = false;
      this.later = { index: -1, since: 0 };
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
      // 2026-12-30: the page shows its empty list where the button would be (no client, no program...).
      const empty = !found.length && step.empty ? this.shown(`[data-guide-empty~="${step.target}"]`) : [];
      if (this.emptyFound !== !!empty.length) {
        this.zone.run(() => {
          this.emptyFound = !!empty.length;
          if (this.emptyFound) this.show.missing(`empty:${step.target}`);
        });
      }
      if (found.length) {
        this.searchSince = performance.now(); // found: if it goes away, the waiting starts again
        this.place(found[0], step);
      } else if (empty.length) {
        this.searchSince = performance.now();
        this.place(empty[0], { ...step, click: false });
      } else {
        this.hide();
        if (step.menu && waited > MENU_MS && !this.menuOpened) {
          // The left menu is not on the screen (a phone): the page opens, the next step starts there.
          this.menuOpened = true;
          this.zone.run(() => void this.show.openPage(tour.guide));
        } else if (step.optional) {
          const skipTo = this.skipOptional(tour, waited);
          if (skipTo >= 0) {
            this.zone.run(() => this.show.goTo(skipTo));
            return;
          }
        } else if (!this.notFound && waited > PATIENCE_MS) {
          this.zone.run(() => {
            this.notFound = true;
            this.show.missing();
          });
        }
      }
      this.follow();
    });
  }

  /**
   * Where an optional step that is not on the screen leads, or -1 to wait: a later step that is there (through the
   * optional ones), the step after it at the end of the guide, or the next one after a long wait.
   */
  private skipOptional(tour: ShowMeTour, waited: number): number {
    let later = -1;
    for (let i = tour.index + 1; i < tour.steps.length; i++) {
      if (this.targets(tour.steps[i]).length) {
        later = i;
        break;
      }
      if (!tour.steps[i].optional) break;
    }
    const now = performance.now();
    if (later !== this.later.index) this.later = { index: later, since: now };
    if (later >= 0) return now - this.later.since > LATER_MS ? later : -1;
    const onlyOptionalAfter = tour.steps.slice(tour.index + 1).every((s) => s.optional);
    if ((onlyOptionalAfter && waited > OPTIONAL_MS) || waited > OPTIONAL_LONG_MS) return tour.index + 1;
    return -1;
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
    return Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((el) => isShown(el) && !behindWindow(el));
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
    // A button inside a window (invite a client, assign...): the bubble beside the window, not over what to fill in.
    const win = narrow || step.menu ? null : windowOf(target, vw, vh);
    const box = win?.getBoundingClientRect();
    if (box && box.right + gap + w + edge <= vw) {
      x = box.right + gap;
      y = r.top + r.height / 2 - h / 2;
    } else if (box && box.left - gap - w >= edge) {
      x = box.left - gap - w;
      y = r.top + r.height / 2 - h / 2;
    } else if (win) {
      // A window as wide as the screen (create a meal): where the bubble covers the fewest fields and buttons.
      const id = `${this.key()}|${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}|${w}x${h}|${vw}x${vh}`;
      const now = performance.now();
      if (this.spot.id !== id || now - this.spot.at > 400) {
        this.spot = { id, at: now, ...leastCovering(win, r, w, h, vw, vh) };
      }
      x = this.spot.x;
      y = this.spot.y;
    } else if (narrow) {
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
    document.removeEventListener('click', this.clicked, true);
    cancelAnimationFrame(this.frameId);
    if (this.checkTimer) clearTimeout(this.checkTimer);
  }
}

/**
 * The window (a dialog over the page) the button is in, or null (2026-12-29: the bubble covered the e-mail box's text
 * and the « Envoyer l'invitation » button). A window is the widest box under a layer fixed over the whole screen (its
 * dark backdrop), or a fixed box that says it is a dialog. A fixed bar (the left menu, a bar at the bottom) is none.
 */
export function windowAround(target: HTMLElement, vw: number, vh: number): DOMRect | null {
  return windowOf(target, vw, vh)?.getBoundingClientRect() ?? null;
}

/** The window itself (see windowAround). */
export function windowOf(target: HTMLElement, vw: number, vh: number): HTMLElement | null {
  let box: HTMLElement | null = null;
  for (let el = target.parentElement; el && el !== document.body; el = el.parentElement) {
    const r = el.getBoundingClientRect();
    const covers = r.width >= vw * 0.9 && r.height >= vh * 0.9;
    if (!covers && r.width > 0 && r.height > 0) box = el;
    if (getComputedStyle(el).position === 'fixed') {
      // A window that fills the screen (a small laptop) is the window itself.
      const dialog = covers || el.matches('[role="dialog"], [aria-modal="true"]');
      return dialog ? (box ?? el) : null;
    }
  }
  return null;
}

const FIELDS = 'input:not([type="hidden"]), textarea, select, [contenteditable="true"]';
const CONTROLS = `${FIELDS}, button, a[href], label, h1, h2, h3, h4, [role="button"], [role="radio"], [role="checkbox"], [role="switch"], [role="tab"]`;

/**
 * Where to put the bubble in a window with no room beside it (2026-12-29: « Créer un repas » covered the types of
 * meal): next to the framed button, else in a corner of the screen, at the spot that covers the fewest fields to fill
 * in (worth 3), buttons and titles (worth 1) of the window, never the framed button itself. A corner, far from the
 * button, counts as 1.5: next to the button, one button covered is better. Equal spots: the first.
 */
export function leastCovering(win: HTMLElement, target: DOMRect, w: number, h: number, vw: number, vh: number): { x: number; y: number } {
  const gap = 14;
  const edge = 12;
  const r = target;
  const middle = r.top + r.height / 2 - h / 2;
  // [x, y, far]: a corner of the screen is far from the button, worth more than covering one button (1.5).
  const spots = [
    [r.right - w, r.bottom + gap, 0], [r.left, r.bottom + gap, 0],
    [r.right + gap, middle, 0], [r.left - gap - w, middle, 0],
    [r.right - w, r.top - gap - h, 0], [r.left, r.top - gap - h, 0],
    [vw - w - edge, edge, 1.5], [vw - w - edge, vh - h - edge, 1.5], [edge, vh - h - edge, 1.5], [edge, edge, 1.5],
  ].map(([x, y, far]) => ({ x: Math.max(edge, Math.min(x, vw - w - edge)), y: Math.max(edge, Math.min(y, vh - h - edge)), far }));
  const controls = Array.from(win.querySelectorAll<HTMLElement>(CONTROLS))
    .filter((el) => !el.closest('app-show-me-tour'))
    .map((el) => ({ rect: el.getBoundingClientRect(), worth: el.matches(FIELDS) ? 3 : 1 }))
    .filter(({ rect }) => rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < vh);
  const meets = (x: number, y: number, o: { left: number; top: number; right: number; bottom: number }, pad = 0) =>
    x < o.right + pad && x + w > o.left - pad && y < o.bottom + pad && y + h > o.top - pad;
  let best: { x: number; y: number } = spots[0];
  let bestScore = Infinity;
  for (const spot of spots) {
    let score = (meets(spot.x, spot.y, r, 8) ? 1000 : 0) + spot.far;
    for (const c of controls) {
      const inTarget = c.rect.left >= r.left && c.rect.right <= r.right && c.rect.top >= r.top && c.rect.bottom <= r.bottom;
      if (!inTarget && meets(spot.x, spot.y, c.rect)) score += c.worth;
    }
    if (score < bestScore) {
      best = spot;
      bestScore = score;
    }
  }
  return { x: best.x, y: best.y };
}

/**
 * Behind a window (2026-12-29): a button of the page while a window is open over it is not on the screen for the guide
 * (the « Copier le lien » of the site under « Mon site en 5 minutes »). Only windows count (role="dialog"), not the
 * guide's own bubble nor what covers a button inside its own window.
 */
export function behindWindow(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return false;
  const hit = document.elementFromPoint(x, y);
  if (!hit || el.contains(hit) || hit.contains(el) || hit.closest('app-show-me-tour, app-show-me-panel')) return false;
  const layer = hit.closest('[role="dialog"], [aria-modal="true"]');
  return !!layer && !layer.contains(el);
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
