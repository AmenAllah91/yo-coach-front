import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/** One account whose profile address (Mongo) and sign-in address (Keycloak) differ (CE EmailMismatchService). */
export interface EmailMismatch {
  userId: string;
  login: string | null;
  firstName: string | null;
  lastName: string | null;
  /** ADMIN, COACH, CLIENT or "". */
  role: string;
  profileEmail: string | null;
  loginEmail: string | null;
}

export interface EmailMismatchPage {
  content: EmailMismatch[];
  totalElements: number;
  page: number;
  size: number;
  /** Sign-in accounts read; {@code complete} false when there were too many to read them all. */
  scanned: number;
  complete: boolean;
}

/**
 * Admin only (2026-12-09): the accounts whose two addresses differ, and the repair of one account in the direction the
 * administrator chooses. The page shows its own messages (no toast from the interceptor).
 */
@Injectable({ providedIn: 'root' })
export class AdminEmailMismatchService {
  private readonly url = `${environment.baseApiUrl}/api/admin/email-mismatches`;
  private readonly headers = { 'X-Skip-Toast': 'true' };

  constructor(private http: HttpClient) {}

  list(page: number, size: number): Observable<EmailMismatchPage> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<EmailMismatchPage>(this.url, { params, headers: this.headers });
  }

  /** « Garder l'adresse de connexion »: the profile takes the sign-in address. */
  keepLoginAddress(userId: string): Observable<{ userId: string; email: string }> {
    return this.http.post<{ userId: string; email: string }>(`${this.url}/${encodeURIComponent(userId)}/keep-login-address`, {}, { headers: this.headers });
  }

  /** « Utiliser l'adresse du profil »: the sign-in takes the profile address. */
  useProfileAddress(userId: string): Observable<{ userId: string; email: string }> {
    return this.http.post<{ userId: string; email: string }>(`${this.url}/${encodeURIComponent(userId)}/use-profile-address`, {}, { headers: this.headers });
  }
}
