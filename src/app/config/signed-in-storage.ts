import { TeamSpaceService } from '../service/team-space.service';

/**
 * What this browser keeps about the signed-in account: names and e-mail (shown first by « Réglages »), the cached
 * settings of the account, an old template user.
 */
export const SIGNED_IN_LOCAL_KEYS = ['firstName', 'lastName', 'email', 'username', 'currentUser', 'coach-settings-config-cache'];
/** Équipe 2026-12-29: the settings kept for each head coach's space (`coach-settings-config-cache:<head coach>`). */
export const SIGNED_IN_LOCAL_PREFIXES = ['coach-settings-config-cache:'];

/**
 * Sign-out on a shared computer (audit client 2026-12-25): the next person saw the name and the e-mail of the previous
 * account in « Réglages ». The account's data and this tab's session go; the device's choices (language, light / dark
 * mode, menu, calendar view) stay.
 */
export function clearSignedInData(): void {
  TeamSpaceService.clear();
  try {
    SIGNED_IN_LOCAL_KEYS.forEach((key) => localStorage.removeItem(key));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && SIGNED_IN_LOCAL_PREFIXES.some((prefix) => key.startsWith(prefix))) localStorage.removeItem(key);
    }
  } catch {
    /* storage unavailable */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* storage unavailable */
  }
}
