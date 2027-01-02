import { Injectable, NgZone } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { Client, StompSubscription } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import { AuthService } from '@config/auth.service';
import { environment } from '@env/environment';
import {ChatMessage} from "../components/chat/models/chat-message";

/** 2026-12-27: « Vu » (READ) and « en train d'écrire » (TYPING) of a conversation, on its own live topic. */
export interface ChatLiveEvent {
  kind: 'READ' | 'TYPING';
  conversationId: string;
  userId: string;
  readAt?: string;
  at?: string;
  /**
   * Équipe 2026-12-29: an assistant writing in the head coach's conversation (`userId` stays the head coach): who
   * types, and his name for « Sami écrit… ».
   */
  actorId?: string | null;
  actorName?: string | null;
}

export interface ChatEvent {
  conversationId: string;
  message: any;
}

@Injectable({ providedIn: 'root' })
export class ChatWebsocketService {

  private CHAT_WS_URL = environment.baseApiUrl + '/ws';

  private stompClient!: Client;
  private conversationSubscriptions = new Map<string, StompSubscription>();
  private liveSubscriptions = new Map<string, StompSubscription>();
  private trackedConversationIds = new Set<string>();
  /** Other topics (the user's own ringing topic): subscribed again after each reconnection. */
  private topicHandlers = new Map<string, (body: string) => void>();
  private topicSubscriptions = new Map<string, StompSubscription>();

  // Messages audit 2026-12-25 (moyen 1): a plain Subject. The BehaviorSubject gave the last message again to every new
  // messages screen, which counted it as new: « 1 unread » came back, +1 at each return to Messages.
  private messageSubject = new Subject<ChatMessage | null>();
  public readonly messages$: Observable<ChatMessage | null> =
    this.messageSubject.asObservable();

  private liveSubject = new Subject<ChatLiveEvent>();
  public readonly live$: Observable<ChatLiveEvent> = this.liveSubject.asObservable();

  /** Emits after each reconnection (not the first connection): what was sent meanwhile is not replayed by the broker. */
  private reconnectedSubject = new Subject<void>();
  public readonly reconnected$: Observable<void> = this.reconnectedSubject.asObservable();
  private wasConnected = false;

  constructor(
    private authService: AuthService,
    private ngZone: NgZone
  ) {
    this.connect();
  }

  private async connect(): Promise<void> {
    const token = await this.authService.getToken();

    this.stompClient = new Client({
      webSocketFactory: () => new SockJS(this.CHAT_WS_URL),
      connectHeaders: {
        Authorization: `Bearer ${token}`
      },
      reconnectDelay: 5000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
      // 2026-12-25: the server refuses an expired token at CONNECT (it accepted one before): take a fresh one at
      // each (re)connection, like the notifications socket; the one read above expires after a few minutes.
      beforeConnect: async () => {
        try {
          await this.authService.updateToken(); // renewed if it expires within 20 s (no HTTP call may have done it)
          const fresh = await this.authService.getToken();
          if (fresh && this.stompClient) this.stompClient.connectHeaders = { Authorization: `Bearer ${fresh}` };
        } catch (error) {
          console.error('[CHAT] token refresh failed', error);
        }
      }
    });

    this.stompClient.onConnect = () => {
      // A reconnection drops every subscription: the conversations and the other topics are subscribed again.
      this.conversationSubscriptions.clear();
      this.liveSubscriptions.clear();
      this.topicSubscriptions.clear();
      this.subscribeTrackedConversations();
      this.subscribeTrackedTopics();
      if (this.wasConnected) this.ngZone.run(() => this.reconnectedSubject.next());
      this.wasConnected = true;
    };

    this.stompClient.activate();
  }

  subscribeToConversation(conversationId: string): void {
    if (!conversationId) return;

    this.trackedConversationIds.add(conversationId);

    if (!this.stompClient?.connected) {
      return;
    }

    if (this.conversationSubscriptions.has(conversationId)) return;


    this.conversationSubscriptions.set(
      conversationId,
      this.stompClient.subscribe(
        `/topic/conversation/${conversationId}`,
        frame => this.handleFrame(conversationId, frame)
      )
    );    this.subscribeLive(conversationId);
  }

