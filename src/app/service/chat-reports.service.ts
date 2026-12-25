import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '@env/environment';

export type ChatReportStatus = 'NEW' | 'DONE' | 'REMOVED';

export interface ChatReport {
  id: string;
  conversationId: string;
  messageId?: string | null;
  messageExcerpt?: string | null;
  reportedUserId?: string | null;
  reportedName?: string | null;
  reporterId?: string;
  reporterName?: string | null;
  reporterEmail?: string | null;
  reason?: string | null;
  status: ChatReportStatus;
  createdAt: string;
  handledBy?: string | null;
  handledAt?: string | null;
}

export interface ChatReportPage {
  content: ChatReport[];
  totalElements: number;
  page: number;
  size: number;
  unread: number;
}

/** Messages audit 2026-12-25 (G5): « Signaler » from the apps, handled by administrators and Support within 24 h. */
@Injectable({ providedIn: 'root' })
export class ChatReportsService {
  constructor(private http: HttpClient) {}

  list(status: ChatReportStatus | '', page: number, size = 20) {
    let params = new HttpParams().set('page', page).set('size', size);
    if (status) params = params.set('status', status);
    return this.http.get<ChatReportPage>(`${environment.baseApiUrl}/api/admin/chat-reports`, { params });
  }

  mark(id: string, status: 'NEW' | 'DONE') {
    return this.http.patch<ChatReport>(`${environment.baseApiUrl}/api/admin/chat-reports/${id}`, { status });
  }

  removeMessage(id: string) {
    return this.http.post<ChatReport>(`${environment.baseApiUrl}/api/admin/chat-reports/${id}/remove-message`, {});
  }
}
