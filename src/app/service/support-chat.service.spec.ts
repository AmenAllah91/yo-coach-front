import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { environment } from '@env/environment';
import { AuthService } from '@config/auth.service';
import { ChatWebsocketService } from './chat-websocket.service';
import {
  SupportChatService, SupportLine, isSupportLink, mergeSupportLines, normalizeCoachTicket, supportDate,
} from './support-chat.service';
import { supportEventKey } from '@shared/components/support-chat/support-chat.component';

const line = (id: string, createdAt: string, fields: Partial<SupportLine> = {}): SupportLine => ({
  id, coachId: 'me', ticketId: 't1', authorRole: 'COACH', type: 'TEXT', content: id, createdAt, ...fields,
});

describe('Support YoCoach (coach side)', () => {
  describe('helpers', () => {
    it('reads the dates of the server as ISO text, numbers in seconds or in milliseconds', () => {
      expect(supportDate('2027-01-02T10:00:00Z')).toBe('2027-01-02T10:00:00.000Z');
      expect(supportDate(1798884000.25)).toBe('2027-01-02T10:00:00.250Z');
      expect(supportDate(1798884000250)).toBe('2027-01-02T10:00:00.250Z');
      expect(supportDate('1798884000')).toBe('2027-01-02T10:00:00.000Z');
    });

    it('adds lines once each, oldest first', () => {
      const merged = mergeSupportLines(
        [line('b', '2027-01-02T10:01:00.000Z'), line('a', '2027-01-02T10:00:00.000Z')],
        [line('c', '2027-01-02T10:02:00.000Z'), line('a', '2027-01-02T10:00:00.000Z', { content: 'new' })],
      );
      expect(merged.map(l => l.id)).toEqual(['a', 'b', 'c']);
      expect(merged[0].content).toBe('new');
    });

    it('knows the link of the support notifications and e-mails', () => {
      expect(isSupportLink('/support')).toBeTrue();
      expect(isSupportLink('/support?teamOwner=abc')).toBeTrue();
      expect(isSupportLink('https://app.yo-coach.app/support/')).toBeTrue();
      expect(isSupportLink('/support-desk')).toBeFalse();
      expect(isSupportLink('/admin/support?ticket=1')).toBeFalse();
      expect(isSupportLink(null)).toBeFalse();
    });

    it('gives each event line its text, « reçu » depending on whether someone of the team is there', () => {
      expect(supportEventKey(line('x', '', { type: 'EVENT', event: 'RECEIVED', detail: 'ONLINE' }))).toBe('SUPPORT_CHAT.EVENT_RECEIVED_ONLINE');
      expect(supportEventKey(line('x', '', { type: 'EVENT', event: 'RECEIVED', detail: 'OFFLINE' }))).toBe('SUPPORT_CHAT.EVENT_RECEIVED_OFFLINE');
      expect(supportEventKey(line('x', '', { type: 'EVENT', event: 'JOINED' }))).toBe('SUPPORT_CHAT.EVENT_JOINED');
      expect(supportEventKey(line('x', '', { type: 'EVENT', event: 'AUTO_CLOSED' }))).toBe('SUPPORT_CHAT.EVENT_AUTO_CLOSED');
    });

    it('has a text for every event in the three languages', async () => {
      for (const lang of ['fr', 'en', 'ar']) {
        const texts = await (await fetch(`/assets/i18n/${lang}.json`)).json();
        for (const event of ['RECEIVED_ONLINE', 'RECEIVED_OFFLINE', 'NEW_REQUEST', 'JOINED', 'HANDED_OVER', 'CLOSED',
          'AUTO_CLOSED', 'RESOLVED', 'REOPENED']) {
          expect(texts.SUPPORT_CHAT[`EVENT_${event}`]).withContext(`${lang} ${event}`).toBeTruthy();
        }
        expect(Object.keys(texts.ADMIN_SUPPORT).length).toBeGreaterThan(40);
      }
    });

    it('reads a request without one as none', () => {
      expect(normalizeCoachTicket(null)).toBeNull();
      expect(normalizeCoachTicket({ id: 't', status: 'CLOSED', closedAt: 1798884000 })?.closedAt).toBe('2027-01-02T10:00:00.000Z');
    });
  });

  describe('the service', () => {
    let service: SupportChatService;
    let http: HttpTestingController;
    let live: ((body: string) => void) | null;
    const base = `${environment.baseApiUrl}/api/support`;

    beforeEach(() => {
      live = null;
      TestBed.configureTestingModule({
        imports: [HttpClientTestingModule, TranslateModule.forRoot()],
        providers: [
          { provide: AuthService, useValue: { realRoles: async () => ['ROLE_COACH'], actorId: async () => 'me' } },
          {
            provide: ChatWebsocketService,
            useValue: {
              reconnected$: new Subject<void>(),
              subscribeToTopic: (destination: string, handler: (body: string) => void) => {
                expect(destination).toBe('/topic/support/me');
                live = handler;
              },
            },
          },
        ],
      });
      service = TestBed.inject(SupportChatService);
      http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('listens to the coach\'s own thread and counts the answers not read', async () => {
      await service.start();
      http.expectOne(`${base}/unread`).flush({ count: 2 });
      expect(service.unread()).toBe(2);
      expect(live).not.toBeNull();
    });

    it('shows a message at once, then the server\'s line in its place', () => {
      service.open.set(true);
      let sent: SupportLine | null = null;
      service.send('Bonjour').subscribe(l => (sent = l));
      expect(service.lines().length).toBe(1);
      expect(service.lines()[0].pending).toBeTrue();
      const request = http.expectOne(`${base}/messages`);
      expect(request.request.body.content).toBe('Bonjour');
      expect(request.request.body.platform).toBe('WEB');
      request.flush({ id: 'm1', coachId: 'me', ticketId: 't1', authorRole: 'COACH', type: 'TEXT', content: 'Bonjour', createdAt: '2027-01-02T10:00:00Z' });
      expect(sent).not.toBeNull();
      expect(service.lines().map(l => l.id)).toEqual(['m1']);
    });

    it('keeps a message that did not leave, marked', () => {
      service.send('Bonjour').subscribe({ error: () => undefined });
      http.expectOne(`${base}/messages`).flush('no', { status: 500, statusText: 'Error' });
      expect(service.lines()[0].failed).toBeTrue();
      service.dropFailed(service.lines()[0].id);
      expect(service.lines().length).toBe(0);
    });

    it('adds the team\'s lines live and marks them read while the window is open', async () => {
      await service.start();
      http.expectOne(`${base}/unread`).flush({ count: 0 });
      service.open.set(true);
      live!(JSON.stringify({ kind: 'MESSAGE', message: { id: 'e1', coachId: 'me', ticketId: 't1', authorRole: 'SYSTEM', type: 'EVENT', event: 'JOINED', authorName: 'Amen', createdAt: 1798884000 } }));
      live!(JSON.stringify({ kind: 'TICKET', ticket: { id: 't1', status: 'IN_PROGRESS', assigneeName: 'Amen', assigneeOnline: true, awaitingAnswer: false, canRate: false } }));
      expect(service.lines()[0].event).toBe('JOINED');
      expect(service.ticket()?.assigneeName).toBe('Amen');
      http.expectOne(`${base}/read`).flush(null);
      live!(JSON.stringify({ kind: 'TYPING', side: 'SUPPORT', name: 'Amen' }));
      expect(service.typingName()).toBe('Amen');
      live!(JSON.stringify({ kind: 'READ', side: 'SUPPORT', at: '2027-01-02T10:05:00Z' }));
      expect(service.supportLastReadAt()).toBe('2027-01-02T10:05:00.000Z');
    });

    it('asks the server for the count when the window is closed', async () => {
      jasmine.clock().install();
      try {
        await service.start();
        http.expectOne(`${base}/unread`).flush({ count: 0 });
        live!(JSON.stringify({ kind: 'MESSAGE', message: { id: 'm2', coachId: 'me', ticketId: 't1', authorRole: 'SUPPORT', type: 'TEXT', content: 'Voilà', createdAt: '2027-01-02T10:00:00Z' } }));
        jasmine.clock().tick(500);
        http.expectOne(`${base}/unread`).flush({ count: 1 });
        expect(service.unread()).toBe(1);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('answers « C\'est réglé ? » and gives the faces', () => {
      service.ticket.set({ id: 't1', status: 'CLOSED', assigneeOnline: false, awaitingAnswer: true, canRate: false });
      service.answer(true).subscribe();
      const answer = http.expectOne(`${base}/tickets/t1/answer`);
      expect(answer.request.body).toEqual({ resolved: true });
      answer.flush({ id: 't1', status: 'CLOSED', assigneeOnline: false, awaitingAnswer: false, canRate: true, answer: 'RESOLVED' });
      expect(service.ticket()?.canRate).toBeTrue();
      service.rate(3).subscribe();
      const rating = http.expectOne(`${base}/tickets/t1/rating`);
      expect(rating.request.body).toEqual({ rating: 3 });
      rating.flush({ id: 't1', status: 'CLOSED', assigneeOnline: false, awaitingAnswer: false, canRate: false, rating: 3 });
      expect(service.ticket()?.rating).toBe(3);
    });
  });
});
