import { APP_ROUTE } from '../app.routes';
import { CLIENT_INVITATION_PATH, clientInvitationPath } from './client-invitation-link';

describe('client invitation link (Android app loop, 2026-12-21)', () => {
  it('is not under /invitation/, the links the Android app opens', () => {
    expect(clientInvitationPath('abc_D-1')).toBe('/accept-invitation/abc_D-1');
    expect(CLIENT_INVITATION_PATH.startsWith('/invitation/')).toBeFalse();
  });

  it('opens the invitation page, and the old links still do', () => {
    const paths = APP_ROUTE.map(route => route.path);
    expect(paths).toContain('accept-invitation/:token');
    expect(paths).toContain('invitation/:token');
  });
});
