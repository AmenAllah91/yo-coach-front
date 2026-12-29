import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '@env/environment';

/** Activité des coachs (2026-12-28): what the admin sees of the coaches' visits, first steps and trials. */
export type VisitChannel = 'WEB' | 'APP';

export interface ActivityDay { day: string; visits: number; webVisits: number; appVisits: number; minutes: number; }
export interface ActivityTotals { visits7Days: number; visits30Days: number; minutes7Days: number; minutes30Days: number; activeDays30: number; }
export interface ActivityAssistant {
  id: string; name: string; status: string; lastSeenAt: string | null; lastSeenChannel: VisitChannel | null;
  visits30Days: number; minutes30Days: number;
}
export interface FirstStep { key: string; done: boolean; optional: boolean; waiting: boolean; }
export interface CoachActivity {
  lastSeenAt: string | null; lastSeenChannel: VisitChannel | null; visitStartedAt: string | null;
  days: ActivityDay[]; totals: ActivityTotals; assistants: ActivityAssistant[];
  firstStepsAvailable: boolean; firstSteps: FirstStep[]; firstStepsCompleted: boolean; updatedAt: string;
}

export interface TrialCoach {
  id: string; name: string; trialEndsAt: string; daysLeft: number; lastSeenAt: string | null;
  lastSeenChannel: VisitChannel | null; visits7Days: number; stepsDone: number; stepsTotal: number; activeClients: number | null;
}
export interface ActivityDashboard {
  activity: { coaches: number; activeToday: number; active7Days: number; active30Days: number; webVisits30Days: number; appVisits30Days: number; };
  funnelCoaches: number;
  funnel: { key: string; count: number }[];
  funnelUpdatedAt: string;
  trials: { available: boolean; running: number; endingSoon: TrialCoach[] };
  updatedAt: string;
}

@Injectable({ providedIn: 'root' })
export class AdminActivityService {
  constructor(private http: HttpClient) {}
  coach(id: string) {
    return this.http.get<CoachActivity>(`${environment.baseApiUrl}/api/admin/coaches/${encodeURIComponent(id)}/activity`);
  }
  dashboard() {
    return this.http.get<ActivityDashboard>(`${environment.baseApiUrl}/api/admin/dashboard/activity`);
  }
}

export { dayLevel, duration, seenAgo } from './admin-activity-rules';
