import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { Observable, of } from 'rxjs';
import { isPublicCoachHostname } from './public-coach-host';

/** Public pages a visitor opens first (invitation, plans, sign-up, landing pages). */
const PUBLIC_ENTRY_PAGES = ['/invitation', '/plans-landing', '/register', '/landing-page', '/yosoft-landing-page'];

export function isPublicEntryPage(path: string, host: string = window.location.hostname): boolean {
  if (isPublicCoachHostname(host)) return true;
  const clean = path.split('?')[0].replace(/\/+$/, '');
  // Pages of a coach's visitors (2026-12-24): the public site, the contact form and its terms need none of the
  // coach's screens (about 80 pieces were downloaded for nothing).
  return PUBLIC_ENTRY_PAGES.includes(clean) || clean === '/site' || clean.startsWith('/contact/') || clean.startsWith('/terms');
}

/**
 * The screens of the app downloaded in advance, except on the public pages (2026-12-24). On a coach's public site about
 * 80 pieces (programs, clients…) were downloaded at once, while the visitor only needs that page. Once signed in,
 * every screen is downloaded in advance as before (PreloadAllModules).
 */
@Injectable({ providedIn: 'root' })
export class PublicPagesPreloading implements PreloadingStrategy {
  preload(_route: Route, load: () => Observable<unknown>): Observable<unknown> {
    return isPublicEntryPage(window.location.pathname) ? of(null) : load();
  }
}
