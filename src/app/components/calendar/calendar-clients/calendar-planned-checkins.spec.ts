import { CalendarCheckIn } from 'app/service/program-schedule.service';
import { TaskCalendarItem } from 'app/service/client-tasks.service';
import { isCheckInTask } from './calendar-clients.component';

/** A check-in task is shown once: by its check-in, or by the send planned for that day (2026-12-09). */
describe('isCheckInTask', () => {
  const task = (extra: Partial<TaskCalendarItem>): TaskCalendarItem => ({
    id: 't1', occurrenceId: 'o1', itemType: 'TASK', taskType: 'FORM', title: 'Bilan', date: '2026-12-15',
    status: 'UPCOMING' as any, reminderEnabled: false, allowClientComment: false, formId: 'f1', ...extra,
  });
  const checkIn = (extra: Partial<CalendarCheckIn>): CalendarCheckIn => ({
    id: 'a1', formId: 'f1', title: 'Bilan', date: '2026-12-15', state: 'UPCOMING', reviewed: false, status: 'ASSIGNED',
    dueAt: null, submittedAt: null, ...extra,
  });

  it('hides the task of a check-in already sent', () => {
    expect(isCheckInTask(task({ formAssignmentId: 'a1' }), [checkIn({})])).toBeTrue();
  });

  it('hides the task of a send planned the same day for the same check-in', () => {
    expect(isCheckInTask(task({}), [checkIn({ id: 'plan-1', state: 'PLANNED', status: 'PENDING' })])).toBeTrue();
  });

  it('keeps the other tasks', () => {
    expect(isCheckInTask(task({ taskType: 'PHOTO' as any }), [checkIn({ state: 'PLANNED' })])).toBeFalse();
    expect(isCheckInTask(task({ formId: 'f2' }), [checkIn({ state: 'PLANNED' })])).toBeFalse();
    expect(isCheckInTask(task({ date: '2026-12-16' }), [checkIn({ state: 'PLANNED' })])).toBeFalse();
  });
});
