import { Component, ElementRef, HostListener, NgZone, OnDestroy, effect, inject, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription, filter } from 'rxjs';
import type { ShowMeGuide } from './show-me.model';
import { numbersLabel } from './show-me.rules';
import { ShowMeService } from './show-me.service';
import { behindWindow, isShown } from './show-me-tour.component';

/** How often the buttons of the page are looked for again (a list that loads, a window that opens). */
const LOOK_MS = 300;

/** A dot on the page: the button where one or more guides of the page start, with their numbers in the list. */
interface Spot {
  key: string;
  label: string;
  title: string;
  guides: ShowMeGuide[];
}

/**
 * « Sur cette page » (2026-12-30): over the page, a numbered dot on each button where a guide of the page starts
 * (« Voir sur la page » in the list of guides), and a light frame around the button of the guide under the mouse in the
 * list. A click on a dot starts its guide there; a button shared by several guides (the row of a client) opens the list.
 * Nothing is clicked for the coach; free, no AI.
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
      @for (spot of spots; track spot.key; let i = $index) {
        <button type="button" class="sp-dot" [attr.data-spot]="i" [title]="spot.title"
                [attr.aria-label]="'SHOW_ME.SPOT_LABEL' | translate: { number: spot.label, title: spot.title }"
                (click)="open(spot)">{{ spot.label }}</button>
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
    .sp-dot {
      position: fixed;
      z-index: 44991;
      left: -100px;
      top: -100px;
      min-width: 24px;
      height: 24px;
      padding: 0 6px;
      border: 2px solid #fff;
      border-radius: 999px;
      background: #18aae8;
      color: #fff;
      font: inherit;
      font-size: 12px;
      font-weight: 700;
      line-height: 20px;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(4, 11, 22, 0.3);
      animation: sp-pulse 1.6s ease-in-out infinite;
    }
    .sp-dot:hover, .sp-dot:focus-visible { background: #0a78ab; outline: none; }
    .sp-dot:focus-visible { box-shadow: 0 0 0 3px #5cc6ff; }
    @keyframes sp-pulse {
      0%, 100% { box-shadow: 0 4px 12px rgba(4, 11, 22, 0.3), 0 0 0 0 rgba(24, 170, 232, 0.45); }
      50% { box-shadow: 0 4px 12px rgba(4, 11, 22, 0.3), 0 0 0 7px rgba(24, 170, 232, 0); }
    }
    @media (prefers-reduced-motion: reduce) { .sp-dot { animation: none; } }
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

  spots: Spot[] = [];
  /** The button of each dot, in the order of `spots`. */
  private places: HTMLElement[] = [];
  /** The button framed for the guide under the mouse in the list. */
  private hoveredPlace: HTMLElement | null = null;
  private frameId = 0;
  private lookedAt = 0;
  private readonly navigation: Subscription;

  constructor() {
    effect(() => {
      const on = this.show.spots() || !!this.show.hovered();
      untracked(() => this.restart(on));
    });
    // Another page: its dots are not these.
    this.navigation = this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      if (this.show.spots()) this.show.hideSpots();
    });
  }

  open(spot: Spot): void {
    if (spot.guides.length === 1) void this.show.show(spot.guides[0].id, null, 'here');
    else void this.show.openPanel();
  }

  backToList(): void {
    void this.show.openPanel();
  }

  close(): void {
    this.show.hideSpots();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.show.spots()) this.close();
  }

  private restart(on: boolean): void {
    cancelAnimationFrame(this.frameId);
    this.lookedAt = 0;
    if (!on) {
      this.places = [];
      this.hoveredPlace = null;
      if (this.spots.length) this.spots = [];
      return;
    }
    this.zone.runOutsideAngular(() => this.follow());
  }

  /** Every frame: the dots and the frame follow their buttons (scroll, a list that moves). */
  private follow(): void {
    this.frameId = requestAnimationFrame(() => {
      const now = performance.now();
      if (now - this.lookedAt > LOOK_MS) {
        this.lookedAt = now;
        this.look();
      }
      this.placeDots();
      this.placeFrame();
      if (this.show.spots() || this.show.hovered()) this.follow();
    });
  }

  /** Finds the buttons again: where each guide of the page starts, the guides sharing one button on one dot. */
  private look(): void {
    if (this.show.spots()) {
      const guides = this.show.pageGuides();
      const byPlace = new Map<HTMLElement, number[]>();
      guides.forEach((guide, i) => {
        const place = this.placeOf(guide);
        if (place) byPlace.set(place, [...(byPlace.get(place) ?? []), i]);
      });
      const places = [...byPlace.keys()];
      const spots = places.map((place) => {
        const indexes = byPlace.get(place) ?? [];
        const mine = indexes.map((i) => guides[i]);
        return {
          key: `${indexes.join('-')}`,
          label: numbersLabel(indexes.map((i) => i + 1)),
          title: mine.map((g) => this.show.say(g.title)).join(' · '),
          guides: mine,
        };
      });
      const changed = spots.map((s) => s.key).join('|') !== this.spots.map((s) => s.key).join('|');
      this.places = places;
      if (changed) this.zone.run(() => (this.spots = spots));
    }
    const hovered = this.show.guide(this.show.hovered());
    this.hoveredPlace = hovered ? this.placeOf(hovered) : null;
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

  private placeDots(): void {
    if (!this.show.spots()) return;
    const dots = this.host.nativeElement.querySelectorAll<HTMLElement>('.sp-dot');
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    dots.forEach((dot) => {
      const place = this.places[Number(dot.dataset['spot'])];
      if (!place) return;
      const r = place.getBoundingClientRect();
      const w = dot.offsetWidth || 24;
      // A wide button (a row of a list): the dot on its left end, else on its top right corner.
      const x = r.width > 240 ? r.left + 6 : r.right - w + 8;
      const y = r.top - 10;
      const out = r.bottom < 0 || r.top > vh;
      Object.assign(dot.style, {
        left: `${Math.max(4, Math.min(x, vw - w - 4))}px`,
        top: `${Math.max(4, Math.min(y, vh - 28))}px`,
        visibility: out ? 'hidden' : 'visible',
      });
    });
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
    this.navigation.unsubscribe();
  }
}
