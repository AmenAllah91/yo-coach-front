import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { PageLanguage } from 'app/components/website/models/page-language';

/** Kinds of question the coach can ask (2026-12-21). */
export type ContactQuestionType = 'SHORT_TEXT' | 'LONG_TEXT' | 'NUMBER' | 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'YES_NO' | 'SCALE';
export const CONTACT_QUESTION_TYPES: ContactQuestionType[] = ['SHORT_TEXT', 'LONG_TEXT', 'NUMBER', 'SINGLE_CHOICE', 'MULTI_CHOICE', 'YES_NO', 'SCALE'];
export type ContactFormLayout = 'ONE_PAGE' | 'STEPS';
export type ContactFormTheme = 'AUTO' | 'LIGHT' | 'DARK';
/**
 * Look of the public page (2026-12-23), so coaches' forms do not all look alike: cover on top (classic), photo on one
 * side (split), photo behind the whole page (immersive), or no photo and a big title (minimal).
 */
export type ContactFormStyle = 'CLASSIC' | 'SPLIT' | 'IMMERSIVE' | 'MINIMAL';
export const CONTACT_FORM_STYLES: ContactFormStyle[] = ['CLASSIC', 'SPLIT', 'IMMERSIVE', 'MINIMAL'];

export interface ContactQuestion {
  id: string;
  type: ContactQuestionType;
  label: string;
  help?: string | null;
  options: string[];
  required: boolean;
  /** Shown on the lead's line in Contacts (3 at most). */
  highlight: boolean;
  /** 'MESSAGE': the answer is also the lead's message. */
  role?: string | null;
  /** A rating's top, like the check-ins: 5 (stars) or 10. Null: saved before 2026-12-22, from 0 to 10. */
  scaleMax?: number | null;
  /**
   * Page by page (layout STEPS, 2026-12-24): not null when this question opens a new page, with the page's title
   * (may be empty). The first question always opens a page.
   */
  pageTitle?: string | null;
}

export interface ContactFormTemplate {
  key: 'SIMPLE' | 'APPLICATION' | string;
  layout: ContactFormLayout;
  phoneMode: 'off' | 'optional' | 'required';
  title: string;
  intro: string;
  questions: ContactQuestion[];
}

export interface ContactFormTemplates {
  templates: ContactFormTemplate[];
  readyQuestions: ContactQuestion[];
}

/** The kinds a coach picks from, named and ordered like the check-ins (one « Multiple choice », several answers as a box). */
export const CONTACT_PICKER_TYPES: ContactQuestionType[] = ['SHORT_TEXT', 'LONG_TEXT', 'SINGLE_CHOICE', 'SCALE', 'YES_NO', 'NUMBER'];

/** The marks a visitor can give: 1–5 (stars), 1–10, or 0–10 for a rating saved before 2026-12-22. */
export function scaleMarks(question: { scaleMax?: number | null }): number[] {
  const low = question.scaleMax ? 1 : 0;
  const high = question.scaleMax || 10;
  return Array.from({ length: high - low + 1 }, (_, i) => low + i);
}

export function hasChoices(type: ContactQuestionType): boolean {
  return type === 'SINGLE_CHOICE' || type === 'MULTI_CHOICE';
}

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
  /** The form asks the visitor for a phone number (chosen by the coach). */
  phoneShown?: boolean;
  /** The phone number must be given (only when it is asked). */
  phoneRequired?: boolean;
  /** Public form only: the Meta Pixel set in the coach's website builder. */
  metaPixelId?: string | null;
  /** Questions after name, e-mail and phone; a form saved before has one required « Message ». */
  questions?: ContactQuestion[];
  layout?: ContactFormLayout;
  intro?: string | null;
  /** « #RRGGBB », or null for YoCoach's blue. */
  accentColor?: string | null;
  /** Main color of the coach's own Branding (null when none): used when the form has no color of its own. */
  brandColor?: string | null;
  /** Logo of the coach's own Branding, shown instead of the initials. */
  brandLogo?: string | null;
  theme?: ContactFormTheme;
  /** Absent on a server from before: classic. */
  style?: ContactFormStyle;
}

export interface CoachContactFormPayload {
  slug: string;
  coverImage?: string;
  message: string;
  /** Absent: the saved language is kept. */
  language?: PageLanguage;
  published: boolean;
  /** Absent: the saved choice is kept. */
  phoneShown?: boolean;
  phoneRequired?: boolean;
  questions?: ContactQuestion[];
  /** The questions carry their page titles (a server from before ignores it). */
  pagesSent?: boolean;
  layout?: ContactFormLayout;
  /** Blank removes it. */
  intro?: string;
  /** Blank goes back to YoCoach's blue. */
  accentColor?: string;
  theme?: ContactFormTheme;
  style?: ContactFormStyle;
}

/** Contact form by ChatGPT / Claude (2026-12-24): the whole form the coach's linked AI prepared. */
export interface ContactFormAssistantDraft {
  template: 'SIMPLE' | 'APPLICATION';
  layout: ContactFormLayout;
  title: string;
  intro?: string;
  questions: ContactQuestion[];
  phoneMode: 'off' | 'optional' | 'required';
  style: ContactFormStyle;
  theme: ContactFormTheme;
  /** Null: the coach's Branding color. */
  accentColor?: string | null;
  language?: PageLanguage | null;
  createdAt?: string;
}

export interface ContactLeadAnswerPayload {
  questionId: string;
  values: string[];
}

export interface ContactLeadPayload {
  fullName: string;
  email: string;
  /** Older forms only; now the « Message » question's answer. */
  message?: string;
  answers?: ContactLeadAnswerPayload[];
  /** Only when the form asks for it. */
  phone?: string;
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

  /** Ready-made forms and questions, in the form's language. */
  getTemplates(language: PageLanguage): Observable<ContactFormTemplates> {
    return this.http.get<ContactFormTemplates>(`${this.baseUrl}/templates`, {
      headers: { 'X-Skip-Loader': 'true' },
      params: { language },
    });
  }

  /** The form ChatGPT / Claude prepared, or null. */
  getAssistantDraft(): Observable<ContactFormAssistantDraft | null> {
    return this.http.get<ContactFormAssistantDraft | null>(`${this.baseUrl}/me/assistant-draft`, {
      headers: { 'X-Skip-Loader': 'true' },
    });
  }

  /** The coach ignored it, or applied and saved it. */
  deleteAssistantDraft(): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/me/assistant-draft`, { headers: { 'X-Skip-Loader': 'true' } });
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
