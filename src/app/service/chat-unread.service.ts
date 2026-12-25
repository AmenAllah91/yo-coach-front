import {Injectable, OnDestroy} from '@angular/core';
import {BehaviorSubject, Subject, timer} from 'rxjs';
import {takeUntil} from 'rxjs/operators';
import {NotificationService} from "./notification.service";
import {WebsocketService} from "./websocket.service";
import {Notification} from "../models/notification";
import {ChatService} from "./chat.service";

/**
 * Unread messages per conversation.
 *
 * Messages audit 2026-12-25: the counts come from the server (GET /api/chat/unread-counts: the messages of the others
 * received after the last « read » of the conversation), no longer from the 100 latest notifications (an older unread
 * message was never counted). Opening a conversation, and a message arriving while it is on screen, mark it read
 * (PUT /api/chat/conversations/{id}/read). The message notifications are still marked seen, for the bell.
 * A server without the new route (404): the counts are made from the notifications as before.
 */
@Injectable({
  providedIn: 'root'
})
export class ChatUnreadService implements OnDestroy {

  private readonly unreadCountsSubject = new BehaviorSubject<Map<string, number>>(new Map());
  readonly unreadCounts$ = this.unreadCountsSubject.asObservable();

  /** null until the first answer, then true (read) or false (failed). */
  private readonly syncedSubject = new BehaviorSubject<boolean | null>(null);
  readonly synced$ = this.syncedSubject.asObservable();

  private readonly destroy$ = new Subject<void>();
  private notificationCache: Notification[] = [];
  /** false once the server answered that it has no unread-counts route: counted from the notifications. */
  private serverCounts = true;
  /** Conversations marked read just now: their count stays 0 until the server answer catches up. */
  private readonly readAt = new Map<string, number>();
  private readonly readTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private refreshTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private notificationService: NotificationService,
    private webSocketService: WebsocketService,
    private chatService: ChatService
  ) {
    this.sync();
    timer(5000, 5000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.syncCounts());
    // The notifications serve the bell (marked seen with the conversation): read less often.
    timer(30000, 30000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.syncNotifications());

    this.webSocketService.notification$
      .pipe(takeUntil(this.destroy$))
      .subscribe(notification => {
        if (!notification || notification.notificationType !== 'PUSH_NOTIF_MESSAGE') return;
        this.upsertNotification(notification);
        const conversationId = notification.entityId as string | undefined;
        if (conversationId && this.chatService.isConversationShown(conversationId)) {
          this.markConversationRead(conversationId);
          return;
        }
        if (!this.serverCounts) {
          this.recomputeFromNotifications();
          return;
        }
        if (conversationId) {
          const counts = new Map(this.unreadCountsSubject.value);
          counts.set(conversationId, (counts.get(conversationId) || 0) + 1);
          this.unreadCountsSubject.next(counts);
        }
        this.scheduleRefresh();
      });

    // A message arriving in the conversation on screen is read at once (the count of the server stays right).
    this.chatService.messagesOnScreen$
      .pipe(takeUntil(this.destroy$))
      .subscribe(conversationId => this.markConversationRead(conversationId));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.readTimers.forEach(timer => clearTimeout(timer));
    clearTimeout(this.refreshTimer);
  }

  /**
   * The conversation is on screen: read on the server (a burst of calls is grouped), its notifications seen (bell),
   * its count 0 at once.
   */
  markConversationRead(conversationId: string): void {
    if (!conversationId) return;
    this.readAt.set(conversationId, Date.now());

    clearTimeout(this.readTimers.get(conversationId));
    this.readTimers.set(conversationId, setTimeout(() => {
      this.readTimers.delete(conversationId);
      this.chatService.markConversationRead(conversationId)
        .pipe(takeUntil(this.destroy$))
        .subscribe({ error: () => undefined });
    }, 400));

    const relatedIds = this.notificationCache
      .filter(n =>
        !n.seen &&
        n.notificationType === 'PUSH_NOTIF_MESSAGE' &&
        n.entityId === conversationId &&
        !!n.id
      )
      .map(n => n.id as string);

    if (relatedIds.length) {
      this.notificationService.markNotificationsAsSeen(relatedIds)
        .pipe(takeUntil(this.destroy$))
        .subscribe(() => {});
      this.webSocketService.markNotificationsAsSeen(relatedIds);
    }

    this.notificationCache.forEach(n => {
      if (n.entityId === conversationId) n.seen = true;
    });

    const counts = new Map(this.unreadCountsSubject.value);
    if (counts.has(conversationId)) {
      counts.delete(conversationId);
      this.unreadCountsSubject.next(counts);
    }
  }

  getUnreadCount(conversationId: string): number {
    return this.unreadCountsSubject.value.get(conversationId) || 0;
  }

  /** Reads the unread messages again now (dashboard "Retry"). */
  refresh(): void {
    this.sync();
  }

  private sync(): void {
    this.syncNotifications();
    this.syncCounts();
  }

  private scheduleRefresh(): void {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.syncCounts(), 1000);
  }

  private syncCounts(): void {
    if (!sessionStorage.getItem('userId')) return;
    if (!this.serverCounts) {
      this.syncNotifications();
      return;
    }
    this.chatService.getUnreadCounts()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (raw) => {
          const counts = new Map<string, number>();
          const now = Date.now();
          for (const [conversationId, value] of Object.entries(raw || {})) {
            const count = Number(value) || 0;
            if (count <= 0) continue;
            // Read on screen a moment ago: the server may not have stored it yet.
            const readAt = this.readAt.get(conversationId);
            if ((readAt && now - readAt < 4000) || this.chatService.isConversationShown(conversationId)) continue;
            counts.set(conversationId, count);
          }
          this.unreadCountsSubject.next(counts);
          this.syncedSubject.next(true);
        },
        error: (error) => {
          if (error?.status === 404) {
            this.serverCounts = false;
            this.recomputeFromNotifications();
            return;
          }
          if (this.syncedSubject.value !== true) this.syncedSubject.next(false);
        }
      });
  }

  private syncNotifications(): void {
    const userId = sessionStorage.getItem('userId');
    if (!userId) return;

    this.notificationService.getMessagesNotifs(userId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (notifications) => {
          this.notificationCache = notifications || [];
          if (!this.serverCounts) this.recomputeFromNotifications();
        },
        error: () => {
          if (!this.serverCounts && this.syncedSubject.value !== true) this.syncedSubject.next(false);
        }
      });
  }

  private upsertNotification(notification: Notification): void {
    this.notificationCache = [
      notification,
      ...this.notificationCache.filter(n => n.id !== notification.id)
    ];
  }

  /** Older server only: unread counted from the latest notifications. */
  private recomputeFromNotifications(): void {
    const counts = new Map<string, number>();

    for (const notification of this.notificationCache) {
      if (
        notification.notificationType === 'PUSH_NOTIF_MESSAGE' &&
        !notification.seen &&
        notification.entityId
      ) {
        counts.set(
          notification.entityId as string,
          (counts.get(notification.entityId as string) || 0) + 1
        );
      }
    }

    this.unreadCountsSubject.next(counts);
    this.syncedSubject.next(true);
  }

}
