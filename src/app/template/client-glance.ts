import { WatchReason, watchReasons } from './clients-to-watch';

/**
 * Fiche client lot C (2026-12-29): the line of figures under the client's name
 * (GET /api/coach/dashboard/client-glance/{id}), computed by the server as in the client list and on the dashboard.
 * A field left out (null) is a figure the coach does not see (an assistant without the module, payments off).
 */
export interface ClientGlance {
  clientId: string;
  lastActivity?: string | null;
  done?: number | null;
  planned?: number | null;
  rate?: number | null;
  /** The 28 days before: the arrow. */
  previousRate?: number | null;
  toReview?: number | null;
  nextCheckInAt?: string | null;
  /** PAID, EXPIRED, PENDING, PROCESSING; null: nothing shown. */
  paymentState?: string | null;
  paidUntil?: string | null;
  noProgram?: boolean;
  expiredProgram?: boolean;
  inactive?: boolean;
  inactiveDays?: number | null;
  overdueCheckIns?: number;
  lowAdherence?: boolean;
}

/** What the button of a reason does: assign a program, write to the client, open the questionnaires. */
export type GlanceAction = 'assign' | 'message' | 'checkins';

export interface GlanceReason extends WatchReason {
  action: GlanceAction;
  /** The button's text key. */
  actionKey: string;
}

/** The list's reasons (« Clients à surveiller »), plus « Assiduité faible » of the dashboard, each with its button. */
export function glanceReasons(glance: ClientGlance | null | undefined): GlanceReason[] {
  if (!glance) return [];
  const reasons: GlanceReason[] = watchReasons({ clientId: glance.clientId, ...glance }).map((reason) => {
    if (reason.key.startsWith('CLIENT_WATCH_CHECKIN')) return { ...reason, action: 'checkins', actionKey: 'CLIENT_GLANCE_ACT_SEE' };
    if (reason.key === 'CLIENT_WATCH_NO_PROGRAM') return { ...reason, action: 'assign', actionKey: 'CLIENT_GLANCE_ACT_ASSIGN' };
    if (reason.key === 'CLIENT_WATCH_PROGRAM_ENDED') return { ...reason, action: 'assign', actionKey: 'CLIENT_GLANCE_ACT_NEXT' };
    return { ...reason, action: 'message', actionKey: 'CLIENT_GLANCE_ACT_WRITE' };
  });
  if (glance.lowAdherence) {
    reasons.push({ key: 'CLIENT_WATCH_LOW_ADHERENCE', action: 'message', actionKey: 'CLIENT_GLANCE_ACT_WRITE' });
  }
  return reasons;
}

/** Up or down when the rate moved by 5 points or more from the 4 weeks before; null otherwise (or nothing to compare). */
export function adherenceTrend(glance: ClientGlance | null | undefined): 'up' | 'down' | null {
  const rate = glance?.rate;
  const previous = glance?.previousRate;
  if (rate == null || previous == null) return null;
  if (rate - previous >= 5) return 'up';
  if (previous - rate >= 5) return 'down';
  return null;
}

/** Red under 50 %, orange under 75 %, green from 75 % (the client list's and the dashboard's thresholds). */
export function adherenceLevel(rate: number | null | undefined): 'low' | 'mid' | 'good' | 'none' {
  if (rate == null) return 'none';
  return rate < 50 ? 'low' : rate < 75 ? 'mid' : 'good';
}

/** Calendar days between the date and today (0: today); null without a date. */
export function daysSince(value: string | null | undefined, now: Date = new Date()): number | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.max(0, Math.round((day(now) - day(date)) / 86_400_000));
}