  /** « Vu » and « en train d'écrire »: a topic apart, the apps already published would show its events as empty messages. */
  private subscribeLive(conversationId: string): void {
    if (!this.stompClient?.connected || this.liveSubscriptions.has(conversationId)) return;
    this.liveSubscriptions.set(conversationId, this.stompClient.subscribe(
      `/topic/conversation-live/${conversationId}`,
      frame => {
        let event: ChatLiveEvent | null = null;
        try { event = JSON.parse(frame.body); } catch { return; }
        if (!event || (event.kind !== 'READ' && event.kind !== 'TYPING') || !event.userId) return;
        const live = { ...event, conversationId: event.conversationId || conversationId };
        this.ngZone.run(() => this.liveSubject.next(live));
      }
    ));
  }

  private subscribeTrackedConversations(): void {
    if (!this.stompClient?.connected) return;

    for (const conversationId of this.trackedConversationIds) {
      this.subscribeLive(conversationId);
      if (this.conversationSubscriptions.has(conversationId)) continue;


      this.conversationSubscriptions.set(
        conversationId,
        this.stompClient.subscribe(
          `/topic/conversation/${conversationId}`,
          frame => this.handleFrame(conversationId, frame)
        )
      );
    }
  }

  /**
   * Any other topic of the chat broker (the user's own ringing topic `/topic/calls/{userId}`). The handler runs in the
   * Angular zone; the subscription survives reconnections.
   */
  subscribeToTopic(destination: string, handler: (body: string) => void): void {
    if (!destination) return;
    this.topicHandlers.set(destination, handler);
    this.subscribeTrackedTopics();
  }

  /** Stops a topic of {@link subscribeToTopic} (« Support »: the thread of the request the team has open). */
  unsubscribeFromTopic(destination: string): void {
    this.topicHandlers.delete(destination);
    this.topicSubscriptions.get(destination)?.unsubscribe();
    this.topicSubscriptions.delete(destination);
  }

  private subscribeTrackedTopics(): void {
    if (!this.stompClient?.connected) return;
    for (const [destination, handler] of this.topicHandlers) {
      if (this.topicSubscriptions.has(destination)) continue;
      this.topicSubscriptions.set(destination, this.stompClient.subscribe(destination, frame =>
        this.ngZone.run(() => handler(frame.body))));
    }
  }

  private handleFrame(conversationId: string, frame: any): void {
    const backendMessage = JSON.parse(frame.body);
    const createdAt = this.normalizeCreatedAt(backendMessage.createdAt);
    const messageId = backendMessage.id
      || backendMessage._id
      || `ws-${conversationId}-${backendMessage.senderId}-${createdAt}-${backendMessage.content || ''}`;

    const chatMessage: ChatMessage = {
      id: messageId,
      senderId: backendMessage.senderId,
      content: backendMessage.content,
      createdAt,
      conversationId: backendMessage.conversationId || conversationId,
      type: backendMessage.type || 'TEXT',
      attachmentUrl: backendMessage.attachmentUrl,
      attachmentName: backendMessage.attachmentName,
      attachmentType: backendMessage.attachmentType,
      attachmentSize: backendMessage.attachmentSize,
      durationSeconds: backendMessage.durationSeconds,
      senderName: backendMessage.senderName,
      senderRole: backendMessage.senderRole,
      removed: backendMessage.removed === true,
    };

    this.ngZone.run(() => {
      this.messageSubject.next(chatMessage);
    });
  }

  private normalizeCreatedAt(value: unknown): string {
    if (typeof value === 'number') {
      const milliseconds = value < 1_000_000_000_000 ? value * 1000 : value;
      return new Date(milliseconds).toISOString();
    }

    if (Array.isArray(value) && value.length >= 3) {
      const [year, month, day, hour = 0, minute = 0, second = 0] = value.map(Number);
      return new Date(year, month - 1, day, hour, minute, second).toISOString();
    }

    if (typeof value === 'string' && value) {
      const numericValue = Number(value);
      if (!Number.isNaN(numericValue) && /^\d+(\.\d+)?$/.test(value)) {
        const milliseconds = numericValue < 1_000_000_000_000 ? numericValue * 1000 : numericValue;
        return new Date(milliseconds).toISOString();
      }

      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    }

    return new Date().toISOString();
  }

  disconnect(): void {
    this.conversationSubscriptions.forEach(subscription => subscription?.unsubscribe());
    this.conversationSubscriptions.clear();
    this.liveSubscriptions.forEach(subscription => subscription?.unsubscribe());
    this.liveSubscriptions.clear();
    this.stompClient?.deactivate();
  }
}
