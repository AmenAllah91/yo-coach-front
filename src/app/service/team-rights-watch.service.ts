import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { teamModulesOfUrl, teamPageOpen } from '../config/guard/team-space.guard';
import { TeamApiService } from './team-api.service';
import { TeamMe, TeamSpaceService, moduleLevel } from './team-space.service';
import { ToastService } from './toast.service';

/** A message to show once the app has loaded again in another space (the toast would go with the old page). */
const NOTICE_KEY = 'yc.teamNotice';
/** Focus and « visible again » come together: one call for both. */
const MIN_GAP_MS = 5_000;
const EVERY_MS = 60_000;

/**
 * Équipe 2026-12-29 (audit 12): the assistant's rights read again while he works, not only at the next page load.
 * In a team space, GET /api/team/me is asked when the tab is shown or focused again, every minute, and right after a
 * refusal of the team filter (403 TEAM_…, AuthInterceptor). The new rights apply at once: the stored permissions (guards,
 * read-only banner, buttons with appWriteAction, side menu). A page whose module is closed now leaves for the dashboard;
 * a team left (removed, suspended) opens the account's own space, another team, or the « no team » page. A module going
 * from « Modification » to « Lecture » keeps the page and what is typed: the banner shows and saving is disabled.
 */
@Injectable({ providedIn: 'root' })
export class TeamRightsWatchService {
  private readonly api = inject(TeamApiService);
  private readonly space = inject(TeamSpaceService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly zone = inject(NgZone);
  private started = false;
  private checking = false;
  private lastCheck = 0;

  /** Once per page load, from the main layout. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.showPendingNotice();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void this.check();
    });
    window.addEventListener('focus', () => void this.check());
    this.zone.runOutsideAngular(() => setInterval(() => {
      if (!document.hidden) this.zone.run(() => void this.check());
    }, EVERY_MS));
  }

  /** A refusal of the team filter (403 TEAM_…): the rights may have changed. */
  afterRefusal(): void {
    void this.check(true);
  }

  async check(force = false): Promise<void> {
    if (!this.space.isTeamSpace() || this.checking) return;
    if (Date.now() - this.lastCheck < (force ? 1_000 : MIN_GAP_MS)) return;
    this.checking = true;
    this.lastCheck = Date.now();
    let me: TeamMe;
    try {
      me = await firstValueFrom(this.api.me());
    } catch {
      return; // no network: the server still refuses what is not allowed
    } finally {
      this.checking = false;
    }
    this.apply(me);
  }

  /** The new rights, and what they change for the page open now. */
  apply(me: TeamMe): void {
    const owner = this.space.ownerId();
    if (!owner) return;
    // Nothing changed (the usual case, every minute): nothing to redo.
    if (this.space.loaded && JSON.stringify(me) === JSON.stringify(this.space.me())) return;
    const url = this.router.url;
    const modules = teamModulesOfUrl(url);
    const before = this.space.active()?.permissions;
    const editableBefore = modules.some((module) => moduleLevel(before, module) === 'EDIT');
    this.space.setMe(me);

    const team = me.teams.find((t) => t.ownerId === owner);
    if (!team) {
      this.leaveTeam(me);
      return;
    }
    if (!teamPageOpen(url, (module) => this.space.canRead(module))) {
      this.toast.info(this.text('COACH_TEAM_RIGHTS_PAGE_CLOSED'));
      void this.router.navigateByUrl('/coach-dashboard');
      return;
    }
    if (editableBefore && !modules.some((module) => this.space.canEdit(module))) {
      this.toast.info(this.text('COACH_TEAM_RIGHTS_READ_ONLY_NOW'));
    }
  }

  /** No longer in this team: the account's own space, another team, or the « no team » page. */
  private leaveTeam(me: TeamMe): void {
    if (!me.ownSpace && !me.teams.length) {
      this.space.open(null, '/team/none');
      return;
    }
    TeamRightsWatchService.noticeAfterReload('COACH_TEAM_REFUSED_UNAVAILABLE');
    this.space.open(me.ownSpace ? null : me.teams[0].ownerId, '/');
  }

  /** A message (i18n key) shown once the app has loaded again, in the space just opened. */
  static noticeAfterReload(key: string): void {
    try {
      sessionStorage.setItem(NOTICE_KEY, key);
    } catch {
      /* the space opens without the message */
    }
  }

  private showPendingNotice(): void {
    let key: string | null = null;
    try {
      key = sessionStorage.getItem(NOTICE_KEY);
      sessionStorage.removeItem(NOTICE_KEY);
    } catch {
      return;
    }
    // The translations load with the app: the message waits for them a moment.
    if (key) setTimeout(() => this.toast.info(this.text(key as string)), 1_500);
  }

  private text(key: string): string {
    const value = this.translate.instant(key);
    return value && value !== key ? value : key;
  }
}
