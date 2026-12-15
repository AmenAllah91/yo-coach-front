import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { Observable, of } from 'rxjs';

/** Public pages a visitor opens first (invitation, plans, sign-up, landing pages). */
const PUBLIC_ENTRY_PAGES = ['/invitation', '/plans-landing', '/register', '/landing-page', '/yosoft-landing-page'];

export function isPublicEntryPage(path: string): boolean {
  return PUBLIC_ENTRY_PAGES.includes(path.split('?')[0].replace(/\/+$/, ''));
}

/**
 * The screens of the app downloaded in advance, except on the public pages (2026-12-15). On the invitation page about
 * 70 pieces (programs, clients…) were downloaded at once, while the visitor only needs that page. Once signed in,
 * every screen is downloaded in advance as before (PreloadAllModules).
 */
@Injectable({ providedIn: 'root' })
export class PublicPagesPreloading implements PreloadingStrategy {
  preload(_route: Route, load: () => Observable<unknown>): Observable<unknown> {
    return isPublicEntryPage(window.location.pathname) ? of(null) : load();
  }
}
