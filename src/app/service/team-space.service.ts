import { Injectable, computed, signal } from '@angular/core';

/** Team of coaches (TEAM-10, 2026-11-29). */
/** PHOTOS (2026-12-24): the progress pictures, apart from TRACKING (check-ins, tasks, measurements). */
export type TeamModule = 'TRAINING' | 'NUTRITION' | 'TRACKING' | 'CHAT' | 'NOTES' | 'PHOTOS';
export type TeamLevel = 'NONE' | 'READ' | 'EDIT';
export type TeamScope = 'ALL' | 'ASSIGNED';

export interface TeamSpace {
  ownerId: string;
  ownerName: string | null;
  scope: TeamScope;
  permissions: Partial<Record<TeamModule, TeamLevel>>;
  /** « Peut modifier la bibliothèque » (2026-12-24); absent from an older server. */
  libraryEdit?: boolean;
}

/** GET /api/team/me: the account's own space (a coach) and the teams it works in. */
export interface TeamMe {
  ownSpace: boolean;
  teams: TeamSpace[];
}

/**
 * Level of a module in a set of permissions. A team read before PHOTOS existed (server not updated yet, or kept in the
 * browser) has no PHOTOS: it follows TRACKING, as the server does for the members it moves to PHOTOS.
 */
export function moduleLevel(permissions: Partial<Record<TeamModule, TeamLevel>> | null | undefined,
                            module: TeamModule): TeamLevel {
  const level = permissions?.[module];
  if (level) return level;
  return module === 'PHOTOS' ? permissions?.TRACKING ?? 'NONE' : 'NONE';
}

const OWNER_KEY = 'yc.teamOwnerId';
const ME_KEY = 'yc.teamMe';
/** Roles never carried into a head coach's space (same list as the server's TeamAccessFilter). */
const DROPPED_ROLES = ['ROLE_ADMIN', 'ROLE_SUPER_ADMIN', 'ROLE_SUPPORT', 'ROLE_FINANCE', 'ROLE_CLIENT', 'ROLE_GYM_ADMIN'];

/**
 * The space the app works in: the account's own, or the team of a head coach. In a team space every request carries
 * `X-Team-Owner` (AuthInterceptor), and AuthService answers with the head coach's id and coach roles, as the server
 * does with its derived token: the screens then work unchanged on the head coach's clients. No HttpClient here, so
 * AuthService and the interceptor can read it (the calls are in TeamApiService).
 */
@Injectable({ providedIn: 'root' })
export class TeamSpaceService {
  /** Head coach whose space is open; null = own space. Kept between visits. */
  readonly ownerId = signal<string | null>(TeamSpaceService.storedOwnerId());
  readonly me = signal<TeamMe | null>(TeamSpaceService.storedMe());
  readonly active = computed(() => this.me()?.teams.find((team) => team.ownerId === this.ownerId()) ?? null);
  /** More than one space: the header shows the selector. */
  readonly hasChoice = computed(() => {
    const me = this.me();
    return !!me && (me.ownSpace ? 1 : 0) + me.teams.length > 1;
  });
  /** /api/team/me already read during this visit. */
  loaded = false;

  isTeamSpace(): boolean {
    return !!this.ownerId();
  }

  /** Level of a module in the open space: everything in one's own space. */
  level(module: TeamModule): TeamLevel {
    if (!this.isTeamSpace()) return 'EDIT';
    return moduleLevel(this.active()?.permissions, module);
  }

  canRead(module: TeamModule): boolean {
    return this.level(module) !== 'NONE';
  }

  canEdit(module: TeamModule): boolean {
    return this.level(module) === 'EDIT';
  }

  setMe(me: TeamMe): void {
    this.loaded = true;
    this.me.set(me);
    try {
      localStorage.setItem(ME_KEY, JSON.stringify(me));
    } catch {
      /* private mode: kept in memory only */
    }
  }

  /** Opens a space. The whole app loads again, so nothing read in the other space stays in memory. */
  open(ownerId: string | null, path = '/clients'): void {
    try {
      if (ownerId) localStorage.setItem(OWNER_KEY, ownerId);
      else localStorage.removeItem(OWNER_KEY);
    } catch {
      /* ignore */
    }
    window.location.assign(path);
  }

  /** Sign-out: the next account starts in its own space. */
  static clear(): void {
    try {
      localStorage.removeItem(OWNER_KEY);
      localStorage.removeItem(ME_KEY);
    } catch {
      /* ignore */
    }
  }

  static storedOwnerId(): string | null {
    try {
      const value = localStorage.getItem(OWNER_KEY);
      return value && value.trim() ? value.trim() : null;
    } catch {
      return null;
    }
  }

  private static storedMe(): TeamMe | null {
    try {
      const raw = localStorage.getItem(ME_KEY);
      return raw ? (JSON.parse(raw) as TeamMe) : null;
    } catch {
      return null;
    }
  }

  /** Roles the app works with: in a team space, those of a coach (never admin or client). */
  static effectiveRoles(roles: string[]): string[] {
    if (!TeamSpaceService.storedOwnerId()) return roles;
    const kept = roles.filter((role) => !DROPPED_ROLES.includes(role));
    return Array.from(new Set([...kept, 'ROLE_COACH', 'ROLE_COACH_ASSISTANT']));
  }
}
