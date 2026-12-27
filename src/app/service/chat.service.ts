import { Injectable } from '@angular/core';
import {BehaviorSubject, forkJoin, Observable, of, Subject, throwError} from 'rxjs';
import {catchError, map, shareReplay, switchMap, timeout} from 'rxjs/operators';
import {Conversation} from "../components/chat/models/conversation";
import {HttpClient, HttpHeaders, HttpParams} from "@angular/common/http";
import {environment} from "@env/environment";
import {ChatMessage} from "../components/chat/models/chat-message";
import {PageDto} from "../models/pageDto";
import {ChatWebsocketService} from "./chat-websocket.service";
import {ClientService} from "./client.service";
import {TranslateService} from '@ngx-translate/core';

/** Message to all clients: received, not concerned (archived, paused, not joined), failed. */
export interface ChatBroadcastResult {
  sent: number;
  skipped: number;
  failed: number;
  /** Clients the message could not reach: « Retry » sends to them only (never to everyone again). */
  failedClientIds?: string[];
}

/** A message found by the search of the conversations (GET /api/chat/search). */
export interface ChatSearchHit {
  messageId: string;
  conversationId: string;
  content: string;
  createdAt: string;
  senderId: string;
  senderName?: string | null;
}

/** A random id for one sending (the same id sent twice is sent once by the server). */
export function newRequestId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* older browser */ }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

export interface AutoMessageSequenceDto {
  id: string;
  conversationId: string;
  ownerId?: string;
  name: string;
  date: string;
  time: string;
  timeZone?: string;
  createdAt?: string;
  messages: string[];
  items?: AutoMessageItemDto[];
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
  /** Stopped by YoCoach (status CANCELLED): the client is no longer coached, or the sending kept failing. */
  stoppedReason?: 'CLIENT_NOT_COACHED' | 'NOT_SENT' | string | null;
}

export interface AutoMessageItemDto {
  content: string;
  type: 'TEXT' | 'DOCUMENT' | string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentSize?: number;
}

export interface AutoMessageSequenceRequest {
  conversationId: string;
  name: string;
  date: string;
  time: string;
  timeZone?: string;
  messages: string[];
  items?: AutoMessageItemDto[];
}

@Injectable({
  providedIn: 'root'
})
export class ChatService {

  private apiUrl = environment.baseApiUrl+"/chat"

  private selectedConversationSubject =
    new BehaviorSubject<Conversation | null>(null);

  selectedConversation$ =
    this.selectedConversationSubject.asObservable();

  private conversationRefreshSubject = new Subject<string>();
  conversationRefresh$ = this.conversationRefreshSubject.asObservable();

  private conversationOpenedSubject = new BehaviorSubject<string | null>(null);
  conversationOpened$ = this.conversationOpenedSubject.asObservable();

  /** Opens the header chat panel on the private conversation with a client (started if there is none yet). */
  private panelClientSubject = new Subject<string>();
  panelClient$ = this.panelClientSubject.asObservable();


  /** A message of someone else arrived in the conversation on screen (it is marked read, see ChatUnreadService). */
  private messagesOnScreenSubject = new Subject<string>();
  messagesOnScreen$ = this.messagesOnScreenSubject.asObservable();

  constructor(private wsService: ChatWebsocketService,
              private http: HttpClient,
               private clientService: ClientService,
               private translate: TranslateService) {

    this.wsService.messages$.subscribe(data => {
      if (!data) return;
      if (data.senderId !== (sessionStorage.getItem('userId') || '') && this.isConversationShown(data.conversationId)) {
        this.messagesOnScreenSubject.next(data.conversationId);
      }

      const current = this.selectedConversationSubject.value;
      if (!current || current.id !== data.conversationId) return;

      const exists = current.messages.some(
        m => m.id === data.id
      );

      if (!exists) {
        this.selectedConversationSubject.next({
          ...current,
          messages: [...current.messages, data]
        });
      }
    });

  }


  openConversation(conversation: Conversation) {
    this.selectedConversationSubject.next(conversation);
  }

  /** Text prepared for the panel's conversation (a client's note quoted from the calendar), taken once. */
  private panelDraft: string | null = null;

