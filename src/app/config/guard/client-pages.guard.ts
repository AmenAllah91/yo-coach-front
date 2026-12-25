import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { AuthService } from '@config/auth.service';

/**
 * 2026-12-25: roles that open the coach's pages today. An account holding one of them keeps every page it had: a coach
 * who is also a client, an administrator who is also a client, an assistant in a team, Support, Finance.
 */
const COACH_SIDE_ROLES = ['ROLE_COACH', 'ROLE_COACH_ASSISTANT', 'ROLE_ADMIN', 'ROLE_SUPER_ADMIN', 'ROLE_SUPPORT',
  'ROLE_FINANCE', 'ROLE_GYM_ADMIN'];

/** An account that is a client and nothing else. */
export function isClientOnly(roles: string[]): boolean {
  return roles.includes('ROLE_CLIENT') && !roles.some((role) => COACH_SIDE_ROLES.includes(role));
}

/** Pages of the coach and of the administration (the start of their route path): the server refuses them to a client. */
const COACH_PAGES = ['team', 'admin', 'users', 'coach-dashboard', 'clients', 'calendar', 'workout', 'nutrition',
  'full-plan', 'macro-plan', 'macro-day', 'forms', 'grow', 'websites', 'payments', 'referral', 'billing', 'payment',
  'subscription/keep-clients', 'theme', 'coach-welcome'];

/** The client's own pages whose path starts like a coach page. */
const CLIENT_PAGES = ['clients/client-workouts', 'clients/client-nutrition'];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + '/');

/** A route path (`clients/profil-client/:id`, `workout/:idClient/:id/:day`…) that only the coach side opens. */
export function isCoachPage(path: string | null | undefined): boolean {
  const clean = (path ?? '').replace(/^\/+/, '');
  if (CLIENT_PAGES.some((prefix) => under(clean, prefix))) return false;
  return COACH_PAGES.some((prefix) => under(clean, prefix));
}

/** A client who opens a coach or administration page goes to their own home (it showed empty, in error). */
async function clientPageCheck(route: ActivatedRouteSnapshot | null | undefined, auth: AuthService, router: Router) {
  if (!isCoachPage(route?.routeConfig?.path)) return true;
  return isClientOnly(await auth.extractRoles()) ? router.createUrlTree(['/client-dashboard']) : true;
}

/** On the layout: each of its pages (the « day » panel included) is checked by its own route path. */
export const clientPagesChildGuard: CanActivateChildFn = (childRoute) =>
  clientPageCheck(childRoute, inject(AuthService), inject(Router));

/** On a coach page outside the layout (the welcome after the coach onboarding). */
export const coachPageGuard: CanActivateFn = (route) =>
  clientPageCheck(route, inject(AuthService), inject(Router));
