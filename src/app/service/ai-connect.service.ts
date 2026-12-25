import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '@env/environment';

/**
 * MCP lot 4: ChatGPT / Claude connected to YoCoach, for Settings › ChatGPT / Claude.
 * - reason: READ_ONLY (subscription not active), PLAN (the plan does not include it), null when included;
 * - limit: requests per month, null = no limit; resetAt: when the count starts again (1st of next month, Tunis).
 * - agreed / agreedAt: the coach accepted the warning (what ChatGPT / Claude will read), kept on the server;
 * - accessCut / cutAt: the coach cut off ChatGPT / Claude (every request refused until « Rétablir l'accès »).
 * An older server does not send the last four: read as not agreed, not cut (2026-12-25).
 */
export interface AiConnectStatus {
  enabled: boolean;
  url: string | null;
  clientId: string | null;
  included: boolean;
  reason: 'READ_ONLY' | 'PLAN' | null;
  limit: number | null;
  used: number;
  remaining: number | null;
  resetAt: string | null;
  lastUsedAt: string | null;
  agreed: boolean;
  agreedAt: string | null;
  accessCut: boolean;
  cutAt: string | null;
}

/** The tab shows its own message (and a "Retry" button): no global loader, no global error toast. */
const QUIET = { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } };

@Injectable({ providedIn: 'root' })
export class AiConnectService {
  private url = `${environment.baseApiUrl}/api/ai/connect`;
  constructor(private http: HttpClient) {}

  status(): Observable<AiConnectStatus> {
    return this.http.get<Partial<AiConnectStatus>>(this.url, QUIET).pipe(map(AiConnectService.normalize));
  }

  /** « J'ai compris, j'accepte »: the status, up to date. */
  agree(): Observable<AiConnectStatus> {
    return this.post('agreement');
  }

  /** « Couper l'accès »: ChatGPT / Claude can no longer read or prepare anything. */
  cut(): Observable<AiConnectStatus> {
    return this.post('cut');
  }

  /** « Rétablir l'accès ». */
  restore(): Observable<AiConnectStatus> {
    return this.post('restore');
  }

  private post(action: 'agreement' | 'cut' | 'restore'): Observable<AiConnectStatus> {
    return this.http.post<Partial<AiConnectStatus>>(`${this.url}/${action}`, null, QUIET).pipe(map(AiConnectService.normalize));
  }

  /** The four fields an older server does not send: not agreed, not cut, no dates. */
  static normalize(s: Partial<AiConnectStatus>): AiConnectStatus {
    return {
      ...(s as AiConnectStatus),
      agreed: s.agreed === true,
      agreedAt: s.agreedAt ?? null,
      accessCut: s.accessCut === true,
      cutAt: s.cutAt ?? null,
    };
  }
}
