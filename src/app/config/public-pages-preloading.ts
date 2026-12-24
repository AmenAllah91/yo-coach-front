import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { Observable, of } from 'rxjs';
import { isPublicCoachHostname } from './public-coach-host';

/** Public pages a visitor opens first (invitation, plans, sign-up, landing pages). */
const PUBLIC_ENTRY_PAGES = ['/invitation', '/plans-landing', '/register', '/landing-page', '/yosoft-landing-page'];

/**
 * Pages opened by a coach's visitors, never by the coach (2026-12-24): contact form, offer and payment links, terms,
 * website. The contact form downloaded about 80 coach screens while the visitor only fills in the form.
 */
const VISITOR_PAGE_PREFIXES = ['/contact', '/buy', '/pay', '/terms', '/site'];

export function isPublicEntryPage(path: string): boolean {
  const page = path.split('?')[0].replace(/\/+$/, '');
  return PUBLIC_ENTRY_PAGES.includes(page) || VISITOR_PAGE_PREFIXES.some((prefix) => page === prefix || page.startsWith(prefix + '/'));
}

/**
 * The screens of the app downloaded in advance, except on the public pages (2026-12-15). On the invitation page about
 * 70 pieces (programs, clients…) were downloaded at once, while the visitor only needs that page. Once signed in,
 * every screen is downloaded in advance as before (PreloadAllModules).
 */
@Injectable({ providedIn: 'root' })
export class PublicPagesPreloading implements PreloadingStrategy {
  preload(_route: Route, load: () => Observable<unknown>): Observable<unknown> {
    const visitorPage = isPublicEntryPage(window.location.pathname) || isPublicCoachHostname(window.location.hostname);
    return visitorPage ? of(null) : load();
  }
}
