import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '@config/auth.service';

export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const roles = await auth.extractRoles();
  if (roles.includes('ROLE_ADMIN') || roles.includes('ROLE_SUPER_ADMIN')) return true;
  return router.createUrlTree([roles.includes('ROLE_COACH') ? '/coach-dashboard'
    : roles.includes('ROLE_CLIENT') ? '/client-dashboard' : '/landing-page']);
};

export const coachDiagnosticsGuard: CanActivateFn = async () => {
  const auth=inject(AuthService);const router=inject(Router);const roles=await auth.extractRoles();
  return roles.some(role=>['ROLE_ADMIN','ROLE_SUPER_ADMIN','ROLE_SUPPORT','ROLE_FINANCE'].includes(role)) ? true : router.createUrlTree(['/landing-page']);
};

/**
 * 2026-12-14: a page of the administration open to administrators and to some team roles (Support, Finance).
 * Example: staffGuard('ROLE_FINANCE') for the payments.
 */
export const staffGuard = (...extra: string[]): CanActivateFn => async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const roles = await auth.extractRoles();
  if (roles.some(role => ['ROLE_ADMIN', 'ROLE_SUPER_ADMIN', ...extra].includes(role))) return true;
  return router.createUrlTree([roles.includes('ROLE_COACH') ? '/coach-dashboard'
    : roles.includes('ROLE_CLIENT') ? '/client-dashboard' : '/landing-page']);
};
