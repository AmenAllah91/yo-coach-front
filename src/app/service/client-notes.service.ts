import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export interface ClientNote {
  id: string;
  clientId: string;
  text: string;
  createdAt: string;
  updatedAt?: string;
  /** Who wrote it (team of coaches, 2026-12-28): empty = the head coach; otherwise the assistant's account id. */
  authorId?: string | null;
  /** Kept at the top of the client's profile (fiche client lot B, 2026-12-29); 3 at most per client. */
  pinned?: boolean;
  pinnedAt?: string | null;
}

/** Pinned notes of one client: 3 at most (the server answers 400 MAX_PINNED beyond). */
export const MAX_PINNED_NOTES = 3;

/**
 * Private notes of the coach on his clients (2026-11-18). Never shown to the client. The labels (étiquettes) were
 * taken out of YoCoach on 2026-12-29 (fiche client check: nobody could add one any more).
 */
@Injectable({ providedIn: 'root' })
export class ClientNotesService {
  private readonly baseUrl = `${environment.baseApiUrl}/api/coach`;
  /** Each card shows its own state: no full-page loader. */
  private readonly quiet = new HttpHeaders({ 'X-Skip-Loader': 'true' });

  constructor(private http: HttpClient) {}

  notes(clientId: string): Observable<ClientNote[]> {
    return this.http.get<ClientNote[]>(`${this.baseUrl}/clients/${encodeURIComponent(clientId)}/notes`, { headers: this.quiet });
  }

  addNote(clientId: string, text: string): Observable<ClientNote> {
    return this.http.post<ClientNote>(`${this.baseUrl}/clients/${encodeURIComponent(clientId)}/notes`, { text }, { headers: this.quiet });
  }

  updateNote(noteId: string, text: string): Observable<ClientNote> {
    return this.http.put<ClientNote>(`${this.baseUrl}/client-notes/${encodeURIComponent(noteId)}`, { text }, { headers: this.quiet });
  }

  /** Fiche client lot B (2026-12-29): pins the note at the top of the profile, or unpins it. */
  pinNote(noteId: string, pinned: boolean): Observable<ClientNote> {
    return this.http.put<ClientNote>(`${this.baseUrl}/client-notes/${encodeURIComponent(noteId)}/pin`, { pinned }, { headers: this.quiet });
  }

  deleteNote(noteId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/client-notes/${encodeURIComponent(noteId)}`, { headers: this.quiet });
  }
}
