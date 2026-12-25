import { AssistantSignalService } from './assistant-signal.service';

/** 2026-12-25: the live signal « ChatGPT / Claude prepared something », on the coach's own topic. */
describe('AssistantSignalService', () => {
  afterEach(() => sessionStorage.removeItem('userId'));

  it('listens to the coach\'s own topic once, and tells only the pages of that kind', () => {
    sessionStorage.setItem('userId', 'coach-1');
    let handler: (body: string) => void = () => undefined;
    const chat = jasmine.createSpyObj('ChatWebsocketService', ['subscribeToTopic']);
    chat.subscribeToTopic.and.callFake((_topic: string, h: (body: string) => void) => (handler = h));
    const service = new AssistantSignalService({ get: () => chat } as any);
    let website = 0;
    let library = 0;
    service.on('WEBSITE').subscribe(() => website++);
    service.on('LIBRARY').subscribe(() => library++);
    expect(chat.subscribeToTopic).toHaveBeenCalledOnceWith('/topic/assistant/coach-1', jasmine.any(Function));
    handler('{"kind":"WEBSITE"}');
    handler('not json');
    expect(website).toBe(1);
    expect(library).toBe(0);
  });

  it('does nothing before the coach is known', () => {
    const chat = jasmine.createSpyObj('ChatWebsocketService', ['subscribeToTopic']);
    new AssistantSignalService({ get: () => chat } as any).on('WEBSITE').subscribe();
    expect(chat.subscribeToTopic).not.toHaveBeenCalled();
  });
});
