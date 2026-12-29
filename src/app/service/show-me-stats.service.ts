import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '@env/environment';

export type ShowMeStatsSource = 'LIST' | 'FENKO' | 'FIRST_STEPS' | 'PAGE';

export interface ShowMeStepCount {
  /** The marker of the step (data-guide of the website, « menu:/page » for the left menu). */
  step: string;
  count: number;
}

export interface ShowMeGuideStats {
  guide: string;
  runs: number;
  done: number;
  closed: number;
  people: number;
  sources: Partial<Record<ShowMeStatsSource, number>>;
  /** Where the guides not finished stopped, most first. */
  stops: ShowMeStepCount[];
  /** The steps whose button was not found on the screen, most first. */
  missing: ShowMeStepCount[];
}

export interface ShowMeStats {
  days: number;
  since: string;
  runs: number;
  done: number;
  people: number;
  sources: Record<ShowMeStatsSource, { runs: number; done: number }>;
  guides: ShowMeGuideStats[];
}

/** « Montre-moi » (2026-12-29): the admin's figures of the guides (ShowMeController, administrators only). */
@Injectable({ providedIn: 'root' })
export class ShowMeStatsService {
  private readonly http = inject(HttpClient);

  stats(days: number) {
    return this.http.get<ShowMeStats>(`${environment.baseApiUrl}/api/admin/show-me`, {
      params: new HttpParams().set('days', days),
    });
  }
}
