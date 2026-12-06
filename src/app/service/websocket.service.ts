import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { Client, ReconnectionTimeMode } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import { AuthService } from '@config/auth.service';
import { environment } from "@env/environment";
import {Notification} from "../models/notification";

@Injectable({
  providedIn: 'root',
})
export class WebsocketService {

  private WEBSOCKET_URL = environment.notificationApiUrl + "/ws";
  private stompClient: Client | null = null;
  /** One warning per outage of the notification service, not one per reconnection attempt. */
  private outageReported = false;

  private notificationSubject = new BehaviorSubject<Notification | null>(null);
  public notification$ = this.notificationSubject.asObservable();

  constructor(private authService: AuthService) {
    this.connect();
  }


  private connect(): void {
    this.connectSTOMP();
  }

  private connectSTOMP(): void {

    const socketFactory = () => new SockJS(this.WEBSOCKET_URL);

    this.stompClient = new Client({
      webSocketFactory: socketFactory,
      reconnectDelay: 5000,
      // Service down: retry after 5 s, 10 s, 20 s... at most every 5 minutes (reset once connected).
      reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
      maxReconnectDelay: 5 * 60 * 1000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
      // The notification service checks the token at each CONNECT (2026-11-23): take a fresh one at each
      // (re)connection, the one of the first connection expires after a few minutes.
      beforeConnect: async () => {
        try {
          const token = await this.authService.getToken();
          if (this.stompClient) this.stompClient.connectHeaders = { Authorization: `Bearer ${token}` };
        } catch (error) {
          console.error('Error getting token:', error);
        }
      }
    });

    this.stompClient.onConnect = () => {
      this.outageReported = false;
      console.log('STOMP connected');
      this.subscribeToNotifications();
    };

    this.stompClient.onStompError = (frame) => {
      console.error('Notification STOMP error:', frame.headers['message'], frame.body, frame);
      if (this.stompClient) {
        this.stompClient.reconnectDelay = 0;
        void this.stompClient.deactivate();
      }
    };

    this.stompClient.onWebSocketClose = (event) => {
      if (this.outageReported) return;
      this.outageReported = true;
      console.warn('Notification WebSocket closed:', event.code, event.reason, '(retrying, at most every 5 minutes)');
    };

    this.stompClient.onWebSocketError = (event) => {
      if (this.outageReported) return;
      console.error('Notification WebSocket transport error:', event);
    };

    this.stompClient.activate();
  }

  private subscribeToNotifications(): void {
    // Team of coaches (TEAM-10): the person's own notifications, also in a head coach's space.
    const userId = sessionStorage.getItem('actorId') || sessionStorage.getItem('userId');
    if (!userId) {
      console.warn('Notification WebSocket subscription skipped: missing userId');
      return;
    }
    const endpoint = `/topic/notifications/${userId}`;

    this.stompClient?.subscribe(endpoint, message => {
      const notification: Notification = JSON.parse(message.body);
      this.notificationSubject.next(notification);
    });
  }

  public markNotificationsAsSeen(notificationIds: string[]): void {
    if (notificationIds.length > 0 && this.stompClient?.connected) {
      this.stompClient.publish({
        destination: "/app/notifications/seen",
        body: JSON.stringify(notificationIds)
      });
    }
  }

  public sendMessage(destination: string, body: any): void {
    if (this.stompClient?.connected) {
      this.stompClient.publish({
        destination,
        body: JSON.stringify(body)
      });
    }
  }

  public disconnect(): void {
    if (this.stompClient) {
      this.stompClient.deactivate();
      this.stompClient = null;
    }
  }

  public isConnected(): boolean {
    return this.stompClient?.connected || false;
  }

}
