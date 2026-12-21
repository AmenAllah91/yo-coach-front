/**
 * The web address of a client's invitation (2026-12-21). On Android the YoCoach app claims the links
 * « /invitation/… »: a new client opened the app, tapped « Create my account », and the app sent them back to itself
 * (no account could ever be created). This address is not claimed by the app: the invitation stays on the website,
 * where the account is created and the invitation accepted. « /invitation/… » keeps working for the links already sent.
 */
export const CLIENT_INVITATION_PATH = '/accept-invitation/';

/** « /accept-invitation/<token> » (a path of this website). */
export function clientInvitationPath(token: string): string {
  return CLIENT_INVITATION_PATH + encodeURIComponent(token);
}
