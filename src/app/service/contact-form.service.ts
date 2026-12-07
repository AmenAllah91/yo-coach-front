import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { PageLanguage } from 'app/components/website/models/page-language';

export interface CoachContactForm {
  id?: string;
  slug: string;
  /** Absent from the public form (a visitor never gets the coach's account id). */
  coachId?: string;
  coachName: string;
  coverImage?: string;
  message: string;
  /** Language of the form's fixed labels, chosen by the coach (French for forms saved before the choice). */
  language: PageLanguage;
  published: boolean;
  /** Public form only: the Meta Pixel set in the coach's website builder. */
  metaPixelId?: string | null;
}

export interface CoachContactFormPayload {
  slug: string;
  coverImage?: string;
  message: string;
  /** Absent: the saved language is kept. */
  language?: PageLanguage;
  published: boolean;
}

export interface ContactLeadPayload {
  fullName: string;
  email: string;
  message: string;
  termsAccepted: boolean;
  website?: string;
}

@Injectable({ providedIn: 'root' })
export class ContactFormService {
  private readonly baseUrl = `${environment.baseApiUrl}/api/contact-forms`;

  constructor(private http: HttpClient) {}

  /** `appLanguage`: the language the coach's app is in, the form's language if this call creates the form. */
  getMine(appLanguage?: PageLanguage): Observable<CoachContactForm> {
    // The page shows its own loading state: no full-screen loader.
    return this.http.get<CoachContactForm>(`${this.baseUrl}/me`, {
      headers: { 'X-Skip-Loader': 'true' },
      params: appLanguage ? { language: appLanguage } : {},
    });
  }

  saveMine(payload: CoachContactFormPayload): Observable<CoachContactForm> {
    return this.http.put<CoachContactForm>(`${this.baseUrl}/me`, payload);
  }

  getPublic(slug: string): Observable<CoachContactForm> {
    return this.http.get<CoachContactForm>(`${this.baseUrl}/public/${encodeURIComponent(slug)}`);
  }

  submitLead(slug: string, payload: ContactLeadPayload): Observable<void> {
    return this.http.post<void>(
      `${this.baseUrl}/public/${encodeURIComponent(slug)}/leads`,
      payload,
    );
  }
}
