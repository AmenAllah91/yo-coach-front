import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export type InviteDuration = 'DAYS' | 'MONTHS' | 'DATE' | 'INDEFINITE';
export type InviteStatus = 'PENDING' | 'RESERVED' | 'USED' | 'CANCELLED';

/** A personal invitation of a coach (CE CoachInvite, 2026-12-13). */
export interface CoachInvite {
  id: string;
  code: string;
  name: string;
  email: string | null;
  note: string | null;
  planId: number;
  planName: string | null;
  duration: InviteDuration;
  amount: number | null;
  endDate: string | null;
  status: InviteStatus;
  createdBy: string | null;
  createdAt: string;
  usedByUserId: string | null;
  usedByLogin: string | null;
  usedAt: string | null;
  /** GIVEN: the free period is running; FAILED: to offer by hand in Admin › Coaches. */
  grantStatus: 'GIVEN' | 'FAILED' | null;
  cancelledAt: string | null;
  /** 2026-12-18: the code gives the Founding Coach badge. */
  foundingCoach?: boolean;
  /** After the sign-up: false when the badge was not given (switch « founding.coach » off). */
  foundingGiven?: boolean | null;
  /** 2026-12-18: the coach who signs up with it is a test account (no Founding number). */
  testAccount?: boolean;
  /** 2026-12-28: Fenko credits offered at the sign-up (null: none). */
  fenkoCredits?: number | null;
  /** After the sign-up: false when the credits could not be given (offer them from the coach's page). */
  fenkoCreditsGiven?: boolean | null;
}

export interface CoachInviteRequest {
  name: string;
  email: string | null;
  note: string | null;
  planId: number;
  duration: InviteDuration;
  amount: number | null;
  endDate: string | null;
  foundingCoach: boolean;
  testAccount: boolean;
  /** 2026-12-28: administrators only (the server refuses it from the Support role). */
  fenkoCredits: number | null;
}

/** What the sign-up page may know about a code (never who it was made for). */
export interface InviteCheck {
  inviteOnly: boolean;
  status: 'VALID' | 'USED' | 'CANCELLED' | 'UNKNOWN';
  code?: string;
  planName?: string | null;
  duration?: InviteDuration;
  amount?: number | null;
  endDate?: string | null;
  /** 2026-12-28: Fenko credits offered with the code. */
  fenkoCredits?: number | null;
}

/** The sign-up link of a code, on this site. */
export function inviteLink(code: string, origin = window.location.origin): string {
  return `${origin}/register?invite=${encodeURIComponent(code)}`;
}

@Injectable({ providedIn: 'root' })
export class CoachInvitesService {
  private readonly admin = `${environment.baseApiUrl}/api/admin/coach-invites`;
  private readonly publicUrl = `${environment.baseApiUrl}/public/coach-invites`;

  constructor(private http: HttpClient) {}

  list(): Observable<CoachInvite[]> {
    return this.http.get<CoachInvite[]>(this.admin);
  }

  create(request: CoachInviteRequest): Observable<CoachInvite> {
    return this.http.post<CoachInvite>(this.admin, request);
  }

  cancel(id: string): Observable<CoachInvite> {
    return this.http.post<CoachInvite>(`${this.admin}/${encodeURIComponent(id)}/cancel`, {});
  }

  /**
   * Public: is a code required now, and what does {@code code} give. {@code quiet}: without the loader over the whole
   * page nor the error message (the invitation door shows its own state; 2026-12-15).
   */
  check(code?: string | null, quiet = false): Observable<InviteCheck> {
    const params = code ? new HttpParams().set('code', code) : undefined;
    const headers = quiet ? { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } : undefined;
    return this.http.get<InviteCheck>(`${this.publicUrl}/check`, { params, headers });
  }
}
