import { buildWorkoutActivities } from './client-activity';

/** The coach sees each workout of a day that has several, as the client did it (2026-12-15). */
describe('workout activity of a day of several workouts', () => {
  const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const plan = (day: any) => ({ id: 'p1', name: 'Force', startDate: iso(today()), workoutDays: [{ id: 'd1', dayNumber: 1, ...day }] });
  const sessions = [
    { name: 'Cardio', exercises: [{ id: 'run', name: 'Course', sets: [{ setNumber: 1 }] }] },
    { name: 'Musculation', exercises: [{ id: 'squat', name: 'Squat', sets: [{ setNumber: 1, reps: 10 }] }] },
  ];

  it('lists each workout with its own status', () => {
    const [activity] = buildWorkoutActivities([plan({
      status: 'IN_PROGRESS', workoutSessions: sessions,
      sessionProgress: [{ index: 0, status: 'COMPLETED', clientCompletionMode: 'TRACKED' }],
    })]);
    expect(activity.status).toBe('IN_PROGRESS');
    expect(activity.workoutName).toBe('Cardio + Musculation');
    expect(activity.sessions).toEqual([
      { name: 'Cardio', status: 'COMPLETED' },
      { name: 'Musculation', status: 'NOT_STARTED' },
    ]);
  });

  it('a day logged as a whole (older app): each workout follows the day', () => {
    const [activity] = buildWorkoutActivities([plan({ status: 'MISSED', workoutSessions: sessions })]);
    expect(activity.sessions.map(s => s.status)).toEqual(['MISSED', 'MISSED']);
  });

  it('a day of one workout lists nothing more', () => {
    const [activity] = buildWorkoutActivities([plan({ status: 'COMPLETED', workoutSessions: [sessions[0]] })]);
    expect(activity.sessions).toEqual([]);
  });
});
