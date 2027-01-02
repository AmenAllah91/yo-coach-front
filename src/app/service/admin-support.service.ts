import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { BehaviorSubject, Observable, map, tap } from 'rxjs';
import { environment } from '@env/environment';
import { ChatWebsocketService } from './chat-websocket.service';
import { SupportLine, SupportStatus, normalizeSupportLine, supportDate } from './support-chat.service';

export type DeskView = 'waiting' | 'mine' | 'in_progress' | 'closed';

/** A request in the team's list (SupportDeskService.DeskTicket). */
export interface DeskTicket {
  id: string;
  coachId: string;
  coachName?: string | null;
  coachEmail?: string | null;
  status: SupportStatus;
  subject?: string | null;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
  lastFrom?: 'COACH' | 'SUPPORT' | null;
  waitingSince?: string | null;
  unreadForSupport: number;
  assigneeId?: string | null;
  assigneeName?: string | null;
  assigneeOnline: boolean;
  previousAssigneeName?: string | null;
  openedAt?: string | null;
  takenAt?: string | null;
  closedAt?: string | null;
  closeReason?: 'AGENT' | 'AUTO' | null;
  answer?: 'RESOLVED' | 'NOT_RESOLVED' | null;
  rating?: number | null;
  reopenedCount: number;
  page?: string | null;
  appVersion?: string | null;
  platform?: string | null;
  language?: string | null;
}

export interface DeskCoach {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  timeZone?: string;
  activated?: boolean;
  banned?: boolean;
  roles?: string[];
  requests?: number;
}

export interface DeskDetail {
  ticket: DeskTicket;
  coach: DeskCoach;
  coachLastReadAt?: string | null;
}

export interface DeskCounts {
  waiting: number;
  inProgress: number;
  mine: number;
  unreadMine: number;
}

export interface TeamMember {
  id: string;
  name: string;
  online: boolean;
}

const TICKET_DATES: (keyof DeskTicket)[] = ['lastMessageAt', 'waitingSince', 'openedAt', 'takenAt', 'closedAt'];

export function normalizeDeskTicket(raw: any): DeskTicket {
  const ticket = { ...raw } as any;
  for (const key of TICKET_DATES) if (ticket[key] != null) ticket[key] = supportDate(ticket[key]);
  return ticket as DeskTicket;
}

/**
 * Admin › Support (2027-01-02): the coaches' requests for administrators and Support. The page listens to
 * `/topic/support-desk` (the coach sees « en ligne » while someone has it open) and to the thread of the request it
 * shows; the menu badge counts the requests nobody took, read every minute.
 */
@Injectable({ providedIn: 'root' })
export class AdminSupportService {
  private readonly http = inject(HttpClient);
  private readonly ws = inject(ChatWebsocketService);
  private readonly base = `${environment.baseApiUrl}/api/admin/support`;

  readonly counts$ = new BehaviorSubject<DeskCounts | null>(null);

  list(view: DeskView, page = 0, size = 50): Observable<DeskTicket[]> {
    const params = new HttpParams().set('view', view).set('page', page).set('size', size);
    return this.http.get<any[]>(`${this.base}/tickets`, { params }).pipe(map(list => (list || []).map(normalizeDeskTicket)));
  }

  refreshCounts(): void {
    this.http.get<DeskCounts>(`${this.base}/counts`).subscribe({ next: counts => this.counts$.next(counts), error: () => undefined });
  }

  detail(ticketId: string): Observable<DeskDetail> {
    return this.http.get<any>(`${this.base}/tickets/${ticketId}`).pipe(map(detail => ({
      ticket: normalizeDeskTicket(detail.ticket),
      coach: detail.coach || {},
      coachLastReadAt: detail.coachLastReadAt != null ? supportDate(detail.coachLastReadAt) : null,
    })));
  }

  messages(coachId: string, before?: string | null, size = 40): Observable<{ messages: SupportLine[]; hasMore: boolean }> {
    let params = new HttpParams().set('size', size);
    if (before) params = params.set('before', before);
    return this.http.get<any>(`${this.base}/threads/${coachId}/messages`, { params }).pipe(map(page => ({
      messages: (page?.messages || []).map(normalizeSupportLine),
      hasMore: !!page?.hasMore,
    })));
  }

  take(ticketId: string, force = false): Observable<DeskTicket> {
    return this.http.post<any>(`${this.base}/tickets/${ticketId}/take`, { force }).pipe(map(normalizeDeskTicket), tap(() => this.refreshCounts()));
  }

  handOver(ticketId: string, to: string): Observable<DeskTicket> {
    return this.http.post<any>(`${this.base}/tickets/${ticketId}/hand-over`, { to }).pipe(map(normalizeDeskTicket), tap(() => this.refreshCounts()));
  }

  close(ticketId: string): Observable<DeskTicket> {
    return this.http.post<any>(`${this.base}/tickets/${ticketId}/close`, {}).pipe(map(normalizeDeskTicket), tap(() => this.refreshCounts()));
  }

  send(ticketId: string, content: string): Observable<SupportLine> {
    return this.http.post<any>(`${this.base}/tickets/${ticketId}/messages`, { content }).pipe(map(normalizeSupportLine));
  }

  sendFile(ticketId: string, file: File, caption: string): Observable<SupportLine> {
    const form = new FormData();
    form.append('file', file, file.name);
    if (caption) form.append('content', caption);
    return this.http.post<any>(`${this.base}/tickets/${ticketId}/messages/file`, form).pipe(map(normalizeSupportLine));
  }

  read(ticketId: string): void {
    this.http.put<void>(`${this.base}/tickets/${ticketId}/read`, {}).subscribe({ next: () => this.refreshCounts(), error: () => undefined });
  }

  typing(ticketId: string): void {
    this.http.post<void>(`${this.base}/tickets/${ticketId}/typing`, {}).subscribe({ error: () => undefined });
  }

  team(): Observable<TeamMember[]> {
    return this.http.get<TeamMember[]>(`${this.base}/team`);
  }

  fileUrl(messageId: string): Observable<string> {
    return this.http.get<{ url: string }>(`${this.base}/messages/${messageId}/file`).pipe(map(res => res.url));
  }

  /** The desk topic: every change of a request. Subscribing marks the person « en ligne » for the coaches. */
  listenDesk(handler: (event: any) => void): void {
    this.ws.subscribeToTopic('/topic/support-desk', body => {
      try { handler(JSON.parse(body)); } catch { /* not a support event */ }
    });
  }

  stopDesk(): void {
    this.ws.unsubscribeFromTopic('/topic/support-desk');
  }

  /** The thread of one coach: his messages, « écrit… », « Vu ». */
  listenThread(coachId: string, handler: (event: any) => void): void {
    this.ws.subscribeToTopic(`/topic/support/${coachId}`, body => {
      try { handler(JSON.parse(body)); } catch { /* not a support event */ }
    });
  }

  stopThread(coachId: string): void {
    this.ws.unsubscribeFromTopic(`/topic/support/${coachId}`);
  }
}
