import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { BehaviorSubject } from 'rxjs';
import { environment } from '@env/environment';

export type FeedbackMood = 'GOOD' | 'OK' | 'BAD';
export type FeedbackStatus = 'NEW' | 'READ' | 'DONE';

export interface AppFeedback {
  id: string;
  mood?: FeedbackMood | null;
  message?: string | null;
  page?: string | null;
  source?: string | null;
  userId?: string;
  userName?: string | null;
  userEmail?: string | null;
  userRole?: 'COACH' | 'CLIENT' | 'OTHER' | null;
  status: FeedbackStatus;
  createdAt: string;
  handledBy?: string | null;
  handledAt?: string | null;
}

export interface AppFeedbackPage {
  content: AppFeedback[];
  totalElements: number;
  page: number;
  size: number;
  unread: number;
}

/** Same as the server (AppFeedbackService.MAX_MESSAGE). */
export const FEEDBACK_MESSAGE_MAX = 2000;

/**
 * « Ton avis » (2026-12-14): a face and, if wanted, a few words. The window is placed once in the main layout and is
 * only opened by the person (account menu); it never opens by itself.
 */
@Injectable({ providedIn: 'root' })
export class AppFeedbackService {
  private readonly openState = new BehaviorSubject(false);
  readonly isOpen$ = this.openState.asObservable();

  constructor(private http: HttpClient) {}

  open(): void { this.openState.next(true); }
  close(): void { this.openState.next(false); }

  send(body: { mood: FeedbackMood | null; message: string | null; page: string }) {
    return this.http.post<void>(`${environment.baseApiUrl}/api/app-feedback`, { ...body, source: 'web' });
  }

  list(status: FeedbackStatus | '' , page: number, size = 20) {
    let params = new HttpParams().set('page', page).set('size', size);
    if (status) params = params.set('status', status);
    return this.http.get<AppFeedbackPage>(`${environment.baseApiUrl}/api/admin/app-feedback`, { params });
  }

  mark(id: string, status: FeedbackStatus) {
    return this.http.patch<AppFeedback>(`${environment.baseApiUrl}/api/admin/app-feedback/${id}`, { status });
  }
}
