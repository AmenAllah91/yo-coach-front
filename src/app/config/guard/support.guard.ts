import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SupportService } from 'app/service/support.service';

/**
 * « /support » (2027-01-02), the link of the e-mail « L'équipe YoCoach vous a répondu »: opens the support window.
 * From a page of the site, the coach stays on it; opened from the e-mail, the site starts on the home page.
 */
export const openSupportGuard: CanActivateFn = () => {
  const router = inject(Router);
  inject(SupportService).open();
  return router.navigated ? false : router.createUrlTree(['/']);
};
