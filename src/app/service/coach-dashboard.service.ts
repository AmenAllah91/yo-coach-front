import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ClientGlance } from '../template/client-glance';
import { ClientTrends, ClientWins } from '../template/client-insights';
import { environment } from '@env/environment';
import {
  ActivityQuery,
  ClientActivityPage,
  DashboardAlertItem,
  DashboardAlertType,
  DashboardClientStats,
  DashboardConversation,
  DashboardPage,
  DashboardPreferences,
  DashboardSnooze,
  DashboardSummary,
  DashboardTrends,
  DashboardWatchedClient,
} from '../models/coach-dashboard.model';

/** Coach dashboard endpoints. The coach is always the signed-in user (never sent). */
@Injectable({ providedIn: 'root' })
export class CoachDashboardService {
  private readonly baseUrl = `${environment.baseApiUrl}/api/coach/dashboard`;
  /** Each widget shows its own loading and error state (no full-page loader, no error toast). */
  private readonly widgetHeaders = new HttpHeaders({ 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' });

  constructor(private http: HttpClient) {}

  getSummary(): Observable<DashboardSummary> {
    return this.http.get<DashboardSummary>(`${this.baseUrl}/summary`, { headers: this.widgetHeaders });
  }

  getAlerts(type: DashboardAlertType, page = 0, size = 20): Observable<DashboardPage<DashboardAlertItem>> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<DashboardPage<DashboardAlertItem>>(`${this.baseUrl}/alerts/${type}`, { params, headers: this.widgetHeaders });
  }

  /** « ✓ Fait » (2026-12-28): the client leaves this category for 3 days. The account owner only. */
  snooze(type: DashboardAlertType, clientId: string): Observable<DashboardSnooze> {
    return this.http.post<DashboardSnooze>(`${this.baseUrl}/alerts/${type}/snoozes`, { clientId }, { headers: this.widgetHeaders });
  }

  /** « Annuler » after « Fait »: the client is back in the category. */
  unsnooze(type: DashboardAlertType, clientId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/alerts/${type}/snoozes/${encodeURIComponent(clientId)}`, { headers: this.widgetHeaders });
  }

  /** The small curves under the figures (2026-12-28). The account owner only (it shows money). */
  getTrends(): Observable<DashboardTrends> {
    return this.http.get<DashboardTrends>(`${this.baseUrl}/trends`, { headers: this.widgetHeaders });
  }

  getActivities(query: ActivityQuery = {}): Observable<ClientActivityPage> {
    let params = new HttpParams().set('limit', query.limit ?? 20);
    if (query.category) params = params.set('category', query.category);
    if (query.clientId) params = params.set('clientId', query.clientId);
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.cursor) params = params.set('cursor', query.cursor);
    return this.http.get<ClientActivityPage>(`${this.baseUrl}/activities`, { params, headers: this.widgetHeaders });
  }

  getConversations(ids: string[]): Observable<DashboardConversation[]> {
    let params = new HttpParams();
    ids.forEach((id) => (params = params.append('ids', id)));
    return this.http.get<DashboardConversation[]>(`${this.baseUrl}/conversations`, { params, headers: this.widgetHeaders });
  }

  /** Client list columns for the clients shown (the coach's own only, at most 100). */
  getClientStats(ids: string[]): Observable<DashboardClientStats[]> {
    let params = new HttpParams();
    ids.forEach((id) => (params = params.append('ids', id)));
    return this.http.get<DashboardClientStats[]>(`${this.baseUrl}/client-stats`, { params, headers: this.widgetHeaders });
  }

  /** Fiche client lot C (2026-12-29): the figures under the client's name, with the list's own rules. */
  getClientGlance(clientId: string): Observable<ClientGlance> {
    return this.http.get<ClientGlance>(`${this.baseUrl}/client-glance/${encodeURIComponent(clientId)}`, { headers: this.widgetHeaders });
  }

  /** Fiche client D3 (2026-12-29): the curves of the last 8 weeks (attendance, eaten, weight). */
  getClientTrends(clientId: string): Observable<ClientTrends> {
    return this.http.get<ClientTrends>(`${this.baseUrl}/client-trends/${encodeURIComponent(clientId)}`, { headers: this.widgetHeaders });
  }

  /** Fiche client D4 (2026-12-29): the client's run of sessions, recent records and habit runs. */
  getClientWins(clientId: string): Observable<ClientWins> {
    return this.http.get<ClientWins>(`${this.baseUrl}/client-wins/${encodeURIComponent(clientId)}`, { headers: this.widgetHeaders });
  }

  /** « Clients à surveiller »: the clients of the dashboard figure, each with why (2026-12-09 server). */
  getClientsToWatch(): Observable<DashboardWatchedClient[]> {
    return this.http.get<DashboardWatchedClient[]>(`${this.baseUrl}/clients-to-watch`, { headers: this.widgetHeaders });
  }

  savePreferences(preferences: DashboardPreferences): Observable<DashboardPreferences> {
    return this.http.put<DashboardPreferences>(`${this.baseUrl}/preferences`, preferences, {
      headers: new HttpHeaders({ 'X-Skip-Loader': 'true' }),
    });
  }
}
