import { Injectable, Injector } from '@angular/core';
import { Observable, Subject, filter, map } from 'rxjs';
import { ChatWebsocketService } from './chat-websocket.service';

/** What ChatGPT / Claude just prepared (the server's AssistantSignals.Kind). */
export type AssistantSignalKind = 'WEBSITE' | 'BRANDING' | 'CONTACT_FORM' | 'PROGRAMS' | 'LIBRARY';

/**
 * 2026-12-25: the server tells the open page at once that the coach's ChatGPT / Claude prepared something (live signal
 * on the chat connection, `/topic/assistant/{userId}`, for that coach only). The signal has no content: each page
 * reads its draft as usual. Without the connection, the pages still look again when the coach comes back to them.
 */
@Injectable({ providedIn: 'root' })
export class AssistantSignalService {
  private readonly signals = new Subject<AssistantSignalKind>();
  private listening = false;

  /** The chat connection is taken only when a page listens (a page built without it simply does not hear the signal). */
  constructor(private injector: Injector) {}

  /** Emits each time ChatGPT / Claude prepared something of this kind. */
  on(kind: AssistantSignalKind): Observable<void> {
    this.listen();
    return this.signals.pipe(filter((value) => value === kind), map(() => undefined));
  }

  private listen(): void {
    if (this.listening) return;
    const userId = sessionStorage.getItem('userId');
    if (!userId) return;
    let chat: ChatWebsocketService;
    try {
      chat = this.injector.get(ChatWebsocketService);
    } catch {
      return;
    }
    this.listening = true;
    chat.subscribeToTopic(`/topic/assistant/${userId}`, (body) => {
      try {
        const kind = JSON.parse(body)?.kind as AssistantSignalKind | undefined;
        if (kind) this.signals.next(kind);
      } catch {
        // not a signal of ours
      }
    });
  }
}
