import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '@env/environment';

export type PlanPreviewFeature = 'website' | 'branding';

/** What the server keeps: the page's own data and when it was last saved. */
export interface PlanPreviewDraft {
  content: Record<string, any>;
  updatedAt?: string;
}

/**
 * Pro preview (2026-12-20): a coach whose plan has no website / branding still builds them and sees the result. What
 * they build is kept on the server for them alone; putting it online is the normal save, which needs the plan.
 */
@Injectable({ providedIn: 'root' })
export class PlanPreviewService {
  private readonly url = environment.baseApiUrl + '/api/plan-previews';
  private readonly quiet = { headers: { 'X-Skip-Loader': 'true' } };

  constructor(private http: HttpClient) {}

  get(feature: PlanPreviewFeature): Observable<PlanPreviewDraft | null> {
    return this.http.get<PlanPreviewDraft | null>(`${this.url}/${feature}`, this.quiet);
  }

  save(feature: PlanPreviewFeature, content: Record<string, any>): Observable<PlanPreviewDraft> {
    return this.http.put<PlanPreviewDraft>(`${this.url}/${feature}`, content, this.quiet);
  }

  delete(feature: PlanPreviewFeature): Observable<void> {
    return this.http.delete<void>(`${this.url}/${feature}`, this.quiet);
  }
}
