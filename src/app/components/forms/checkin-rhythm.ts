/**
 * The rhythm of a check-in that repeats, in words (« Chaque semaine · Lun à 09:00 »), and its number of clients
 * (« 3 clients »), for the list of the templates (2026-12-09). The same words as the client file (SCHED.*).
 * No imports: tested in Node (tests/checkin-rhythm.test.cjs).
 */
export interface RhythmSchedule {
  frequency?: string | null;
  time?: string | null;
  daysOfWeek?: string[] | null;
  biweeklyWeeks?: string | null;
  monthlyMode?: string | null;
  monthlyDay?: number | null;
}

export type Translate = (key: string, params?: Record<string, unknown>) => string;

/** "09:00:00" → "09:00". */
function shortTime(value: string | null | undefined): string {
  return value ? String(value).slice(0, 5) : '';
}

/** The rhythm of a check-in sent automatically; '' when it is not (sent by hand only). */
export function checkinRhythm(schedule: RhythmSchedule | null | undefined, t: Translate): string {
  const frequency = String(schedule?.frequency || '').toUpperCase();
  const days = (schedule?.daysOfWeek || []).map((day) => t('DAY_' + String(day).toUpperCase())).join(', ');
  let label: string;
  switch (frequency) {
    case 'DAILY':
      label = t('SCHED.EVERY_DAY');
      break;
    case 'WEEKLY':
      label = t('SCHED.WEEKLY_ON', { days: days || '—' });
      break;
    case 'BIWEEKLY': {
      const weeks = schedule?.biweeklyWeeks ? ' (' + t('SCHED.BIWEEKLY_WEEKS_' + schedule.biweeklyWeeks) + ')' : '';
      label = t('SCHED.BIWEEKLY_ON', { days: days || '—' }) + weeks;
      break;
    }
    case 'MONTHLY':
      label = schedule?.monthlyMode === 'START'
        ? t('SCHED.MONTHLY_START')
        : schedule?.monthlyMode === 'END'
          ? t('SCHED.MONTHLY_END')
          : t('SCHED.MONTHLY_DAY', { day: schedule?.monthlyDay ?? '—' });
      break;
    default:
      return '';
  }
  const time = shortTime(schedule?.time);
  return time ? label + ' ' + t('SCHED.AT_TIME', { time }) : label;
}

/** « Aucun client », « 1 client », « 3 clients » (ngx-translate has no plural rules). */
export function checkinClientsKey(count: number): string {
  if (!count || count <= 0) return 'CHECKIN_LIST_CLIENTS_NONE';
  return count === 1 ? 'CHECKIN_LIST_CLIENTS_ONE' : 'CHECKIN_LIST_CLIENTS_MANY';
}
