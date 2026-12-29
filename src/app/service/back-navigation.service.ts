import { Location } from '@angular/common';
import { Injectable, OnDestroy } from '@angular/core';
import { Event, NavigationEnd, NavigationStart, Router } from '@angular/router';
import { Subscription } from 'rxjs';

/** The service of this page, once the app has started (see goBackInApp). */
let current: BackNavigationService | null = null;

/**
 * « Retour » that never leaves YoCoach (Équipe 2026-12-29). `history.back()` left the site when the page was the first
 * one of the visit: opened from an e-mail, a notification or a bookmark, or after a reload. The router's navigations
 * are followed from the start of the app: how many pages of this visit are behind the one shown. « Retour » goes back
 * only when there is one; otherwise it opens the page the caller gives (the list the page belongs to, else the home).
 *
 * A page replaced in place (replaceUrl, same address) adds nothing behind; back / forward in the browser lands on a
 * page whose depth is known by its navigation id, unknown (0) for a page of before a reload.
 */
@Injectable({ providedIn: 'root' })
export class BackNavigationService implements OnDestroy {
  /** Pages of this visit behind the one shown (0: the first page of the visit). */
  private depth = 0;
  /** Depth of each page shown, by the router's navigation id (kept in history.state as navigationId). */
  private readonly depths = new Map<number, number>();
  /** How each navigation started: back / forward of the browser, and the page it comes back to. */
  private readonly starts = new Map<number, { popstate: boolean; restoredId: number | null }>();
  private shownUrl: string | null = null;
  private readonly subscription: Subscription;

  constructor(private router: Router, private location: Location) {
    current = this;
    this.subscription = router.events.subscribe((event) => this.follow(event));
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
    if (current === this) current = null;
  }

  /** True when the page before this one, in the tab's history, is a page of this visit. */
  get canGoBack(): boolean {
    return this.depth > 0;
  }

  /** The page before when it is a page of this visit; otherwise [fallback] (an address of the app, '/' = home). */
  back(fallback: string = '/'): void {
    if (this.canGoBack) {
      this.location.back();
      return;
    }
    void this.router.navigateByUrl(fallback || '/');
  }

  private follow(event: Event): void {
    if (event instanceof NavigationStart) {
      this.starts.set(event.id, {
        popstate: event.navigationTrigger === 'popstate' || event.navigationTrigger === 'hashchange',
        restoredId: event.restoredState?.navigationId ?? null,
      });
      return;
    }
    if (!(event instanceof NavigationEnd)) return;
    const start = this.starts.get(event.id);
    this.starts.clear();
    let depth: number;
    if (this.shownUrl === null) {
      depth = 0; // the first page of the visit (opened from outside, or the page reloaded)
    } else if (start?.popstate) {
      depth = start.restoredId !== null ? this.depths.get(start.restoredId) ?? 0 : 0;
    } else {
      const extras = this.router.getCurrentNavigation()?.extras ?? this.router.lastSuccessfulNavigation?.extras;
      const replaced = !!extras?.replaceUrl || !!extras?.skipLocationChange || event.urlAfterRedirects === this.shownUrl;
      depth = replaced ? this.depth : this.depth + 1;
    }
    this.depth = depth;
    this.depths.set(event.id, depth);
    this.shownUrl = event.urlAfterRedirects;
  }
}

/**
 * « Retour » for any page, without injecting anything: the page before when it is a page of this visit, otherwise
 * [fallback]. Before the app has started (tests that build a page by hand), the browser goes back as before.
 */
export function goBackInApp(fallback: string = '/'): void {
  if (current) current.back(fallback);
  else window.history.back();
}

/** True when « Retour » would stay on a page of this visit (false before the app has started). */
export function canGoBackInApp(): boolean {
  return !!current?.canGoBack;
}
