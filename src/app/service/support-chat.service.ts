import { Injectable, NgZone, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { TranslateService } from '@ngx-translate/core';
import { Observable, Subscription, map, tap } from 'rxjs';
import { environment } from '@env/environment';
import { AuthService } from '@config/auth.service';
import { ChatWebsocketService } from './chat-websocket.service';

export type SupportStatus = 'WAITING' | 'IN_PROGRESS' | 'CLOSED';
export type SupportEvent =
  | 'RECEIVED' | 'NEW_REQUEST' | 'JOINED' | 'HANDED_OVER' | 'CLOSED' | 'AUTO_CLOSED' | 'RESOLVED' | 'REOPENED';
export type SupportAuthor = 'COACH' | 'SUPPORT' | 'SYSTEM';

/** A line of the thread: a message of the coach or of the team, or a centered event line (« Amen a rejoint… »). */
export interface SupportLine {
  id: string;
  coachId: string;
  ticketId: string;
  authorId?: string | null;
  authorRole: SupportAuthor;
  authorName?: string | null;
  type: 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'EVENT';
  content?: string | null;
  event?: SupportEvent | null;
  /** RECEIVED: ONLINE when someone of the team had the Support page open. */
  detail?: string | null;
  attachmentName?: string | null;
  attachmentType?: string | null;
  attachmentSize?: number | null;
  hasAttachment?: boolean;
  createdAt: string;
  /** Site only: a message being sent (not yet back from the server), or one that failed. */
  pending?: boolean;
  failed?: boolean;
}

/** The request as the coach sees it. */
export interface SupportCoachTicket {
  id: string;
  status: SupportStatus;
  assigneeName?: string | null;
  assigneeOnline: boolean;
  openedAt?: string | null;
  closedAt?: string | null;
  closeReason?: 'AGENT' | 'AUTO' | null;
  answer?: 'RESOLVED' | 'NOT_RESOLVED' | null;
  rating?: number | null;
  /** Closed by the team, « C'est réglé ? » not answered yet. */
  awaitingAnswer: boolean;
  /** « Oui, merci » given, the faces not yet. */
  canRate: boolean;
}

interface SupportCoachThread {
  messages: SupportLine[];
  hasMore: boolean;
  ticket: SupportCoachTicket | null;
  supportLastReadAt?: string | null;
  teamOnline: boolean;
  unread: number;
}

/** Same as the server (SupportDeskService.MAX_MESSAGE). */
export const SUPPORT_CHAT_MAX = 4000;
/** Same as the server (ChatMessageValidator): 20 MB. */
export const SUPPORT_FILE_MAX = 20 * 1024 * 1024;

/**
 * Instants come as ISO text over HTTP and may come as numbers (seconds, or milliseconds) over the live channel: one
 * ISO text for the pages.
 */
export function supportDate(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value < 1_000_000_000_000 ? value * 1000 : value).toISOString();
  }
  if (typeof value === 'string' && value) {
    if (/^\d+(\.\d+)?$/.test(value)) return supportDate(Number(value));
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

export function normalizeSupportLine(raw: any): SupportLine {
  return { ...raw, createdAt: supportDate(raw?.createdAt) } as SupportLine;
}

export function normalizeCoachTicket(raw: any): SupportCoachTicket | null {
  if (!raw || !raw.id) return null;
  return {
    ...raw,
    openedAt: raw.openedAt != null ? supportDate(raw.openedAt) : null,
    closedAt: raw.closedAt != null ? supportDate(raw.closedAt) : null,
  } as SupportCoachTicket;
}

/** The link of the support notifications and e-mails (« /support », with or without a space). */
export function isSupportLink(url: string | null | undefined): boolean {
  if (!url) return false;
  const path = url.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0].replace(/\/+$/, '');
  return path === '/support';
}

