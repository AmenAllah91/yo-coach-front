import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { TeamLevel, TeamMe, TeamModule, TeamScope } from './team-space.service';

export type TeamMemberStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';

export interface TeamMember {
  id: string;
  ownerId: string;
  userId: string | null;
  email: string;
  firstName: string;
  lastName: string;
  scope: TeamScope;
  assignedClientIds: string[];
  permissions: Partial<Record<TeamModule, TeamLevel>>;
  status: TeamMemberStatus;
  invitedAt: string | null;
  invitationExpiresAt: string | null;
  acceptedAt: string | null;
  suspendedAt: string | null;
  /** « Peut modifier la bibliothèque » (2026-12-24). */
  libraryEdit?: boolean;
}

/** GET /api/team/authors: who writes in the shared library, the head coach first. */
export interface TeamAuthor {
  id: string;
  name: string;
  owner: boolean;
}

export interface TeamView {
  members: TeamMember[];
  seats: { used: number; limit: number | null };
}

export interface TeamInvite {
  email: string;
  firstName: string;
  lastName: string;
  scope: TeamScope;
  assignedClientIds: string[];
  permissions: Record<TeamModule, TeamLevel>;
  libraryEdit: boolean;
}

export interface TeamInvitationView {
  ownerName: string | null;
  email: string;
  firstName: string;
  lastName: string;
  state: 'VALID' | 'EXPIRED' | 'USED';
  accountExists: boolean;
}

/** TEAM-16: one change made in the head coach's space, and who made it. */
export interface TeamActivityItem {
  id: string;
  at: string;
  actorId: string;
  actorName: string;
  /** Made by an assistant, not by the head coach. */
  assistant: boolean;
  /** TRAINING, NUTRITION, TRACKING, NOTES, CLIENTS, TEAM or OTHER. */
  module: string;
  resource: string;
  action: string;
  targetId: string | null;
  targetName: string | null;
  clientId: string | null;
  clientName: string | null;
}

/** GET /api/team/activity/people: an assistant who appears in the history, still in the team or not. */
export interface TeamActivityPerson {
  userId: string;
  firstName: string;
  lastName: string;
  removed: boolean;
}

export interface TeamActivityPage {
  items: TeamActivityItem[];
  page: number;
  size: number;
  total: number;
}

export interface TeamActivityFilter {
  actorId?: string | null;
  clientId?: string | null;
  module?: string | null;
  page?: number;
  size?: number;
}

/**
 * GET /api/team/follow-up (Équipe 2026-12-29): how one assistant follows his clients, for the head coach. Only members
 * ACTIVE or SUSPENDED are listed. A null count means his right on that module is « Aucun ».
 */
export interface TeamFollowUpMember {
  memberId: string;
  userId: string | null;
  /** His active clients (all the head coach's when his scope is « Tous les clients »). */
  clients: number;
  /** His last use of YoCoach; null if never. */
  lastSeenAt: string | null;
  lastChannel: 'WEB' | 'APP' | null;
  /** Conversations of his clients whose last message is from the client; null when « Messages » is « Aucun ». */
  messagesWaiting: number | null;
  oldestWaitingAt: string | null;
  /** Questionnaires answered and not reviewed yet; null when « Suivi » is « Aucun ». */
  checkInsToReview: number | null;
  /** % of planned workouts done in the last `days` days; null when nothing planned or « Entraînement » is « Aucun ». */
  adherenceRate: number | null;
  adherenceDone: number;
  adherencePlanned: number;
}

export interface TeamFollowUp {
  /** The window of the adherence, in days (28). */
  days: number;
  members: TeamFollowUpMember[];
}

/** Team of coaches (TEAM-09): calls of the team page, the invitation page and the space selector. */
@Injectable({ providedIn: 'root' })
export class TeamApiService {
  private readonly api = `${environment.baseApiUrl}/api/team`;
  private readonly publicApi = `${environment.baseApiUrl}/public/team/invitations`;

  constructor(private http: HttpClient) {}

  me(): Observable<TeamMe> {
    return this.http.get<TeamMe>(`${this.api}/me`, { headers: { 'X-Skip-Toast': '1', 'X-Skip-Loader': '1' } });
  }

