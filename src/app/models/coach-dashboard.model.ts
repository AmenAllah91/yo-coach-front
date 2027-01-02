/** Coach dashboard API (coach-empire /api/coach/dashboard), shared by the web dashboard and the mobile app. */

export type DashboardAlertType =
  | 'EXPIRED_PROGRAMS'
  | 'NO_PROGRAM'
  | 'CHECK_INS_TO_REVIEW'
  | 'ENDING_SOON'
  | 'INACTIVE'
  | 'NO_NUTRITION'
  /** 2026-12-28: less than half of the planned workouts done over the last 14 days (3 planned at least). */
  | 'LOW_ADHERENCE'
  | 'JOIN_REQUESTS'
  | 'NEW_LEADS'
  | 'CHECK_INS_OVERDUE'
  | 'CHECK_INS_MISSED';

/**
 * The categories of the "To do" section, in display order (two columns). 2026-12-28: the tiles with someone in them
 * come first (see CoachDashboardComponent.visibleAlertTypes), in this order.
 */
export const TODO_ALERT_TYPES: DashboardAlertType[] = [
  'EXPIRED_PROGRAMS',
  'NO_PROGRAM',
  'CHECK_INS_TO_REVIEW',
  'ENDING_SOON',
  'INACTIVE',
  'LOW_ADHERENCE',
  'NO_NUTRITION',
  'JOIN_REQUESTS',
  'NEW_LEADS',
];

/**
 * « ✓ Fait » (2026-12-28): the categories whose lines the coach can mark done; the client leaves the category for 3 days.
 * Check-ins are done by reviewing them, requests and prospects on their own page.
 */
export const SNOOZABLE_ALERT_TYPES: DashboardAlertType[] = [
  'EXPIRED_PROGRAMS',
  'NO_PROGRAM',
  'ENDING_SOON',
  'INACTIVE',
  'LOW_ADHERENCE',
  'NO_NUTRITION',
];

/** « Écrire à ces clients » (2026-12-28): the drawers whose rows are clients to write to. */
export const GROUP_MESSAGE_ALERT_TYPES: DashboardAlertType[] = [...SNOOZABLE_ALERT_TYPES, 'CHECK_INS_OVERDUE'];

/**
 * Translation key of a category's short text or hint. « Clients inactifs » names the coach's number of days (Settings ›
 * Notifications, 2026-12-09): its keys take {{days}}.
 */
export function alertTextKey(type: DashboardAlertType, part: 'SHORT' | 'HINT'): string {
  return type === 'INACTIVE' ? `CDASH.ALERT.INACTIVE.${part}_DAYS` : `CDASH.ALERT.${type}.${part}`;
}

/** Categories handled on their own page (no drawer): requests tab of the client list, website prospects. */
export const ALERT_PAGES: Partial<Record<DashboardAlertType, { path: string; queryParams?: Record<string, string> }>> = {
  JOIN_REQUESTS: { path: '/clients', queryParams: { tab: 'requests' } },
  NEW_LEADS: { path: '/websites/leads' },
};

export type DashboardWidgetKey = 'KPIS' | 'TODO' | 'ACTIVITIES' | 'CHECK_INS' | 'MESSAGES' | 'PAYMENTS';

export const DASHBOARD_WIDGETS: DashboardWidgetKey[] = ['KPIS', 'TODO', 'ACTIVITIES', 'CHECK_INS', 'MESSAGES', 'PAYMENTS'];

/** Preference key hiding one "To do" category. */
export function alertWidgetKey(type: DashboardAlertType): string {
  return `ALERT_${type}`;
}

export interface DashboardPreferences {
  hiddenWidgets: string[];
}

export interface DashboardSummary {
  coachFirstName: string | null;
  today: string;
  activeClients: { count: number; limit: number | null; newLast30Days: number | null };
  clientsToWatch: { count: number; noProgram: number; expiredPrograms: number; inactive: number; overdueCheckIns: number };
  /**
   * Same counts as the menu badge and the check-ins page (active clients only): overdue = late by 1 to 7 days,
   * missed = late by more than 7 days (absent from an older server).
   */
  checkIns: { toReview: number; overdue: number; missed?: number };
  /** Distinct clients in at least one "To do" category. */
  todoClients: number;
  alerts: Partial<Record<DashboardAlertType, number>>;
  preferences: DashboardPreferences;
  /** Workouts done out of planned, last 7 days (absent from an older server). */
  adherence?: DashboardAdherence;
}