/** Adds lines to a thread (oldest first), once each, in time order. */
export function mergeSupportLines(current: SupportLine[], incoming: SupportLine[]): SupportLine[] {
  const byId = new Map<string, SupportLine>();
  for (const line of current) byId.set(line.id, line);
  for (const line of incoming) byId.set(line.id, line);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * « Support YoCoach » (2027-01-02): the coach writes, an admin takes the request (« Amen, de l'équipe YoCoach, a
 * rejoint la conversation »), they talk live, the admin ends it (« C'est réglé ? »). One thread per account, kept
 * here for the whole visit: the window (app-support-chat) and the pinned row of Messages read the same state.
 */
@Injectable({ providedIn: 'root' })
export class SupportChatService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly ws = inject(ChatWebsocketService);
  private readonly translate = inject(TranslateService);
  private readonly zone = inject(NgZone);
  private readonly base = `${environment.baseApiUrl}/api/support`;

  /** The window is open: new lines are shown and read at once. */
  readonly open = signal(false);
  readonly lines = signal<SupportLine[]>([]);
  readonly ticket = signal<SupportCoachTicket | null>(null);
  readonly hasMore = signal(false);
  readonly loaded = signal(false);
  readonly loading = signal(false);
  readonly loadError = signal(false);
  readonly teamOnline = signal(false);
  readonly supportLastReadAt = signal<string | null>(null);
  readonly unread = signal(0);
  /** « Amen écrit… » for a few seconds after the team's typing signal. */
  readonly typingName = signal<string | null>(null);

  /** The coach's last message (for « Vu »). */
  readonly lastCoachLine = computed(() => {
    const lines = this.lines();
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].authorRole === 'COACH' && !lines[i].pending) return lines[i];
    }
    return null;
  });

  private started = false;
  private myId: string | null = null;
  private typingTimer: ReturnType<typeof setTimeout> | null = null;
  private unreadTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTypingSent = 0;
  private reconnected?: Subscription;
  private pendingSeq = 0;

  /** Once per visit, for a coach account: the live topic of his thread and the unread count. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    const roles: string[] = await this.auth.realRoles().catch(() => []);
    if (!roles.includes('ROLE_COACH')) return;
    this.myId = await this.auth.actorId();
    if (!this.myId) return;
    this.ws.subscribeToTopic(`/topic/support/${this.myId}`, body => this.onLive(body));
    this.reconnected = this.ws.reconnected$.subscribe(() => {
      if (this.open()) this.load();
      else this.refreshUnread();
    });
    this.refreshUnread();
  }

  /** Opens the window: loads the thread (the last 30 lines), marks it read. */
  show(): void {
    this.open.set(true);
    void this.start();
    this.load();
  }

  hide(): void {
    this.open.set(false);
    this.typingName.set(null);
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.http.get<SupportCoachThread>(`${this.base}/thread`, { params: { size: 30 } }).subscribe({
      next: thread => {
        const pending = this.lines().filter(line => line.pending || line.failed);
        this.lines.set(mergeSupportLines((thread.messages || []).map(normalizeSupportLine), pending));
        this.hasMore.set(!!thread.hasMore);
        this.ticket.set(normalizeCoachTicket(thread.ticket));
        this.teamOnline.set(!!thread.teamOnline);
        this.supportLastReadAt.set(thread.supportLastReadAt ? supportDate(thread.supportLastReadAt) : null);
        this.loaded.set(true);
        this.loading.set(false);
        if (this.open()) this.markRead();
        else this.unread.set(Number(thread.unread) || 0);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      },
    });
  }

  /** The older lines, above the first one shown. */
  loadOlder(): Observable<number> {
    const first = this.lines().find(line => !line.pending);
    const params = new HttpParams().set('size', 30).set('before', first ? first.createdAt : new Date().toISOString());
    return this.http.get<SupportCoachThread>(`${this.base}/thread`, { params }).pipe(
      map(thread => {
        const older = (thread.messages || []).map(normalizeSupportLine);
        this.lines.set(mergeSupportLines(this.lines(), older));
        this.hasMore.set(!!thread.hasMore);
        return older.length;
      }),
    );
  }

  refreshUnread(): void {
    this.http.get<{ count: number }>(`${this.base}/unread`).subscribe({
      next: res => this.unread.set(this.open() ? 0 : Number(res?.count) || 0),
      error: () => undefined,
    });
  }

  /** A text: shown at once (« Envoi… »), replaced by the server's line. */
  send(text: string): Observable<SupportLine> {
    const placeholder = this.placeholder({ type: 'TEXT', content: text });
    return this.http.post<SupportLine>(`${this.base}/messages`, { ...this.context(), content: text }).pipe(
      map(normalizeSupportLine),
      tap({
        next: line => this.settle(placeholder.id, line),
        error: () => this.fail(placeholder.id),
      }),
    );
  }

  /** A picture or a file, with an optional caption. */
  sendFile(file: File, caption: string): Observable<SupportLine> {
    const placeholder = this.placeholder({
      type: file.type.startsWith('image/') ? 'IMAGE' : 'DOCUMENT',
      content: caption || null,
      attachmentName: file.name,
      attachmentType: file.type,
      attachmentSize: file.size,
      hasAttachment: true,
    });
    const form = new FormData();
    form.append('file', file, file.name);
    if (caption) form.append('content', caption);
    const context = this.context();
    for (const [key, value] of Object.entries(context)) if (value) form.append(key, value);
    return this.http.post<SupportLine>(`${this.base}/messages/file`, form).pipe(
      map(normalizeSupportLine),
      tap({
        next: line => this.settle(placeholder.id, line),
        error: () => this.fail(placeholder.id),
      }),
    );
  }

  /** A failed line is taken away (its text goes back in the field). */
  dropFailed(id: string): void {
    this.lines.set(this.lines().filter(line => line.id !== id));
  }

  markRead(): void {
    this.unread.set(0);
    this.http.put<void>(`${this.base}/read`, {}).subscribe({ error: () => undefined });
  }

  /** At most every 3 seconds while the coach types. */
  typing(): void {
    const now = Date.now();
    if (now - this.lastTypingSent < 3000) return;
    this.lastTypingSent = now;
    this.http.post<void>(`${this.base}/typing`, {}).subscribe({ error: () => undefined });
  }

  /** « C'est réglé ? » — yes (then the faces) or no (the request goes back to the team). */
  answer(resolved: boolean): Observable<SupportCoachTicket | null> {
    const id = this.ticket()?.id;
    return this.http.post<SupportCoachTicket>(`${this.base}/tickets/${id}/answer`, { resolved }).pipe(
      map(normalizeCoachTicket),
      tap(ticket => this.ticket.set(ticket)),
    );
  }

  rate(rating: 1 | 2 | 3): Observable<SupportCoachTicket | null> {
    const id = this.ticket()?.id;
    return this.http.post<SupportCoachTicket>(`${this.base}/tickets/${id}/rating`, { rating }).pipe(
      map(normalizeCoachTicket),
      tap(ticket => this.ticket.set(ticket)),
    );
  }

  /** A short-lived address of a picture or a file of the thread. */
  fileUrl(messageId: string): Observable<string> {
    return this.http.get<{ url: string }>(`${this.base}/messages/${messageId}/file`).pipe(map(res => res.url));
  }

  private context(): Record<string, string> {
    return {
      page: (typeof window !== 'undefined' ? window.location.pathname : '').slice(0, 300),
      appVersion: '',
      platform: 'WEB',
      language: this.translate.currentLang || '',
    };
  }

  private placeholder(fields: Partial<SupportLine>): SupportLine {
    const line: SupportLine = {
      id: `pending-${++this.pendingSeq}`,
      coachId: this.myId || '',
      ticketId: this.ticket()?.id || '',
      authorRole: 'COACH',
      type: 'TEXT',
      createdAt: new Date().toISOString(),
      pending: true,
      ...fields,
    };
    this.lines.set([...this.lines(), line]);
    return line;
  }

  private settle(placeholderId: string, line: SupportLine): void {
    this.lines.set(mergeSupportLines(this.lines().filter(l => l.id !== placeholderId), [line]));
  }

  private fail(placeholderId: string): void {
    this.lines.set(this.lines().map(l => (l.id === placeholderId ? { ...l, pending: false, failed: true } : l)));
  }

  private onLive(body: string): void {
    let event: any;
    try {
      event = JSON.parse(body);
    } catch {
      return;
    }
    if (!event || typeof event.kind !== 'string') return;
    this.zone.run(() => {
      switch (event.kind) {
        case 'MESSAGE': {
          if (!event.message?.id) return;
          const line = normalizeSupportLine(event.message);
          if (!this.open()) {
            if (line.authorRole !== 'COACH') this.scheduleUnreadRefresh();
            if (this.loaded()) this.lines.set(mergeSupportLines(this.lines(), [line]));
            return;
          }
          // A line sent from this window comes back here before the answer of the POST: the placeholder goes.
          const lines = line.authorRole === 'COACH'
            ? this.lines().filter(l => !(l.pending && l.content === line.content && l.type === line.type))
            : this.lines();
          this.lines.set(mergeSupportLines(lines, [line]));
          if (line.authorRole === 'SUPPORT') this.typingName.set(null);
          if (line.authorRole !== 'COACH') this.markRead();
          return;
        }
        case 'TICKET':
          this.ticket.set(normalizeCoachTicket(event.ticket));
          return;
        case 'TYPING':
          if (event.side !== 'SUPPORT' || !this.open()) return;
          this.typingName.set(event.name || this.translate.instant('SUPPORT_CHAT.TEAM'));
          if (this.typingTimer) clearTimeout(this.typingTimer);
          this.typingTimer = setTimeout(() => this.typingName.set(null), 4000);
          return;
        case 'READ':
          if (event.side === 'SUPPORT' && event.at != null) this.supportLastReadAt.set(supportDate(event.at));
          return;
      }
    });
  }

  /** The count comes from the server (it knows what was already read on another device). */
  private scheduleUnreadRefresh(): void {
    if (this.unreadTimer) clearTimeout(this.unreadTimer);
    this.unreadTimer = setTimeout(() => this.refreshUnread(), 400);
  }
}
