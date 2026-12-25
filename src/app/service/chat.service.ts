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


  constructor(private wsService: ChatWebsocketService,
              private http: HttpClient,
               private clientService: ClientService,
               private translate: TranslateService) {

    this.wsService.messages$.subscribe(data => {
      if (!data) return;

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
    return this.http.post<Conversation>(`${this.apiUrl}/group/conversations`, request);
  }

  /** One message, received by each client in their own private conversation (clientIds null: every active client). */
  broadcastToClients(request: { content: string, clientIds: string[] | null }): Observable<ChatBroadcastResult> {
    return this.http.post<ChatBroadcastResult>(`${this.apiUrl}/broadcast`, request, { headers: { 'X-Skip-Loader': 'true' } });
  }

  addUserToConversation(conv: Conversation, userId: string): Observable<any> {
    return this.http.post(
      `${this.apiUrl}/conversations/add-user`,
      {
        conversationId: conv.id,
        userId: userId
      }
    );
  }

  uploadMessageAttachment(formData: FormData): Observable<ChatMessage> {
    const url = `${this.apiUrl}/messages/upload`;

    console.log('UPLOAD URL =', url);

    formData.forEach((value, key) => {
      console.log('UPLOAD FIELD:', key, value);
    });

    return this.http.post<ChatMessage>(url, formData, {
      headers: new HttpHeaders({
        'X-Skip-Loader': 'true',
        'X-Skip-Toast': 'true'
      })
    }).pipe(
      catchError((err) => {
        console.error('UPLOAD ERROR STATUS =', err.status);
        console.error('UPLOAD ERROR URL =', err.url);
        console.error('UPLOAD ERROR MESSAGE =', err.message);
        console.error('UPLOAD ERROR BODY =', err.error);
        console.error('UPLOAD ERROR FULL =', err);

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
        console.error('DOWNLOAD ERROR STATUS =', err.status);
        console.error('DOWNLOAD ERROR URL =', err.url);
        console.error('DOWNLOAD ERROR MESSAGE =', err.message);
        console.error('DOWNLOAD ERROR BODY =', err.error);
        console.error('DOWNLOAD ERROR FULL =', err);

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
        headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {}
      }
    );
  }

  createAutoMessageSequence(request: AutoMessageSequenceRequest): Observable<AutoMessageSequenceDto> {
    // The modal shows its own progress: no full-screen loader on the scheduled messages writes.
    return this.http.post<AutoMessageSequenceDto>(`${this.apiUrl}/auto-messages`, request, { headers: { 'X-Skip-Loader': 'true' } });
  }

  updateAutoMessageSequence(id: string, request: AutoMessageSequenceRequest): Observable<AutoMessageSequenceDto> {
    return this.http.put<AutoMessageSequenceDto>(`${this.apiUrl}/auto-messages/${id}`, request, { headers: { 'X-Skip-Loader': 'true' } });
  }

  deleteAutoMessageSequence(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/auto-messages/${id}`, { headers: { 'X-Skip-Loader': 'true' } });
  }

  uploadAutoMessageAttachment(file: File): Observable<AutoMessageItemDto> {
    const formData = new FormData();
    formData.append('type', 'DOCUMENT');
    formData.append('file', file, file.name);

    return this.http.post<AutoMessageItemDto>(`${this.apiUrl}/auto-messages/attachments`, formData);
  }

}