  /**
   * Équipe 2026-12-29: the signed-in assistant leaves the team of this head coach. His account stays; the page says
   * what failed (no generic popup).
   */
  leave(ownerId: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/me/${encodeURIComponent(ownerId)}`, { headers: { 'X-Skip-Toast': '1' } });
  }

  /** [quiet]: no error toast (the team is only an extra on the client pages). */
  team(quiet = false): Observable<TeamView> {
    return this.http.get<TeamView>(this.api, quiet ? { headers: { 'X-Skip-Toast': '1', 'X-Skip-Loader': '1' } } : {});
  }

  /**
   * Équipe 2026-12-29: the follow-up of each assistant (clients, last visit, messages waiting, questionnaires to review,
   * adherence). Quiet: the team page works without it when it fails.
   */
  followUp(): Observable<TeamFollowUp> {
    return this.http.get<TeamFollowUp>(`${this.api}/follow-up`, { headers: { 'X-Skip-Toast': '1', 'X-Skip-Loader': '1' } });
  }

  /** The names behind « Créé par … » (2026-12-24): an extra on the library pages, quiet. */
  authors(): Observable<TeamAuthor[]> {
    return this.http.get<TeamAuthor[]>(`${this.api}/authors`, { headers: { 'X-Skip-Toast': '1', 'X-Skip-Loader': '1' } });
  }

  invite(invite: TeamInvite): Observable<TeamMember> {
    return this.http.post<TeamMember>(`${this.api}/invitations`, invite, { headers: { 'X-Skip-Toast': '1' } });
  }

  // Équipe 2026-12-29: the team page shows each failure itself, once (there was a popup on top of it).
  resend(id: string): Observable<TeamMember> {
    return this.http.post<TeamMember>(`${this.api}/invitations/${encodeURIComponent(id)}/resend`, {}, { headers: { 'X-Skip-Toast': '1' } });
  }

  cancel(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/invitations/${encodeURIComponent(id)}`, { headers: { 'X-Skip-Toast': '1' } });
  }

  update(id: string, change: Partial<Pick<TeamInvite, 'scope' | 'assignedClientIds' | 'permissions' | 'libraryEdit'>>): Observable<TeamMember> {
    return this.http.patch<TeamMember>(`${this.api}/members/${encodeURIComponent(id)}`, change, { headers: { 'X-Skip-Toast': '1' } });
  }

  suspend(id: string): Observable<TeamMember> {
    return this.http.post<TeamMember>(`${this.api}/members/${encodeURIComponent(id)}/suspend`, {}, { headers: { 'X-Skip-Toast': '1' } });
  }

  reactivate(id: string): Observable<TeamMember> {
    return this.http.post<TeamMember>(`${this.api}/members/${encodeURIComponent(id)}/reactivate`, {}, { headers: { 'X-Skip-Toast': '1' } });
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/members/${encodeURIComponent(id)}`, { headers: { 'X-Skip-Toast': '1' } });
  }

  setAssignees(clientId: string, memberIds: string[]): Observable<{ memberIds: string[] }> {
    return this.http.put<{ memberIds: string[] }>(`${this.api}/clients/${encodeURIComponent(clientId)}/assignees`, { memberIds },
      { headers: { 'X-Skip-Toast': '1' } });
  }

  /** TEAM-16: the history of the team, newest first. */
  activity(filter: TeamActivityFilter): Observable<TeamActivityPage> {
    let params = new HttpParams().set('page', String(filter.page ?? 0)).set('size', String(filter.size ?? 30));
    for (const key of ['actorId', 'clientId', 'module'] as const) {
      const value = filter[key];
      if (value) params = params.set(key, value);
    }
    return this.http.get<TeamActivityPage>(`${this.api}/activity`, { params, headers: { 'X-Skip-Loader': '1' } });
  }

  acceptSignedIn(token: string): Observable<TeamMember> {
    return this.http.post<TeamMember>(`${this.api}/invitations/accept`, { token }, { headers: { 'X-Skip-Toast': '1' } });
  }

  viewInvitation(token: string): Observable<TeamInvitationView> {
    return this.http.get<TeamInvitationView>(`${this.publicApi}/${encodeURIComponent(token)}`, { headers: { 'X-Skip-Toast': '1' } });
  }

  acceptWithNewAccount(token: string, account: { firstName: string; lastName: string; password: string }): Observable<{ email: string }> {
    return this.http.post<{ email: string }>(`${this.publicApi}/${encodeURIComponent(token)}/accept`, account, { headers: { 'X-Skip-Toast': '1' } });
  }

  resendPublic(email: string): Observable<void> {
    return this.http.post<void>(`${this.publicApi}/resend`, { email }, { headers: { 'X-Skip-Toast': '1' } });
  }

  /**
   * Équipe 2026-12-29: the person invited asks the head coach for a new link (expired invitation). No sign-in; the
   * server answers 202, 404 (unknown link) or 429 (too many requests). The page shows each answer itself.
   */
  askAgain(token: string): Observable<void> {
    return this.http.post<void>(`${this.publicApi}/${encodeURIComponent(token)}/ask-again`, null, { headers: { 'X-Skip-Toast': '1' } });
  }

  /**
   * Équipe 2026-12-29: every assistant seen in the team's history, removed ones included (filter « who »). Quiet: the
   * page keeps the current members when it fails.
   */
  activityPeople(): Observable<TeamActivityPerson[]> {
    return this.http.get<TeamActivityPerson[]>(`${this.api}/activity/people`, { headers: { 'X-Skip-Toast': '1', 'X-Skip-Loader': '1' } });
  }
}
