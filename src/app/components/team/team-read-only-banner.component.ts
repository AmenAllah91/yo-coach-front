import { Component, DestroyRef, Input, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { filter } from 'rxjs';

import { teamModulesOfUrl } from 'app/config/guard/team-space.guard';
import { TeamModule, TeamSpaceService } from 'app/service/team-space.service';

/**
 * Audit équipe 2026-12-24: an assistant opening a page of a module he may only read is told so at once, above the page,
 * instead of finding out when he saves.
 */
@Component({
  selector: 'app-team-read-only-banner',
  standalone: true,
  imports: [TranslateModule],
  template: `
    @if (readOnly) {
      <div class="team-read-only" role="status">
        <i class="fa-solid fa-eye" aria-hidden="true"></i>
        <span>{{ 'COACH_TEAM_READ_ONLY_BANNER' | translate }}</span>
      </div>
    }
  `,
  styles: [`
    .team-read-only { display: flex; align-items: center; gap: 10px; margin: 12px 16px 0; padding: 10px 14px;
      border-radius: 10px; background: #fff7e6; border: 1px solid #f5d38a; color: #6b4e00; font-size: 14px; line-height: 1.4; }
    .team-read-only i { flex: none; }
  `],
})
export class TeamReadOnlyBannerComponent {
  private readonly router = inject(Router);
  private readonly teamSpace = inject(TeamSpaceService);
  readOnly = false;
  /** The modules given by the page (null: those of the address). */
  private given: TeamModule[] | null = null;

  /**
   * A page of several parts gives the modules of the one shown (the client profile's open tab, audit équipe
   * 2026-12-28): its address alone says nothing.
   */
  @Input() set modules(value: TeamModule[] | null | undefined) {
    this.given = value ?? null;
    this.update(this.router.url);
  }

  constructor() {
    this.update(this.router.url);
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((e) => this.update(e.urlAfterRedirects));
  }

  private update(url: string): void {
    // A page of several modules (the calendar, 2026-12-25): read only when none of them may be changed.
    const modules = this.given ?? teamModulesOfUrl(url);
    this.readOnly = modules.length > 0 && this.teamSpace.isTeamSpace()
      && modules.some((module) => this.teamSpace.canRead(module)) && !modules.some((module) => this.teamSpace.canEdit(module));
  }
}
