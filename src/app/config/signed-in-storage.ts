import { TeamSpaceService } from '../service/team-space.service';

/**
 * What this browser keeps about the signed-in account: names and e-mail (shown first by « Réglages »), the cached
 * settings of the account, an old template user.
 */
export const SIGNED_IN_LOCAL_KEYS = ['firstName', 'lastName', 'email', 'username', 'currentUser', 'coach-settings-config-cache'];

/**
 * Sign-out on a shared computer (audit client 2026-12-25): the next person saw the name and the e-mail of the previous
 * account in « Réglages ». The account's data and this tab's session go; the device's choices (language, light / dark
 * mode, menu, calendar view) stay.
 */
export function clearSignedInData(): void {
  TeamSpaceService.clear();
  try {
    SIGNED_IN_LOCAL_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    /* storage unavailable */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* storage unavailable */
  }
}
