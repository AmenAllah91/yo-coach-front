import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@config/auth.service';
import { TeamApiService } from '../../service/team-api.service';
import { TeamModule, TeamSpaceService } from '../../service/team-space.service';

/**
 * Team of coaches (TEAM-10): once per visit, checks the space the app opens in. An assistant without a coach account
 * of his own always works in a team: the first one is opened. A space that is no longer offered (removed, suspended)
 * is left. Ordinary coaches and clients pass without any call.
 */
export const teamSpaceGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const space = inject(TeamSpaceService);
  const api = inject(TeamApiService);
  const router = inject(Router);
  if (space.loaded) return true;
  const assistant = (await auth.realRoles()).includes('ROLE_COACH_ASSISTANT');
  const stored = space.ownerId();
  if (!assistant && !stored) return true;
  let me;
  try {
    me = await firstValueFrom(api.me());
  } catch {
    return true; // no network: the server still refuses what is not allowed
  }
  space.setMe(me);
  if (stored && !me.teams.some((team) => team.ownerId === stored)) {
    if (me.ownSpace || me.teams.length) {
      space.open(me.ownSpace ? null : me.teams[0].ownerId, '/');
      return false;
    }
    TeamSpaceService.clear();
    return router.createUrlTree(['/team/none']);
  }
  if (!stored && !me.ownSpace) {
    if (me.teams.length) {
      space.open(me.teams[0].ownerId, '/clients');
      return false;
    }
    return router.createUrlTree(['/team/none']);
  }
  return true;
};

/**
 * Pages of the head coach himself (plan, website, settings, team…): never in a team space. « /payments » (his clients'
 * payments, audit équipe 2026-12-28): its menu entry was hidden, the address still opened a page the server refuses.
 */
const OWNER_ONLY = ['/team', '/subscription', '/billing', '/payment', '/payments', '/referral', '/websites', '/grow',
  '/configuration', '/theme', '/coach-onboarding', '/coach-welcome'];

/** Pages of each module (TEAM-10): closed to an assistant whose level for it is « None ». */
const MODULE_PAGES: [string, TeamModule][] = [
  ['/workout', 'TRAINING'], ['/clients/client-workouts', 'TRAINING'], ['/clients/create-workout', 'TRAINING'],
  ['/nutrition', 'NUTRITION'], ['/macro-plan', 'NUTRITION'], ['/macro-day', 'NUTRITION'], ['/full-plan', 'NUTRITION'],
  ['/clients/client-nutrition', 'NUTRITION'], ['/clients/create-macro-plan', 'NUTRITION'],
  ['/clients/create-macro-plan-total-day', 'NUTRITION'], ['/clients/create-full-plan', 'NUTRITION'],
  ['/forms', 'TRACKING'], ['/tasks', 'TRACKING'], ['/progress-pictures', 'PHOTOS'], ['/body-measurements', 'TRACKING'],
  ['/chat', 'CHAT'],
];

/**
 * Pages of several modules (calendar check 2026-12-25): the calendar shows workouts and nutrition; it opens with either,
 * and shows only the granted kinds. Before, it had no module: every assistant got it, and only an error with Nutrition alone.
 */
const EITHER_MODULE_PAGES: [string, TeamModule[]][] = [['/calendar', ['TRAINING', 'NUTRITION']]];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + '/');

/** The modules of a page: one, several of which any opens it (the calendar), none = not a module page. */
export function teamModulesOfUrl(url: string): TeamModule[] {
  const path = '/' + url.split(/[?#]/)[0].replace(/^\/+/, '');
  const one = MODULE_PAGES.find(([prefix]) => under(path, prefix))?.[1];
  if (one) return [one];
  return EITHER_MODULE_PAGES.find(([prefix]) => under(path, prefix))?.[1] ?? [];
}

/** A page opens in a team space: not the head coach's own, and its module granted (the sidebar offers the same pages). */
export function teamPageOpen(url: string, canRead: (module: TeamModule) => boolean): boolean {
  const path = '/' + url.split(/[?#]/)[0].replace(/^\/+/, '');
  if (OWNER_ONLY.some((prefix) => under(path, prefix))) return false;
  const modules = teamModulesOfUrl(path);
  return !modules.length || modules.some(canRead);
}

/**
 * « Mon compte » (audit équipe 2026-12-28): the assistant's own account while he works in a head coach's space. In
 * one's own space the account is in Réglages: the page sends there.
 */
export const teamAccountGuard: CanActivateFn = () =>
  TeamSpaceService.storedOwnerId() ? true : inject(Router).createUrlTree(['/configuration']);

export const ownerOnlyChildGuard: CanActivateChildFn = (_route, state) => {
  if (!TeamSpaceService.storedOwnerId()) return true;
  const teamSpace = inject(TeamSpaceService);
  const router = inject(Router);
  return teamPageOpen(state.url, (module) => teamSpace.canRead(module)) ? true : router.createUrlTree(['/clients']);
};
