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
/**
 * The space of THIS tab, read once when the page loads (audit équipe 2026-12-24): the browser keeps one choice for
 * every tab, so a space opened in another tab must not move the calls of this one into it. undefined = not read yet.
 */
let tabOwnerId: string | null | undefined;
/**
 * Équipe 2026-12-29: what this tab keeps of ONE space (sessionStorage survives the reload that opens another space):
 * the lists read earlier (nutrition plans), the place in the calendar. Forgotten when the tab works in another space,
 * so that a page never shows the previous space's data, even for a moment. TAB_SPACE_KEY: the space they belong to.
 */
const TAB_SPACE_KEY = 'yc.tabSpace';
export const SPACE_SESSION_PREFIXES = ['yo-coach:nutrition-plans:', 'yo-coach.calendar-place'];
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
  /**
   * Équipe 2026-12-29: the signed-in person's name after a change in « Mon compte » (null until then). The menu shows
   * it at once; the sign-in token keeps the old name until it is renewed.
   */
  readonly accountName = signal<string | null>(null);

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

  /**
   * Opens a space. The whole app loads again, so nothing read in the other space stays in memory; what the tab keeps
   * of the other space goes too (forgetOtherSpaceData), and the settings kept in the browser are per space
   * (CoachSettingsService).
   */
  open(ownerId: string | null, path = '/clients'): void {
    tabOwnerId = ownerId;
    try {
      if (ownerId) localStorage.setItem(OWNER_KEY, ownerId);
      else localStorage.removeItem(OWNER_KEY);
    } catch {
      /* ignore */
    }
    TeamSpaceService.forgetOtherSpaceData(ownerId);
    // Équipe 2026-12-29: « Précédent » of the browser may bring this page back as it was (back-forward cache), with
    // the other space's data on screen: it loads again instead, in the space now chosen.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) window.location.reload();
    }, { once: true });
    window.location.assign(path);
  }

  /** What this tab keeps of another space (see SPACE_SESSION_PREFIXES) is forgotten; nothing when it is the same space. */
  static forgetOtherSpaceData(ownerId: string | null): void {
    try {
      const space = ownerId ?? '';
      if (sessionStorage.getItem(TAB_SPACE_KEY) === space) return;
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);
        if (key && SPACE_SESSION_PREFIXES.some((prefix) => key.startsWith(prefix))) sessionStorage.removeItem(key);
      }
      sessionStorage.setItem(TAB_SPACE_KEY, space);
    } catch {
      /* storage unavailable: nothing kept */
    }
  }

  /** Sign-out: the next account starts in its own space. */
  static clear(): void {
    tabOwnerId = null;
    try {
      localStorage.removeItem(OWNER_KEY);
      localStorage.removeItem(ME_KEY);
    } catch {
      /* ignore */
    }
  }

  /** The space of this tab (see tabOwnerId): the one kept in the browser when the page loaded, or opened since. */
  static storedOwnerId(): string | null {
    if (tabOwnerId === undefined) {
      tabOwnerId = TeamSpaceService.readStoredOwnerId();
      // The space may have been changed by another tab since this one kept its data (one choice per browser).
      TeamSpaceService.forgetOtherSpaceData(tabOwnerId);
    }
    return tabOwnerId;
  }

  /** Tests only: forget the space read by this tab, as a new page load would. */
  static resetTabForTests(): void {
    tabOwnerId = undefined;
  }

  private static readStoredOwnerId(): string | null {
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

  /**
   * Level check for code that cannot inject the service (plain classes such as the nutrition draft): same answer as
   * {@link canEdit}, from what this tab and the browser keep.
   */
  static storedCanEdit(module: TeamModule): boolean {
    const owner = TeamSpaceService.storedOwnerId();
    if (!owner) return true;
    const team = TeamSpaceService.storedMe()?.teams.find((t) => t.ownerId === owner);
    return moduleLevel(team?.permissions, module) === 'EDIT';
  }

  /** Roles the app works with: in a team space, those of a coach (never admin or client). */
  static effectiveRoles(roles: string[]): string[] {
    if (!TeamSpaceService.storedOwnerId()) return roles;
    const kept = roles.filter((role) => !DROPPED_ROLES.includes(role));
    return Array.from(new Set([...kept, 'ROLE_COACH', 'ROLE_COACH_ASSISTANT']));
  }
}
