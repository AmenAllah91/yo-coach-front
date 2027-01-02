import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '@env/environment';

/** Where a guide was opened; « HERE » (2026-12-30): « Sur cette page » (its list or a numbered dot of the page). */
export type ShowMeStatsSource = 'LIST' | 'HERE' | 'FENKO' | 'FIRST_STEPS' | 'PAGE';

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
  /**
   * The steps whose button was not found on the screen, most first; since 2026-12-30 also « empty:<step> » (the page
   * showed its empty list) and « failed:<step> » (a red message after the click that saves).
   */
  missing: ShowMeStepCount[];
}

/** 2026-12-30: the same words searched in the list of guides with no guide found. */
export interface ShowMeSearchCount {
  /** Lower case, without accents (cleaned by the server). */
  text: string;
  count: number;
  people: number;
  /** The pages the coaches were on (« /forms », « /clients/profil-client/- »). */
  pages: string[];
}

export interface ShowMeStats {
  days: number;
  since: string;
  runs: number;
  done: number;
  people: number;
  sources: Partial<Record<ShowMeStatsSource, { runs: number; done: number }>>;
  guides: ShowMeGuideStats[];
  /** 2026-12-30 (absent from an older server). */
  searches?: ShowMeSearchCount[];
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
