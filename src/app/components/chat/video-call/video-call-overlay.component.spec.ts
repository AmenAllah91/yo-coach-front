import { Subject, of } from 'rxjs';
import { VideoCallOverlayComponent } from './video-call-overlay.component';
import { CallTone } from './call-tones';
import { RINGING_TIMEOUT_MS as timeout } from '../../../service/call-manager.service';

describe('Outgoing calls', () => {
  let call: VideoCallOverlayComponent;
  let events: Subject<any>;
  let cancel: jasmine.Spy;
  let previous: any;
  let handlers: Record<string, Function>;
  const answer = { event: 'ANSWERED', conversationId: 'chat', userId: 'peer' };

  beforeEach(() => {
    jasmine.clock().install();
    previous = (window as any).LivekitClient;
    handlers = {};
    (window as any).LivekitClient = {
      RoomEvent: new Proxy({}, { get: (_, key) => key }),
      Room: class {
        remoteParticipants = new Map();
        localParticipant = { setMicrophoneEnabled: async () => {} };
        on(key: string, cb: Function) { handlers[key] = cb; }
        async connect() {}
      },
    };
    spyOn(CallTone.prototype, 'start');
    events = new Subject();
    cancel = jasmine.createSpy().and.returnValue(of(null));
    call = new VideoCallOverlayComponent({
      start: () => of({ serverUrl: 'mock', token: 'mock', invited: true }), cancel,
    } as any, { events$: events, currentUserId: 'me' } as any);
    call.conversationId = 'chat';
    call.outgoing = true;
    call.kind = 'audio';
    call.ngOnInit();
  });

  afterEach(() => {
    call.ngOnDestroy();
    (window as any).LivekitClient = previous;
    jasmine.clock().uninstall();
  });

  async function settle() {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  }

  it('remembers an answer before the caller joins', async () => {
    events.next(answer);
    await settle();
    expect(call.state).toBe('connecting');
    handlers['ParticipantConnected']();
    jasmine.clock().tick(timeout + 1);
    expect(call.state).toBe('connected');
    expect(cancel).not.toHaveBeenCalled();
  });

  it('waits for remote media after a late answer', async () => {
    await settle();
    expect(call.state).toBe('ringing');
    jasmine.clock().tick(timeout - 100);
    events.next(answer);
    jasmine.clock().tick(200);
    expect(call.state).toBe('connecting');
    handlers['TrackSubscribed']({kind: 'audio'});
    expect(call.state).toBe('connected');
    expect(cancel).not.toHaveBeenCalled();
  });

  it('distinguishes a failed join from a missed call', async () => {
    await settle();
    events.next(answer);
    jasmine.clock().tick(timeout + 1);
    expect(call.state).toBe('error');
    expect(cancel).not.toHaveBeenCalled();
  });

  it('ignores unrelated answers and cancels an unanswered call', async () => {
    await settle();
    events.next({...answer, userId: 'me'});
    events.next({...answer, conversationId: 'other'});
    jasmine.clock().tick(timeout);
    expect(call.state).toBe('noanswer');
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