/** {@code rate} / {@code previousRate}: percentages, null when nothing was planned. */
export interface DashboardAdherence {
  done: number;
  planned: number;
  rate: number | null;
  previousRate: number | null;
}

/** Columns of the client list: last activity and adherence over the last 4 weeks. */
export interface DashboardClientStats {
  clientId: string;
  lastActivityAt: string | null;
  done: number;
  planned: number;
  rate: number | null;
}

/** « Clients à surveiller » (2026-12-09): a client of the figure, with why (see template/clients-to-watch.ts). */
export interface DashboardWatchedClient {
  clientId: string;
  name: string | null;
  noProgram: boolean;
  expiredProgram: boolean;
  inactive: boolean;
  inactiveDays: number | null;
  overdueCheckIns: number;
}

export interface DashboardAlertItem {
  clientId: string;
  clientName: string;
  avatarUrl?: string;
  conversationId?: string;
  programId?: string;
  programName?: string;
  programStartDate?: string;
  programEndDate?: string;
  /** Days since the end, days left, days without activity or days late, depending on the category. */
  days?: number;
  lastActivityAt?: string;
  assignmentId?: string;
  formId?: string;
  formName?: string;
  submittedAt?: string;
  dueAt?: string;
  /** « Assiduité faible » (2026-12-28): workouts done and planned over the last 14 days, and the percentage. */
  done?: number;
  planned?: number;
  rate?: number;
}

/** « ✓ Fait » (2026-12-28): the client is out of the category until then. */
export interface DashboardSnooze {
  clientId: string;
  type: DashboardAlertType;
  until: string;
}

/**
 * The small curves under the figures (2026-12-28), oldest first: adherence week by week (rate null: nothing planned),
 * the weeks of active clients recorded so far, the money received per month and currency (6 months, this one included).
 */
export interface DashboardTrends {
  adherence: { from: string; to: string; done: number; planned: number; rate: number | null }[];
  activeClients: { weekStart: string; count: number }[];
  received: { month: string; currency: string; amountMinor: number; amount: string }[];
}

export interface DashboardPage<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export type ClientActivityCategory = 'WORKOUT' | 'NUTRITION' | 'CHECK_IN' | 'PROGRESS' | 'TASKS_HABITS';

export const ACTIVITY_CATEGORIES: ClientActivityCategory[] = ['WORKOUT', 'NUTRITION', 'CHECK_IN', 'PROGRESS', 'TASKS_HABITS'];

export type ClientActivityType =
  | 'WORKOUT_COMPLETED'
  | 'WORKOUT_PARTIAL'
  | 'WORKOUT_OFF_PLAN'
  | 'NUTRITION_DAY_COMPLETED'
  | 'NUTRITION_DAY_OFF_PLAN'
  | 'MEAL_PHOTO_ADDED'
  | 'CHECK_IN_SUBMITTED'
  | 'FORM_SUBMITTED'
  | 'PROGRESS_PHOTOS_ADDED'
  | 'MEASUREMENTS_ADDED'
  | 'TASK_COMPLETED'
  | 'HABITS_COMPLETED';

export interface ClientActivity {
  id: string;
  type: ClientActivityType;
  category: ClientActivityCategory;
  clientId: string;
  clientName: string;
  avatarUrl?: string;
  occurredAt: string;
  /** Recovered history without time: show the day only. */
  dateOnly: boolean;
  day?: string;
  title?: string;
  count?: number;
  total?: number;
  kinds?: string[];
  weight?: number;
  refId?: string;
  parentRefId?: string;
  /** Meal photos: the last photo sent that day (signed link) and the note written with it. */
  photoUrl?: string;
  note?: string;
}

export interface ClientActivityPage {
  items: ClientActivity[];
  nextCursor: string | null;
}

export interface ActivityQuery {
  category?: ClientActivityCategory | null;
  clientId?: string | null;
  from?: string | null;
  to?: string | null;
  cursor?: string | null;
  limit?: number;
}

export interface DashboardConversation {
  id: string;
  clientId: string | null;
  clientName: string | null;
  avatarUrl: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  group: boolean;
  name: string | null;
}

/** Loading / error / content of one widget: an error never blocks the rest of the dashboard. */
export type WidgetStatus = 'loading' | 'ready' | 'error';
