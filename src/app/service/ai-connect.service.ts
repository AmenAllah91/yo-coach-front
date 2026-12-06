import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/**
 * MCP lot 4: ChatGPT / Claude connected to YoCoach, for Settings › ChatGPT / Claude.
 * - reason: READ_ONLY (subscription not active), PLAN (the plan does not include it), null when included;
 * - limit: requests per month, null = no limit; resetAt: when the count starts again (1st of next month, Tunis).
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
}

@Injectable({ providedIn: 'root' })
export class AiConnectService {
  private url = `${environment.baseApiUrl}/api/ai/connect`;
  constructor(private http: HttpClient) {}

  status(): Observable<AiConnectStatus> {
    // The tab shows its own message and a "Retry" button: no global loader, no global error toast.
    return this.http.get<AiConnectStatus>(this.url, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }
}
