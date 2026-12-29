import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, filter, take } from 'rxjs';
import { environment } from '@env/environment';
import { FoundingWelcomeService } from '@shared/components/founding-welcome/founding-welcome.component';

/** Official launch (2026-12-29). SAME_DATE: every invited coach ends the same day; KEEP_OWN: each keeps his date. */
export type LaunchEndMode = 'SAME_DATE' | 'KEEP_OWN';

/** A coach treated apart: KEEP his own date (or no end), or DATE the given last day. */
export interface LaunchException {
  userId: string;
  mode: 'KEEP' | 'DATE';
  lastDay?: string | null;
}

export interface LaunchReport {
  periodsChanged: number;
  periodsUnchanged: number;
  failures: string[];
  emailsSent: number;
  emailsFailed: number;
}

export interface PlatformLaunch {
  launchDate: string;
  endMode: LaunchEndMode;
  invitedLastDay: string;
  exceptions: LaunchException[];
  openSignup: boolean;
  openSite: boolean;
  status: 'PLANNED' | 'RUNNING' | 'DONE';
  plannedBy?: string | null;
  plannedAt?: string | null;
  startedAt?: string | null;
  doneAt?: string | null;
  report?: LaunchReport | null;
}

/** One invited coach (an offered period, not paying). Dates yyyy-MM-dd; null: no end. */
export interface LaunchInvitedCoach {
  userId: string;
  name: string;
  email?: string | null;
  foundingCoach: boolean;
  testAccount: boolean;
  reason?: string | null;
  currentLastDay?: string | null;
  newLastDay?: string | null;
  rule?: string | null;
  activeClients: number;
  willBeLimited: boolean;
}

export interface LaunchView {
  plan: PlatformLaunch | null;
  invited: LaunchInvitedCoach[];
  freeMax?: number | null;
  today: string;
  signupOpen: boolean;
  siteOpen: boolean;
}

export interface LaunchPlanRequest {
  launchDate: string;
  endMode: LaunchEndMode;
  invitedLastDay: string;
  exceptions: LaunchException[];
  openSignup: boolean;
  openSite: boolean;
}

/** What the celebration window shows. {@code lastDay} null with {@code invited}: offered access without end. */
export interface LaunchCelebration {
  show: boolean;
  launchDate?: string | null;
  firstName?: string | null;
  invited: boolean;
  lastDay?: string | null;
  freeMax?: number | null;
  /** Opened by the admin from Admin › Lancement officiel: nothing is saved when it closes. */
  preview?: boolean;
}

/** The new last day of an invited coach after the launch (null: no end), as the server computes it. */
export function launchTarget(
  plan: Pick<LaunchPlanRequest, 'endMode' | 'invitedLastDay' | 'exceptions'>,
  userId: string,
  current: string | null | undefined,
): string | null {
  const exception = plan.exceptions.find((e) => e.userId === userId);
  if (exception) {
    return exception.mode === 'DATE' ? exception.lastDay || null : current || null;
  }
  if (plan.endMode === 'KEEP_OWN') {
    return current || plan.invitedLastDay || null;
  }
  return plan.invitedLastDay || null;
}

@Injectable({ providedIn: 'root' })
export class PlatformLaunchService {
  private http = inject(HttpClient);
  private founding = inject(FoundingWelcomeService);
  private readonly admin = `${environment.baseApiUrl}/api/admin/launch`;
  private readonly coach = `${environment.baseApiUrl}/api/launch/celebration`;
  private readonly quiet = { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' };
  private checked = false;

  /** The celebration window shown now (null: closed). */
  readonly celebration$ = new BehaviorSubject<LaunchCelebration | null>(null);

  view(): Observable<LaunchView> {
    return this.http.get<LaunchView>(this.admin);
  }

  save(request: LaunchPlanRequest): Observable<LaunchView> {
    return this.http.put<LaunchView>(this.admin, request);
  }

  cancel(): Observable<void> {
    return this.http.delete<void>(this.admin);
  }

  /**
   * Once per visit, for a coach: asks the server whether the celebration window is due. It waits for the « Founding
   * Coach » welcome to be closed, so that the two never open on top of each other.
   */
  check(): void {
    if (this.checked) return;
    this.checked = true;
    this.http.get<LaunchCelebration>(this.coach, { headers: this.quiet }).subscribe({
      next: (celebration) => {
        if (!celebration?.show) return;
        this.founding.welcome$.pipe(filter((w) => !w), take(1)).subscribe(() => this.celebration$.next(celebration));
      },
      error: () => undefined,
    });
  }

  /** The admin looks at the window as a coach will see it. */
  preview(celebration: Omit<LaunchCelebration, 'show' | 'preview'>): void {
    this.celebration$.next({ ...celebration, show: true, preview: true });
  }

  /** Closed: never shown again (unless it was a preview). A failed call only means it may come back once. */
  close(): void {
    const current = this.celebration$.value;
    this.celebration$.next(null);
    if (!current || current.preview) return;
    this.http.post(`${this.coach}/seen`, {}, { headers: this.quiet }).subscribe({ error: () => undefined });
  }
}
