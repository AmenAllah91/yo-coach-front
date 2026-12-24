import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { FeatureSwitchCode, FeatureSwitchService } from 'app/service/feature-switch.service';

/**
 * Feature switches (2026-12-11): a page opened by its address while the admin turned its feature off goes to the
 * dashboard (the menu no longer shows it). Waits for the first answer of the server; no answer = open, as before.
 */
export function featureOnGuard(code: FeatureSwitchCode, fallback = '/coach-dashboard'): CanActivateFn {
  return async () => {
    const switches = inject(FeatureSwitchService);
    const router = inject(Router);
    await switches.whenLoaded();
    return switches.isOn(code) ? true : router.createUrlTree([fallback]);
  };
}
