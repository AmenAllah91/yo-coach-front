import { Component, ElementRef, HostListener, NgZone, OnDestroy, effect, inject, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription, filter } from 'rxjs';
import type { ShowMeGuide } from './show-me.model';
import { ShowMeService } from './show-me.service';
import { behindWindow, isShown } from './show-me-tour.component';

/** How often the buttons of the page are looked for again (a list that loads, a window that opens). */
const LOOK_MS = 300;
/** Room kept at the bottom of the screen for the bar. */
const BAR_ROOM = 76;
/** The space around a button lit up on the page, and the gap between the button and its label. */
const PAD = 5;
const GAP = 10;

/** A place on the page where one or more guides of the page start, with the words of its label. */
interface Spot {
  key: string;
  text: string;
  guides: ShowMeGuide[];
  titles: string[];
}

/** A label put on the screen this frame (not to put another one on top of it). */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * « Sur cette page » (2026-12-30), redone on 2026-12-31 (« le coach ne voit rien, c'est ambigu »): « Montrer où cliquer
 * sur la page » darkens the page, lights up each button where a guide of the page starts, and puts on it a blue label
 * in words (« ▶ Inviter un client »). A click on a label starts its guide there; a button shared by several guides (the
 * row of a client) gets « 11 guides pour un client », whose click opens their list right there. A click on the dark
 * part, Escape or the cross gives the page back; a click on a lit button does what the button does. Nothing is clicked
 * for the coach; free, no AI. Also a light frame around the button of the guide under the mouse in the list.
 */
@Component({
  selector: 'app-show-me-spots',
  standalone: true,
  imports: [TranslateModule],
  template: `
    @if (show.hovered()) {
      <div class="sp-frame" aria-hidden="true"></div>
    }
    @if (show.spots()) {
      <svg class="sp-veil" aria-hidden="true"><path class="sp-veil-dark" fill-rule="evenodd" d="" (click)="close()"></path></svg>
      @for (spot of spots; track spot.key; let i = $index) {
        <div class="sp-ring" [attr.data-spot]="i" aria-hidden="true"></div>
        <div class="sp-spot" [attr.data-spot]="i" [class.sp-spot--open]="openKey === spot.key">
          <button type="button" class="sp-tag" (click)="open(spot)" [title]="spot.titles.join(' · ')"
                  [attr.aria-label]="spot.guides.length === 1 ? ('SHOW_ME.SPOT_LABEL' | translate: { title: spot.text }) : spot.text"
                  [attr.aria-expanded]="spot.guides.length > 1 ? openKey === spot.key : null">
            @if (spot.guides.length === 1) {
              <svg class="sp-tag-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>
            } @else {
              <svg class="sp-tag-icon" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
            }
            <span class="sp-tag-text">{{ spot.text }}</span>
            @if (spot.guides.length > 1) {
              <svg class="sp-tag-chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
            }
          </button>
          @if (openKey === spot.key) {
            <div class="sp-menu" role="menu">
              <p class="sp-menu-title">{{ 'SHOW_ME.SEARCH' | translate }}</p>
              @for (guide of spot.guides; track guide.id; let j = $index) {
                <button type="button" class="sp-menu-item" role="menuitem" (click)="start(guide)">
                  <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>
                  <span>{{ spot.titles[j] }}</span>
                </button>
              }
            </div>
          }
        </div>
      }
      <div class="sp-bar" role="status">
        <span class="sp-bar-text">{{ (spots.length ? 'SHOW_ME.SPOTS_TEXT' : 'SHOW_ME.SPOTS_NONE') | translate }}</span>
        <button type="button" class="sp-bar-link" (click)="backToList()">{{ 'SHOW_ME.SPOTS_LIST' | translate }}</button>
        <button type="button" class="sp-bar-close" (click)="close()" [attr.aria-label]="'SHOW_ME.CLOSE' | translate" [title]="'SHOW_ME.CLOSE' | translate">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
      </div>
    }
  `,
  styles: [`
    :host { display: contents; }
    .sp-frame {
      position: fixed;
      z-index: 44990;
      pointer-events: none;
      border: 2px solid #18aae8;
      border-radius: 12px;
      box-shadow: 0 0 0 4px rgba(24, 170, 232, 0.25);
      opacity: 0;
      transition: opacity 0.12s ease;
    }
    .sp-veil {
      position: fixed;
      inset: 0;
      z-index: 44989;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
    }
    /* The holes of the dark part let the clicks through to the lit buttons. */
    .sp-veil-dark { fill: rgba(4, 11, 22, 0.55); pointer-events: visiblePainted; cursor: pointer; }
    .sp-ring {
      position: fixed;
      z-index: 44990;
      left: -1000px;
      top: -1000px;
      pointer-events: none;
      border: 2px solid #18aae8;
      border-radius: 12px;
      box-shadow: 0 0 0 4px rgba(24, 170, 232, 0.3);
      animation: sp-glow 1.8s ease-in-out infinite;
    }
    @keyframes sp-glow {
      0%, 100% { box-shadow: 0 0 0 3px rgba(24, 170, 232, 0.35); }
      50% { box-shadow: 0 0 0 8px rgba(24, 170, 232, 0.12); }
    }
    .sp-spot {
      position: fixed;
      z-index: 44991;
      left: -1000px;
      top: -1000px;
      --sp-arrow: 24px;
    }
    .sp-spot--open { z-index: 44993; }
    .sp-tag {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      max-width: min(300px, calc(100vw - 16px));
      padding: 8px 14px 8px 12px;
      border: 0;
      border-radius: 10px;
      background: #18aae8;
      color: #fff;
      font: inherit;
      font-size: 14px;
      font-weight: 700;
      line-height: 1.25;
      text-align: start;
      cursor: pointer;
      box-shadow: 0 8px 24px rgba(4, 11, 22, 0.45);
    }
    .sp-tag:hover, .sp-tag:focus-visible, .sp-spot--open .sp-tag { background: #0a78ab; outline: none; }
    .sp-tag:focus-visible { box-shadow: 0 0 0 3px #fff, 0 8px 24px rgba(4, 11, 22, 0.45); }
    /* The point of the label, toward its button. */
    .sp-tag::before {
      content: '';
      position: absolute;
      left: calc(var(--sp-arrow) - 7px);
      width: 0;
      height: 0;
      border: 7px solid transparent;
    }
    .sp-spot[data-side='below'] .sp-tag::before { top: -14px; border-bottom-color: #18aae8; }
    .sp-spot[data-side='above'] .sp-tag::before { bottom: -14px; border-top-color: #18aae8; }
    .sp-spot[data-side='below'] .sp-tag:hover::before, .sp-spot--open[data-side='below'] .sp-tag::before { border-bottom-color: #0a78ab; }
    .sp-spot[data-side='above'] .sp-tag:hover::before, .sp-spot--open[data-side='above'] .sp-tag::before { border-top-color: #0a78ab; }
    .sp-tag-icon, .sp-tag-chevron { flex: none; }
    .sp-tag-text { overflow: hidden; text-overflow: ellipsis; }
    .sp-menu {
      position: absolute;
      left: 0;
      top: calc(100% + 8px);
      width: min(320px, calc(100vw - 16px));
      max-height: min(360px, 45vh);
      overflow-y: auto;
      padding: 6px;
      border: 1px solid rgba(120, 190, 255, 0.22);
      border-radius: 14px;
      background: #0b1220;
      color: #e8f2ff;
      box-shadow: 0 18px 48px rgba(4, 11, 22, 0.55);
    }
    .sp-spot[data-up='1'] .sp-menu { top: auto; bottom: calc(100% + 8px); }
    .sp-spot[data-end='1'] .sp-menu { left: auto; right: 0; }
    .sp-menu-title { margin: 4px 10px 6px; font-size: 12.5px; font-weight: 600; color: #8fa8c4; }
    .sp-menu-item {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 9px 10px;
      border: 0;
      border-radius: 9px;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 14px;
      line-height: 1.3;
      text-align: start;
      cursor: pointer;
    }
    .sp-menu-item svg { flex: none; color: #5cc6ff; }
    .sp-menu-item:hover, .sp-menu-item:focus-visible { background: rgba(92, 198, 255, 0.14); outline: none; }
    @media (prefers-reduced-motion: reduce) { .sp-ring { animation: none; } }
    .sp-bar {
      position: fixed;
      z-index: 44992;
      left: 50%;
      bottom: 20px;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 10px;
      width: max-content;
      max-width: calc(100vw - 24px);
      padding: 8px 8px 8px 16px;
      border: 1px solid rgba(120, 190, 255, 0.22);
      border-radius: 999px;
      background: #0b1220;
      color: #e8f2ff;
      font-size: 14px;
      box-shadow: 0 18px 48px rgba(4, 11, 22, 0.45);
    }
    .sp-bar-text { line-height: 1.35; }
    .sp-bar-link {
      flex: none;
      padding: 6px 12px;
      border: 1px solid rgba(120, 190, 255, 0.35);
      border-radius: 999px;
      background: transparent;
      color: #8fd6ff;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .sp-bar-link:hover, .sp-bar-link:focus-visible { background: rgba(92, 198, 255, 0.14); }
    .sp-bar-close {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: #e8f2ff;
      cursor: pointer;
    }
    .sp-bar-close:hover, .sp-bar-close:focus-visible { background: rgba(255, 255, 255, 0.1); }
    @media (max-width: 640px) {
      .sp-bar { border-radius: 16px; bottom: 12px; flex-wrap: wrap; }
    }
  `],
})
export class ShowMeSpotsComponent implements OnDestroy {
  readonly show = inject(ShowMeService);
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  spots: Spot[] = [];
  /** The spot whose list of guides is open (a button shared by several guides). */
  openKey: string | null = null;
  /** The button of each spot, in the order of `spots`. */
  private places: HTMLElement[] = [];
  /** The button framed for the guide under the mouse in the list. */
  private hoveredPlace: HTMLElement | null = null;
  private frameId = 0;
  private lookedAt = 0;
  /** The first lit button was brought on the screen once (a page scrolled down). */
  private scrolled = false;
  private readonly navigation: Subscription;
  /** A click on a lit button: the coach does it themself, the page comes back (capture: the windows stop their clicks). */
  private readonly pageClick = (event: MouseEvent): void => {
    const target = event.target as Node | null;
    if (!target || !this.show.spots() || this.host.nativeElement.contains(target)) return;
    if (this.places.some((place) => place.contains(target))) this.zone.run(() => this.close());
  };

  constructor() {
    effect(() => {
      const on = this.show.spots() || !!this.show.hovered();
      untracked(() => this.restart(on));
    });
    // Another page: its buttons are not these.
    this.navigation = this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      if (this.show.spots()) this.show.hideSpots();
    });
  }

  open(spot: Spot): void {
    if (spot.guides.length === 1) this.start(spot.guides[0]);
    else this.openKey = this.openKey === spot.key ? null : spot.key;
  }

  start(guide: ShowMeGuide): void {
    this.openKey = null;
    void this.show.show(guide.id, null, 'here');
  }

  backToList(): void {
    void this.show.openPanel();
  }

  close(): void {
    this.openKey = null;
    this.show.hideSpots();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.show.spots()) return;
    if (this.openKey) this.openKey = null;
    else this.close();
  }

  private restart(on: boolean): void {
    cancelAnimationFrame(this.frameId);
    this.lookedAt = 0;
    document.removeEventListener('click', this.pageClick, true);
    if (!this.show.spots()) {
      this.openKey = null;
      this.scrolled = false;
    }
    if (!on) {
      this.places = [];
      this.hoveredPlace = null;
      if (this.spots.length) this.spots = [];
      return;
    }
    if (this.show.spots()) document.addEventListener('click', this.pageClick, true);
    this.zone.runOutsideAngular(() => this.follow());
  }

  /** Every frame: the lit buttons and their labels follow their buttons (scroll, a list that moves). */
  private follow(): void {
    this.frameId = requestAnimationFrame(() => {
      const now = performance.now();
      if (now - this.lookedAt > LOOK_MS) {
        this.lookedAt = now;
        this.look();
      }
      this.placeSpots();
      this.placeFrame();
      if (this.show.spots() || this.show.hovered()) this.follow();
    });
  }

  /** Finds the buttons again: where each guide of the page starts, the guides sharing one button on one label. */
  private look(): void {
    if (this.show.spots()) {
      const guides = this.show.pageGuides();
      const byPlace = new Map<HTMLElement, ShowMeGuide[]>();
      for (const guide of guides) {
        const place = this.placeOf(guide);
        if (place) byPlace.set(place, [...(byPlace.get(place) ?? []), guide]);
      }
      const places = [...byPlace.keys()];
      const spots = places.map((place) => {
        const mine = byPlace.get(place) ?? [];
        const titles = mine.map((g) => this.show.say(g.title));
        return { key: mine.map((g) => g.id).join('|'), text: this.labelOf(mine, titles), guides: mine, titles };
      });
      const changed = spots.map((s) => s.key).join(',') !== this.spots.map((s) => s.key).join(',');
      this.places = places;
      if (changed) {
        this.zone.run(() => {
          this.spots = spots;
          if (this.openKey && !spots.some((s) => s.key === this.openKey)) this.openKey = null;
        });
      }
      if (!this.scrolled && places.length) {
        this.scrolled = true;
        const r = places[0].getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight - BAR_ROOM) places[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
    const hovered = this.show.guide(this.show.hovered());
    this.hoveredPlace = hovered ? this.placeOf(hovered) : null;
  }

  /** « Inviter un client »; for several guides on one button, « 11 guides pour un client ». */
  private labelOf(guides: ShowMeGuide[], titles: string[]): string {
    if (guides.length === 1) return titles[0];
    const key = guides.every((g) => g.clientTab) ? 'SHOW_ME.SPOT_MANY_CLIENT' : 'SHOW_ME.SPOT_MANY';
    return this.translate.instant(key, { count: guides.length });
  }

  /** The button on the screen where the guide starts from this page, if it is there. */
  private placeOf(guide: ShowMeGuide): HTMLElement | null {
    const target = this.show.firstTarget(guide);
    if (!target) return null;
    const selector = target.startsWith('menu:')
      ? `[data-guide~="${target}"], [data-guide~="menu-group:${target.slice('menu:'.length)}"]`
      : `[data-guide~="${target}"]`;
    return Array.from(document.querySelectorAll<HTMLElement>(selector)).find((el) => isShown(el) && !behindWindow(el)) ?? null;
  }

  /** The dark part with a hole on each button, a ring around it, and its label just under it (over it near the bottom). */
  private placeSpots(): void {
    if (!this.show.spots()) return;
    const root = this.host.nativeElement;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const labels = root.querySelectorAll<HTMLElement>('.sp-spot');
    const rings = root.querySelectorAll<HTMLElement>('.sp-ring');
    const taken: Box[] = [];
    const holes: string[] = [];
    labels.forEach((label, n) => {
      const ring = rings[n];
      const place = this.places[Number(label.dataset['spot'])];
      const r = place?.getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > vh || r.width === 0) {
        label.style.visibility = 'hidden';
        if (ring) ring.style.visibility = 'hidden';
        return;
      }
      const lit = { x: r.left - PAD, y: r.top - PAD, w: r.width + 2 * PAD, h: r.height + 2 * PAD };
      holes.push(roundedRect(lit, 12));
      if (ring) Object.assign(ring.style, { left: `${lit.x}px`, top: `${lit.y}px`, width: `${lit.w}px`, height: `${lit.h}px`, visibility: 'visible' });

      const tag = label.querySelector<HTMLElement>('.sp-tag');
      const w = tag?.offsetWidth || 160;
      const h = tag?.offsetHeight || 36;
      // A wide button (a row of a list): the label near its start; else centered under the button.
      const wide = r.width > 240;
      const aim = wide ? r.left + 32 : r.left + r.width / 2;
      const x = clamp(wide ? r.left + 16 : aim - w / 2, 8, vw - w - 8);
      let below = true;
      let y = lit.y + lit.h + GAP;
      if (y + h > vh - BAR_ROOM && lit.y - GAP - h >= 8) {
        below = false;
        y = lit.y - GAP - h;
      }
      for (const box of taken) {
        if (x < box.x + box.w + 6 && x + w + 6 > box.x && y < box.y + box.h + 6 && y + h + 6 > box.y) y = below ? box.y + box.h + 8 : box.y - h - 8;
      }
      taken.push({ x, y, w, h });
      Object.assign(label.style, { left: `${x}px`, top: `${y}px`, visibility: 'visible' });
      label.style.setProperty('--sp-arrow', `${clamp(aim - x, 16, w - 16)}px`);
      label.dataset['side'] = below ? 'below' : 'above';
      label.dataset['up'] = y > vh / 2 ? '1' : '0';
      label.dataset['end'] = x + 320 > vw - 8 ? '1' : '0';
    });
    root.querySelector('.sp-veil-dark')?.setAttribute('d', holes.length ? `M0 0H${vw}V${vh}H0Z${holes.join('')}` : '');
  }

  /** The guide under the mouse in the list: a light frame around its button, unless the list covers it. */
  private placeFrame(): void {
    const frame = this.host.nativeElement.querySelector<HTMLElement>('.sp-frame');
    if (!frame) return;
    const place = this.hoveredPlace;
    const r = place?.getBoundingClientRect();
    const panel = document.querySelector('app-show-me-panel .gp-panel')?.getBoundingClientRect();
    const covered = !!r && !!panel && r.left < panel.right && r.right > panel.left && r.top < panel.bottom && r.bottom > panel.top;
    if (!r || covered || r.bottom < 0 || r.top > window.innerHeight) {
      frame.style.opacity = '0';
      return;
    }
    const pad = 5;
    Object.assign(frame.style, {
      left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px`, opacity: '1',
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frameId);
    document.removeEventListener('click', this.pageClick, true);
    this.navigation.unsubscribe();
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)));
}

/** An SVG path of a rectangle with round corners (a hole in the dark part). */
function roundedRect(b: Box, radius: number): string {
  const r = Math.min(radius, b.w / 2, b.h / 2);
  const right = b.x + b.w;
  const bottom = b.y + b.h;
  return `M${b.x + r} ${b.y}H${right - r}A${r} ${r} 0 0 1 ${right} ${b.y + r}V${bottom - r}A${r} ${r} 0 0 1 ${right - r} ${bottom}`
    + `H${b.x + r}A${r} ${r} 0 0 1 ${b.x} ${bottom - r}V${b.y + r}A${r} ${r} 0 0 1 ${b.x + r} ${b.y}Z`;
}
