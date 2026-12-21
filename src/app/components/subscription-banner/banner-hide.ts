/**
 * Trial prompts (2026-12-09): an information banner (trial days left, payment service down) can be hidden until the
 * end of the day; it comes back the next day. Warnings (late payment) and blocked accounts always stay.
 */
export const BANNER_HIDDEN_ON_KEY = 'ycBannerHiddenOn';

/** The day on the coach's computer, yyyy-MM-dd. */
export function localDay(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Only the information banners have the « × ». */
export function bannerCanBeHidden(view: { tone: string } | null | undefined): boolean {
  return view?.tone === 'info';
}

/** Hidden today: the day saved by the « × » is today. */
export function bannerHiddenToday(savedDay: string | null | undefined, now: Date): boolean {
  return !!savedDay && savedDay === localDay(now);
}
