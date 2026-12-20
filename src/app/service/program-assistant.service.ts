import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/** One change ChatGPT / Claude prepared on a client's program (see the server's ProgramChanges). */
export interface ProgramAssistantChange {
  op: 'REPLACE_EXERCISE' | 'CHANGE_SETS' | 'REMOVE_EXERCISE' | 'ADD_EXERCISE'
    | 'REPLACE_FOOD' | 'CHANGE_GRAMS' | 'REMOVE_FOOD' | 'ADD_FOOD';
  itemId: string;
  itemName?: string | null;
  newItemId?: string | null;
  newItemName?: string | null;
  sets?: Array<{ reps?: number; seconds?: number; minutes?: number; weightKg?: number; restSeconds?: number }> | null;
  grams?: number | null;
  sessionName?: string | null;
  mealName?: string | null;
  weekdays?: string[] | null;
  from?: string | null;
  until?: string | null;
  days?: number | null;
}

/** What the coach's ChatGPT / Claude prepared: a program to assign, or changes to a client's program. */
export interface ProgramAssistantDraft {
  id: string;
  kind: 'ASSIGN' | 'CHANGE';
  type: 'WORKOUT' | 'NUTRITION';
  programId: string;
  programName?: string | null;
  startDate?: string | null;
  clients: Array<{ id: string; name?: string | null }>;
  changes: ProgramAssistantChange[];
  note?: string | null;
  createdAt?: string | null;
}

export interface ProgramAssistantApplied {
  type: 'WORKOUT' | 'NUTRITION';
  programId: string;
  clientId: string;
  days: number[];
}

/** Programs by ChatGPT / Claude (2026-12-20): nothing reaches a client before the coach assigns or applies. */
@Injectable({ providedIn: 'root' })
export class ProgramAssistantService {
  private readonly url = environment.baseApiUrl + '/api/program-assistant-drafts';
  private readonly quiet = { headers: { 'X-Skip-Loader': 'true' } };

  constructor(private http: HttpClient) {}

  list(): Observable<ProgramAssistantDraft[]> {
    return this.http.get<ProgramAssistantDraft[]>(this.url, this.quiet);
  }

  /** « Ignorer », or once assigned with the usual window. */
  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`, this.quiet);
  }

  /** « Appliquer » the changes, on the days the client has not done yet. */
  apply(id: string): Observable<ProgramAssistantApplied> {
    return this.http.post<ProgramAssistantApplied>(`${this.url}/${id}/apply`, {}, this.quiet);
  }
}
