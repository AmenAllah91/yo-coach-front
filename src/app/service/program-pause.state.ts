import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

/** A pause of the client's programs (the coach was blocked), yyyy-MM-dd; until null = still going. */
export interface ProgramPause { from: string; until: string | null; }

/** yyyy-MM-dd of a local day. */
function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * 2026-12-19: the coach's subscription is blocked, the client's programs are paused (« Votre programme est en pause »).
 * Written by CoachingAccessService from GET /gym_coaching/clients/access, read by the client's pages. The server then
 * only sends the days before the pause; everything comes back once the coach is unblocked.
 */
@Injectable({ providedIn: 'root' })
export class ProgramPauseState {
  readonly paused$ = new BehaviorSubject(false);
  /** Recent pauses of the client's coach: those days are « En pause », never late nor missed. */
  pauses: ProgramPause[] = [];

  get paused(): boolean { return this.paused$.value; }

  set(paused: boolean, pauses: ProgramPause[]): void {
    this.pauses = pauses;
    if (this.paused$.value !== paused) this.paused$.next(paused);
  }

  /** A day of a pause of the client's coach. */
  isPausedDay(date: Date, now: Date = new Date()): boolean {
    const key = dayKey(date);
    const today = dayKey(now);
    return this.pauses.some(pause => !!pause.from && key >= pause.from && key <= (pause.until || today));
  }
}