  openPanelWithClient(clientId: string, draft?: string): void {
    if (!clientId) return;
    // Kept as is (not trimmed): a quote ends with an empty line where the coach writes.
    this.panelDraft = draft && draft.trim() ? draft : null;
    this.panelClientSubject.next(clientId);
  }

  takePanelDraft(): string | null {
    const draft = this.panelDraft;
    this.panelDraft = null;
    return draft;
  }

  requestConversationRefresh(conversationId?: string): void {
    if (conversationId) this.conversationRefreshSubject.next(conversationId);
  }

  notifyConversationOpened(conversationId: string | null): void {
    this.conversationOpenedSubject.next(conversationId);
  }

  getActiveConversationId(): string | null {
    return this.conversationOpenedSubject.value;
  }

  /**
   * Audit 2026-12-25 (n° 25): the conversation the person is reading right now (open in the Messages page, the header
   * panel or a client's profile, with the browser tab in front). Only its messages are marked read as they arrive:
   * the header panel marked read the messages of every other client too.
   */
  isConversationShown(conversationId: string | null | undefined): boolean {
    if (!conversationId || conversationId !== this.conversationOpenedSubject.value) return false;
    return typeof document === 'undefined' || document.visibilityState !== 'hidden';
  }

  sendMessage(conversationId: string, content: string, senderId: string): Observable<ChatMessage> {
    return this.http.post<ChatMessage>(`${this.apiUrl}/messages`, {
      conversationId,
      content,
      senderId,
      type: 'TEXT'
    }, {
      headers: new HttpHeaders({
        'X-Skip-Loader': 'true',
        'X-Skip-Toast': 'true'
      })
    });
  }

  getConversations(page: number = 0, size: number = 10): Observable<PageDto<Conversation>> {
    const params = new HttpParams()
      .set('page', page.toString())
      .set('size', size.toString());

    // The chat shows its own loading state (list, profile chat tab): no full-screen loader.
    const conversations$ = this.http.get<PageDto<Conversation>>(`${this.apiUrl}/conversations`, { params, headers: { 'X-Skip-Loader': 'true' } });
    if (!this.isClientUser()) return conversations$;

    const clientId = sessionStorage.getItem('userId') || '';
    if (!clientId) return of(this.emptyConversationPage(page, size));

    // The coach of the client and the conversations are read at the same time (they were read one after the other).
    return forkJoin({ coachId: this.coachOfClient(clientId), result: conversations$ }).pipe(
      switchMap(({ coachId, result: page$ }) => {
        if (!coachId) return of(this.emptyConversationPage(page, size));

        const scoped = (page$.content || []).filter(conversation =>
          conversation.isGroup
            ? conversation.coachId === coachId && !!conversation.memberIds?.includes(clientId)
            : conversation.clientId === clientId && conversation.coachId === coachId
        );
        // 2026-12-24: a new client sees the conversation with their coach at once, before the coach writes
        // (the list stayed empty until then). The server opens it, or returns the one that exists.
        const hasDirect = scoped.some(conversation => !conversation.isGroup);
        const withCoach$ = hasDirect || page !== 0
          ? of(scoped)
          : this.coachConversation(coachId, clientId).pipe(
              map(created => created && !scoped.some(item => item.id === created.id) ? [created, ...scoped] : scoped));

        return withCoach$.pipe(
          map(content => ({
            ...page$,
            content,
            totalElements: content.length,
            totalPages: content.length ? 1 : 0,
          }))
        );
      }),
      catchError(error => {
        console.error('Unable to scope client conversations to the current coach:', error);
        return of(this.emptyConversationPage(page, size));
      })
    );
  }

  /** Coach of the connected client, read once per session (silent: the chat has its own loading state). */
  private clientCoach$?: Observable<string>;
  private clientCoachFor = '';

