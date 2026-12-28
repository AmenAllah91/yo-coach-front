/**
 * Activité des coachs (2026-12-28): the server counts the coach's visits from the requests of the site. A request sent
 * while nobody uses the page (its tab hidden, or no touch, key or mouse for {@link IDLE_MS}) is marked
 * {@link BACKGROUND_HEADER} by the AuthInterceptor: a page left open all day refreshing itself is not a visit.
 */
export const BACKGROUND_HEADER = 'X-Yo-Background';
export const IDLE_MS = 5 * 60 * 1000;

let lastInteraction = Date.now();
let listening = false;

function listen(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  const mark = () => { lastInteraction = Date.now(); };
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']) {
    window.addEventListener(type, mark, { passive: true, capture: true });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') mark(); });
}

/** True when nobody is using the page right now. */
export function isBackgroundMoment(now: number = Date.now()): boolean {
  listen();
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return true;
  return now - lastInteraction > IDLE_MS;
}

/** For the tests: as if the page had just been touched (or {@code at}). */
export function markInteraction(at: number = Date.now()): void {
  lastInteraction = at;
}
