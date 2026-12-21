/**
 * « Inviter un client » (2026-12-09): the optional first name and the click beside the window. No imports, so the
 * rules are tested in Node (tests/invite-client.test.cjs).
 */

/** Longest first name kept (the server keeps the same: Invitation.FIRST_NAME_MAX). */
export const INVITE_FIRST_NAME_MAX = 60;

/** The first name as sent: spaces trimmed and squeezed, cut to the maximum; empty when nothing is typed. */
export function normalizeFirstName(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, INVITE_FIRST_NAME_MAX).trim();
}

/** Something is typed in the window: a click beside it must not close it (the typing would be lost). */
export function hasTyping(email: string | null | undefined, firstName: string | null | undefined): boolean {
  return !!String(email ?? '').trim() || !!String(firstName ?? '').trim();
}