  private coachOfClient(clientId: string): Observable<string> {
    if (!this.clientCoach$ || this.clientCoachFor !== clientId) {
      this.clientCoachFor = clientId;
      this.clientCoach$ = this.clientService.getClientById(clientId, true).pipe(
        map(client => client.coachId || client.coach?.id || ''),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      const request = this.clientCoach$;
      // A failed read is not kept: the next opening asks again.
      request.subscribe({ error: () => { if (this.clientCoach$ === request) this.clientCoach$ = undefined; } });
    }
    return this.clientCoach$;
  }

  /** A failed opening is tried again only after a while, not on every refresh of the list. */
  private coachConversationFailedAt = 0;

  private coachConversation(coachId: string, clientId: string): Observable<Conversation | null> {
    if (Date.now() - this.coachConversationFailedAt < 2 * 60 * 1000) return of(null);
    return this.http.post<Conversation>(`${this.apiUrl}/conversations`, { coachId, clientId }, {
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    }).pipe(
      map(conversation => conversation?.id ? conversation : null),
      catchError(() => {
        this.coachConversationFailedAt = Date.now();
        return of(null);
      })
    );
  }

  private isClientUser(): boolean {
    try {
      const roles = JSON.parse(sessionStorage.getItem('roles') || '[]');
      return Array.isArray(roles) && roles.includes('ROLE_CLIENT') && !roles.includes('ROLE_COACH');
    } catch {
      return false;
    }
  }

  private emptyConversationPage(page: number, size: number): PageDto<Conversation> {
    return { content: [], totalElements: 0, totalPages: 0, number: page, size };
  }
  getGroupConversations(page: number = 0, size: number = 10): Observable<PageDto<Conversation>> {
    const params = new HttpParams()
      .set('page', page.toString())
      .set('size', size.toString());

    return this.http.get<PageDto<Conversation>>(`${this.apiUrl}/group/conversations`, { params });
  }
  getGroupSuggestionsConversations(page: number = 0, size: number = 5): Observable<PageDto<Conversation> | any[]> {
    const params = new HttpParams()
      .set('page', page.toString())
      .set('size', size.toString());

    return this.http.get<PageDto<Conversation>| any[]>(`${this.apiUrl}/group/suggestions/conversations`, { params });
  }

  getGroupConversationsByAdherentId(adherentId: string): Observable<Conversation> {
    const params = new HttpParams()
      .set('adherentId', adherentId)

    return this.http.get<Conversation>(`${this.apiUrl}/group/conversations/by/adherent`, { params });
  }

  getMessages(
    conversationId: string,
    page: number,
    size = 20,
    skipLoader = false
  ): Observable<PageDto<ChatMessage>> {
    const params = new HttpParams()
      .set('page', page.toString())
      .set('size', size.toString())
      .set('_ts', Date.now().toString());

    return this.http.get<PageDto<ChatMessage>>(
      `${this.apiUrl}/messages/${conversationId}`,
      {
        params,
        headers: new HttpHeaders({
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          ...(skipLoader ? { 'X-Skip-Loader': 'true' } : {})
        })
      }
    );
  }

  createConversation(request: { coachId: string, clientId: string }): Observable<Conversation> {
    return this.http.post<Conversation>(`${this.apiUrl}/conversations`, request, { headers: { 'X-Skip-Loader': 'true' } });
  }

  createGroupConversation(request: { name: string, memberIds: string[] }): Observable<Conversation> {
    // The modal shows its own progress and error.
    return this.http.post<Conversation>(`${this.apiUrl}/group/conversations`, request, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  /**
   * One message, received by each client in their own private conversation (clientIds null: every active client).
   * The same requestId sent again within the hour sends nothing: the server gives the result of the first sending.
   */
  broadcastToClients(request: { content: string, clientIds: string[] | null, requestId: string }): Observable<ChatBroadcastResult> {
    return this.http.post<ChatBroadcastResult>(`${this.apiUrl}/broadcast`, request, { headers: { 'X-Skip-Loader': 'true' } });
  }

  addUserToConversation(conv: Conversation, userId: string): Observable<Conversation> {
    return this.http.post<Conversation>(
      `${this.apiUrl}/conversations/add-user`,
      {
        conversationId: conv.id,
        userId: userId
      },
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } }
    );
  }

  /** One conversation by its id (403 when the person is not in it): links to a conversation not in the list read. */
  getConversation(conversationId: string): Observable<Conversation> {
    return this.http.get<Conversation>(`${this.apiUrl}/conversations/${encodeURIComponent(conversationId)}`,
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  // ── Groups (the coach of the group only) ─────────────────────────────────
  renameGroup(conversationId: string, name: string): Observable<Conversation> {
    return this.http.patch<Conversation>(`${this.apiUrl}/conversations/${encodeURIComponent(conversationId)}`, { name },
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  removeGroupMember(conversationId: string, userId: string): Observable<Conversation> {
    return this.http.delete<Conversation>(
      `${this.apiUrl}/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(userId)}`,
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  /** The group leaves everyone's list (archived on the server, not erased). */
  deleteGroup(conversationId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/conversations/${encodeURIComponent(conversationId)}`,
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  // ── Search, unread ───────────────────────────────────────────────────────
  /** Messages whose text holds `q` (2 characters at least), newest first, in the conversations the person can open. */
  searchMessages(q: string, size = 30): Observable<ChatSearchHit[]> {
    const params = new HttpParams().set('q', q).set('size', String(size));
    return this.http.get<ChatSearchHit[]>(`${this.apiUrl}/search`, { params, headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } })
      .pipe(map((hits) => Array.isArray(hits) ? hits : []));
  }

  /** Unread messages per conversation (conversations at 0 are absent). */
  getUnreadCounts(): Observable<Record<string, number>> {
    return this.http.get<Record<string, number>>(`${this.apiUrl}/unread-counts`, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  /** The conversation is on screen: everything in it until now is read. */
  markConversationRead(conversationId: string): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/conversations/${encodeURIComponent(conversationId)}/read`, null,
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  /** 2026-12-27 « Vu »: when the other side last read the conversation. */
  getConversationReads(conversationId: string): Observable<{ userId: string; readAt: string }[]> {
    return this.http.get<{ userId: string; readAt: string }[]>(`${this.apiUrl}/conversations/${encodeURIComponent(conversationId)}/reads`,
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } })
      .pipe(map((reads) => Array.isArray(reads) ? reads : []));
  }

  /** 2026-12-27 « en train d'écrire »: the server sends it to the other members (2 s apart at most). */
  sendTyping(conversationId: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/conversations/${encodeURIComponent(conversationId)}/typing`, null,
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  uploadMessageAttachment(formData: FormData): Observable<ChatMessage> {
    const url = `${this.apiUrl}/messages/upload`;
    // Nothing of the message is written in the console (audit 2026-12-25): only the status of a failure.
    return this.http.post<ChatMessage>(url, formData, {
      headers: new HttpHeaders({
        'X-Skip-Loader': 'true',
        'X-Skip-Toast': 'true'
      })
    }).pipe(
      catchError((err) => {
        console.error('Chat upload failed, status', err?.status);
        return throwError(() => err);
      })
    );
  }

  uploadAttachment(
    conversationId: string,
    senderId: string,
    type: 'VOICE' | 'DOCUMENT',
    file: File,
    durationSeconds?: number,
    content?: string
  ): Observable<ChatMessage> {
    const formData = new FormData();
    formData.append('conversationId', conversationId);
    formData.append('senderId', senderId);
    formData.append('type', type);
    formData.append('file', file, file.name);

    const cleanContent = (content || '').trim();
    if (cleanContent) {
      formData.append('content', cleanContent);
    }

    if (durationSeconds != null) {
      formData.append('durationSeconds', String(durationSeconds));
    }

    return this.uploadMessageAttachment(formData);
  }


  downloadAttachment(attachmentUrl: string, downloadName?: string): Observable<Blob> {
    let params = new HttpParams().set('attachmentUrl', attachmentUrl);
    if (downloadName) {
      params = params.set('downloadName', downloadName);
    }

    return this.http.get(`${this.apiUrl}/messages/download`, {
      params,
      responseType: 'blob'
    }).pipe(
      catchError((err) => {
        console.error('Chat download failed, status', err?.status);
        return throwError(() => err);
      })
    );
  }

  private readonly attachmentBlobs = new Map<string, { at: number; blob$: Observable<Blob> }>();

  /** The attachment file of a message: downloaded once for 10 minutes, even when two components ask for it. */
  getMessageAttachmentBlob(messageId: string): Observable<Blob> {
    const known = this.attachmentBlobs.get(messageId);
    if (known && Date.now() - known.at < 10 * 60 * 1000) return known.blob$;
    const blob$ = this.fetchMessageAttachmentBlob(messageId).pipe(
      catchError((error) => { this.attachmentBlobs.delete(messageId); return throwError(() => error); }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.attachmentBlobs.set(messageId, { at: Date.now(), blob$ });
    return blob$;
  }

  private fetchMessageAttachmentBlob(messageId: string): Observable<Blob> {
    return this.http.get(
      `${this.apiUrl}/messages/${encodeURIComponent(messageId)}/attachment-content`,
      {
        responseType: 'blob',
        headers: new HttpHeaders({
          'X-Skip-Loader': 'true',
          'X-Skip-Toast': 'true',
          'Cache-Control': 'no-cache'
        })
      }
    ).pipe(timeout(10000));
  }

  /**
   * Signed media links of the messages: asked once per message for 10 minutes (the chat and the message list both
   * asked them, so each voice note / attachment was asked twice at every opening of a conversation).
   */
  private readonly mediaUrls = new Map<string, { at: number; url$: Observable<string> }>();

  private sharedMediaUrl(key: string, request: () => Observable<string>): Observable<string> {
    const known = this.mediaUrls.get(key);
    if (known && Date.now() - known.at < 10 * 60 * 1000) return known.url$;
    const url$ = request().pipe(
      catchError((error) => { this.mediaUrls.delete(key); return throwError(() => error); }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.mediaUrls.set(key, { at: Date.now(), url$ });
    return url$;
  }

  getMessageAttachmentUrl(messageId: string): Observable<string> {
    return this.sharedMediaUrl(`attachment:${messageId}`, () => this.http.get<{ url: string }>(
      `${this.apiUrl}/messages/${encodeURIComponent(messageId)}/attachment-url`,
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } }
    ).pipe(timeout(10000), map(response => response.url)));
  }

  getMessagePlaybackUrl(messageId: string): Observable<string> {
    return this.sharedMediaUrl(`playback:${messageId}`, () => this.http.get<{ url: string }>(
      `${this.apiUrl}/messages/${encodeURIComponent(messageId)}/playback-url`,
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } }
    ).pipe(map(response => response.url)));
  }

  getAutoMessageSequences(
    conversationId: string,
    skipLoader = false
  ): Observable<AutoMessageSequenceDto[]> {
    return this.http.get<AutoMessageSequenceDto[]>(
      `${this.apiUrl}/conversations/${conversationId}/auto-messages`,
      {
        // Read in the background at each opening: a refusal is never a red message (an assistant of the team).
        headers: skipLoader ? { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } : { 'X-Skip-Toast': 'true' }
      }
    );
  }

  createAutoMessageSequence(request: AutoMessageSequenceRequest): Observable<AutoMessageSequenceDto> {
    // The modal shows its own progress: no full-screen loader on the scheduled messages writes.
    return this.http.post<AutoMessageSequenceDto>(`${this.apiUrl}/auto-messages`, request, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  updateAutoMessageSequence(id: string, request: AutoMessageSequenceRequest): Observable<AutoMessageSequenceDto> {
    return this.http.put<AutoMessageSequenceDto>(`${this.apiUrl}/auto-messages/${id}`, request, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  deleteAutoMessageSequence(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/auto-messages/${id}`, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  uploadAutoMessageAttachment(file: File): Observable<AutoMessageItemDto> {
    const formData = new FormData();
    formData.append('type', 'DOCUMENT');
    formData.append('file', file, file.name);

    return this.http.post<AutoMessageItemDto>(`${this.apiUrl}/auto-messages/attachments`, formData, { headers: { 'X-Skip-Toast': 'true' } });
  }

  /**
   * The file of a scheduled message (stable link « /api/chat/files?objectPath=… »), read with the person's token:
   * an <img> on that link has no token and showed a broken picture. Kept 10 minutes.
   */
  private readonly storedFileBlobs = new Map<string, { at: number; blob$: Observable<Blob> }>();

  getStoredFileBlob(attachmentUrl: string): Observable<Blob> {
    const known = this.storedFileBlobs.get(attachmentUrl);
    if (known && Date.now() - known.at < 10 * 60 * 1000) return known.blob$;
    const params = new HttpParams().set('attachmentUrl', attachmentUrl);
    const blob$ = this.http.get(`${this.apiUrl}/messages/download`, {
      params, responseType: 'blob', headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    }).pipe(
      timeout(15000),
      catchError((error) => { this.storedFileBlobs.delete(attachmentUrl); return throwError(() => error); }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.storedFileBlobs.set(attachmentUrl, { at: Date.now(), blob$ });
    return blob$;
  }

}

