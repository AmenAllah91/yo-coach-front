import { NgZone } from '@angular/core';
import { Client } from '@stomp/stompjs';

/**
 * 2026-12-25: the server refuses an expired token when the chat connects. The chat takes a fresh token at each
 * (re)connection: before, it kept the one of the first connection and every reconnection after a few minutes failed.
 */
describe('ChatWebsocketService — fresh token at each connection', () => {
  it('renews the token and puts the fresh one in the CONNECT headers before each connection', async () => {
    // The legacy SockJS dependency requires a global alias in the browser test environment.
    (window as any).global = window;
    const { ChatWebsocketService } = await import('./chat-websocket.service');
    spyOn(Client.prototype, 'activate'); // no real socket in a test
    let current = 'first-token';
    const auth = {
      getToken: jasmine.createSpy('getToken').and.callFake(() => Promise.resolve(current)),
      updateToken: jasmine.createSpy('updateToken').and.callFake(() => { current = 'fresh-token'; return Promise.resolve(true); }),
    };
    const zone = { run: (fn: () => void) => fn() } as unknown as NgZone;
    const service: any = new ChatWebsocketService(auth as any, zone);
    await Promise.resolve(); await Promise.resolve(); // connect() reads the first token

    const client: Client = service.stompClient;
    expect(client).toBeDefined();
    expect(client.beforeConnect).toEqual(jasmine.any(Function));
    await client.beforeConnect(client);

    expect(auth.updateToken).toHaveBeenCalled();
    expect(client.connectHeaders).toEqual({ Authorization: 'Bearer fresh-token' });
  });
});
