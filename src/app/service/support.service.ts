import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject } from 'rxjs';
import { environment } from '@env/environment';

export type SupportTopic = 'BUG' | 'QUESTION' | 'BILLING' | 'IDEA' | 'OTHER';

export interface SupportMessage {
  topic: SupportTopic;
  message: string;
  page: string;
  appVersion: string;
  browser: string;
  language: string;
}

/** Same as the server (SupportMessageService.MAX_MESSAGE). */
export const SUPPORT_MESSAGE_MAX = 4000;

/**
 * « Aide » (2026-12-15): the coach writes to YoCoach support without leaving the site. The window is placed once in
 * the main layout (`app-support-dialog`); any page opens it with {@link open}. The server emails the message to the
 * support address, « Reply » there answers the coach.
 */
@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly openState = new BehaviorSubject(false);
  readonly isOpen$ = this.openState.asObservable();

  constructor(private http: HttpClient) {}

  open(): void {
    this.openState.next(true);
  }

  close(): void {
    this.openState.next(false);
  }

  send(message: SupportMessage) {
    return this.http.post<void>(`${environment.baseApiUrl}/api/support/message`, message);
  }
}
