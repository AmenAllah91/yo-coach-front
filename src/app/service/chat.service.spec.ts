import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { HttpClient } from '@angular/common/http';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { ChatService } from './chat.service';
import { ChatWebsocketService } from './chat-websocket.service';
import { ClientService } from './client.service';
import { Conversation } from '../components/chat/models/conversation';

/** 2026-12-24: a new client sees the conversation with their coach before the coach writes. */
describe('ChatService — conversation with the coach on the first day', () => {
  let service: ChatService;
  let existing: Partial<Conversation>[];
  let posts: number;
  let postFails: boolean;

  const conv = (id: string, extra: Partial<Conversation> = {}): Partial<Conversation> =>
    ({ id, clientId: 'client-1', coachId: 'coach-1', isGroup: false, name: '', ...extra });

  beforeEach(() => {
    existing = [];
    posts = 0;
    postFails = false;
    sessionStorage.setItem('roles', JSON.stringify(['ROLE_CLIENT']));
    sessionStorage.setItem('userId', 'client-1');
    const http = {
      get: (): Observable<unknown> => of({ content: existing, totalElements: existing.length, totalPages: 1, number: 0, size: 10 }),
      post: (): Observable<unknown> => {
        posts++;
        return postFails ? throwError(() => new Error('offline')) : of(conv('new-conv'));
      },
    };
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        ChatService,
        { provide: HttpClient, useValue: http },
        { provide: ChatWebsocketService, useValue: { messages$: new BehaviorSubject(null) } },
        { provide: ClientService, useValue: { getClientById: () => of({ id: 'client-1', coachId: 'coach-1' }) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, currentLang: 'en' } },
      ],
    });
    service = TestBed.inject(ChatService);
  });

  afterEach(() => {
    sessionStorage.removeItem('roles');
    sessionStorage.removeItem('userId');
  });

  it('opens the conversation with the coach when the client has none', (done) => {
    service.getConversations(0, 10).subscribe(page => {
      expect(posts).toBe(1);
      expect(page.content.map(item => item.id)).toEqual(['new-conv']);
      done();
    });
  });

  it('does not open a second one when it exists', (done) => {
    existing = [conv('old')];
    service.getConversations(0, 10).subscribe(page => {
      expect(posts).toBe(0);
      expect(page.content.map(item => item.id)).toEqual(['old']);
      done();
    });
  });

  it('a group alone still gets the private conversation', (done) => {
    existing = [conv('group', { isGroup: true, clientId: 'coach-1', memberIds: ['coach-1', 'client-1'] })];
    service.getConversations(0, 10).subscribe(page => {
      expect(posts).toBe(1);
      expect(page.content.map(item => item.id)).toEqual(['new-conv', 'group']);
      done();
    });
  });

  it('without network the list still shows, and the next refresh does not ask again at once', (done) => {
    postFails = true;
    service.getConversations(0, 10).subscribe(page => {
      expect(page.content).toEqual([]);
      service.getConversations(0, 10).subscribe(() => {
        expect(posts).toBe(1);
        done();
      });
    });
  });
});
