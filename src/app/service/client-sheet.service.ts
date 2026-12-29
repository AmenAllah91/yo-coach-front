import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/** « Blessures et limites » of a client (fiche client lot B, 2026-12-29). */
export interface ClientLimits {
  text: string;
  updatedAt: string | null;
  /** The assistant who wrote it last (team of coaches); null: the head coach. */
  authorName: string | null;
  /** Not written by the coach yet: the client's injury answer of the signup form. */
  fromSignup: boolean;
}

/**
 * What the coach sees of the client beyond his profile fields (fiche client lot B, 2026-12-29): the day the client
 * joined this coach, his phone's time zone and app language, and his injuries and limits. Never read by the client.
 */
export interface ClientSheet {
  /** yyyy-MM-dd; null: unknown (older clients, the example one): « Client depuis » the account's creation. */
  coachingSince: string | null;
  /** « America/Montreal »; null: no app yet, or a former client. */
  timeZone: string | null;
  /** « fr », « en », « ar »; null: not known. */
  language: string | null;
  limits: ClientLimits | null;
  /** Fiche client D5 (2026-12-29): the parts of the client's app turned off for him; absent: older server, none. */
  hiddenSections?: ClientSection[];
}

/** Fiche client D5: the parts of the client's app the coach may turn off for this client only. */
export type ClientSection = 'NUTRITION' | 'TASKS' | 'PHOTOS';
export const CLIENT_SECTIONS: ClientSection[] = ['NUTRITION', 'TASKS', 'PHOTOS'];

/** The profile fields the coach may correct (everything is sent: empty clears it). */
export interface ClientProfileChange {
  targetWeight: number | null;
  mainObjectives: string[];
  phoneNumber: string;
  birthDate: string;
  /** Height in cm (2026-12-29): 0 clears it. */
  heightCm: number;
}

export interface ClientProfileSaved {
  targetWeight: number | null;
  mainObjectives: string[] | null;
  mainObjective: string | null;
  phoneNumber: string | null;
  birthDate: string | null;
  heightCm?: number | null;
}

@Injectable({ providedIn: 'root' })
export class ClientSheetService {
  private readonly baseUrl = `${environment.baseApiUrl}/api/coach/clients`;
  private readonly quiet = new HttpHeaders({ 'X-Skip-Loader': 'true' });

  constructor(private http: HttpClient) {}

  sheet(clientId: string): Observable<ClientSheet> {
    return this.http.get<ClientSheet>(`${this.baseUrl}/${encodeURIComponent(clientId)}/sheet`, { headers: this.quiet });
  }

  /** An empty text clears it (the signup answer is no longer offered). */
  setLimits(clientId: string, text: string): Observable<ClientLimits> {
    return this.http.put<ClientLimits>(`${this.baseUrl}/${encodeURIComponent(clientId)}/limits`, { text }, { headers: this.quiet });
  }

  /** All the parts turned off each time (an empty list turns them all back on). The account owner only. */
  setSections(clientId: string, hidden: ClientSection[]): Observable<{ hidden: ClientSection[] }> {
    return this.http.put<{ hidden: ClientSection[] }>(`${this.baseUrl}/${encodeURIComponent(clientId)}/sections`, { hidden }, { headers: this.quiet });
  }

  updateProfile(clientId: string, change: ClientProfileChange): Observable<ClientProfileSaved> {
    return this.http.put<ClientProfileSaved>(`${this.baseUrl}/${encodeURIComponent(clientId)}/profile`, change, { headers: this.quiet });
  }
}
