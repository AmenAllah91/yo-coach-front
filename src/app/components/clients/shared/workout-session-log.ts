/**
 * Several workouts in a day (« Cardio » then « Musculation »), each started and finished on its own (2026-12-15).
 * Same rules as the server (WorkoutSessionLog) and the mobile app (workout_session_log.dart): each workout has its own
 * status (`sessionProgress`), its sets stay in the day's `clientExerciseLogs` marked with `sessionIndex`, and the day's
 * status, time, mode and note are worked out from all its workouts.
 */

const FINAL = ['COMPLETED', 'MISSED', 'OFF_PLAN'];
const DEFAULT_NAMES = ['main session', 'séance principale', 'session', 'séance', 'workout'];

/** The places of the workouts that have at least one exercise (the ones the client starts). */
export function playableSessions(day: any): number[] {
  if (!day || day.restDay === true || day.isRestDay === true) return [];
  const sessions: any[] = Array.isArray(day.workoutSessions) ? day.workoutSessions : [];
  return sessions.map((session, index) => ((session?.exercises || []).length ? index : -1)).filter(index => index >= 0);
}

/** A whole day of several workouts: the client picks the workout to start. */
export function hasSeveralSessions(day: any): boolean {
  return day?.sessionIndex == null && playableSessions(day).length > 1;
}

function progressOf(day: any, index: number): any | null {
  return (day?.sessionProgress || []).find((p: any) => Number(p?.index) === index) ?? null;
}

/** PENDING, IN_PROGRESS, COMPLETED, MISSED… of one workout; the day's own status when it was logged as a whole. */
export function sessionStatus(day: any, index: number): string {
  const own = String(progressOf(day, index)?.status || '').toUpperCase();
  if (own) return own;
  if (!(day?.sessionProgress || []).length) return String(day?.status || 'PENDING').toUpperCase();
  return 'PENDING';
}

/** The workout's name typed by the coach, else « Séance 2 » (its rank among the day's workouts). */
export function sessionTitle(day: any, index: number, fr = false): string {
  const own = String(day?.workoutSessions?.[index]?.name ?? '').trim();
  if (own && !DEFAULT_NAMES.includes(own.toLowerCase()) && !/^(day|jour)\s*\d+$/i.test(own)) return own;
  const rank = playableSessions(day).indexOf(index) + 1;
  return `${fr ? 'Séance' : 'Workout'} ${rank}`;
}

function exerciseIds(day: any, index: number): Set<string> {
  const exercises: any[] = day?.workoutSessions?.[index]?.exercises || [];
  return new Set(exercises.map(e => String(e?.id ?? e?._id ?? '')).filter(Boolean));
}

function belongsTo(log: any, index: number, ids: Set<string>): boolean {
  if (log?.sessionIndex != null) return Number(log.sessionIndex) === index;
  return ids.has(String(log?.exerciseId ?? ''));
}

/** The logs of one workout: marked with its place, or (logged as a whole day) one of its exercises. */
export function sessionLogs(day: any, index: number): any[] {
  const ids = exerciseIds(day, index);
  return (day?.clientExerciseLogs || []).filter((log: any) => belongsTo(log, index, ids));
}

/**
 * One workout of the day as a day of its own: its exercises, status, sets, time and note. The workout page shows and
 * logs it; each save carries `sessionIndex`.
 */
export function sessionView(day: any, index: number): any {
  const progress = progressOf(day, index);
  const wholeDay = !(day?.sessionProgress || []).length;
  const first = playableSessions(day)[0] === index;
  return {
    ...day,
    status: sessionStatus(day, index),
    overallWorkoutNote: progress?.overallWorkoutNote ?? (wholeDay && first ? day.overallWorkoutNote : ''),
    workoutElapsedSeconds: progress?.workoutElapsedSeconds ?? (wholeDay && first ? day.workoutElapsedSeconds : 0),
    clientCompletionMode: progress?.clientCompletionMode ?? (wholeDay ? day.clientCompletionMode : null),
    clientExerciseLogs: sessionLogs(day, index),
    workoutSessions: [day.workoutSessions[index]],
    sessionProgress: [],
    sessionIndex: index,
    sessionRank: playableSessions(day).indexOf(index) + 1,
  };
}

/**
 * A save of one workout (`update.sessionIndex`) applied to the whole day kept here: its sets replace only its own,
 * its progress is updated, and the day is worked out from all its workouts.
 */
export function applyWorkoutSessionUpdate(day: any, update: any): void {
  const index = Number(update?.sessionIndex);
  if (!day || !Number.isInteger(index)) return;
  const playable = playableSessions(day);

  const sent: any[] = update.clientExerciseLogs || [];
  if (sent.length) {
    const ids = exerciseIds(day, index);
    const kept = [
      ...(day.clientExerciseLogs || []).filter((log: any) => !belongsTo(log, index, ids)),
      ...sent.map(log => ({ ...log, sessionIndex: index })),
    ];
    const placeOf = (log: any) => playable.find(i => belongsTo(log, i, exerciseIds(day, i))) ?? Number.MAX_SAFE_INTEGER;
    day.clientExerciseLogs = kept.sort((a, b) => placeOf(a) - placeOf(b));
  }

  const progress: any[] = (day.sessionProgress || []).map((p: any) => ({ ...p }));
  const dayStatus = String(day.status || '').toUpperCase();
  if (!progress.length && dayStatus && dayStatus !== 'PENDING') {
    // Logged as a whole before: every workout had the day's status.
    playable.forEach(i => progress.push({ index: i, name: sessionTitle(day, i, true), status: dayStatus }));
  }
  const of = (i: number) => {
    let found = progress.find(p => Number(p.index) === i);
    if (!found) {
      found = { index: i, name: sessionTitle(day, i, true), status: 'PENDING' };
      progress.push(found);
    }
    return found;
  };
  const own = of(index);
  if (update.status) own.status = String(update.status).toUpperCase();
  for (const key of ['workoutElapsedSeconds', 'clientCompletionMode', 'overallWorkoutNote']) {
    if (update[key] != null) own[key] = update[key];
  }
  const mine = playable.map(of);
  day.sessionProgress = progress.sort((a, b) => Number(a.index) - Number(b.index));

  const statuses = mine.map(p => String(p.status || 'PENDING'));
  if (statuses.length && statuses.every(s => FINAL.includes(s))) {
    day.status = statuses.includes('COMPLETED') ? 'COMPLETED' : statuses.includes('OFF_PLAN') ? 'OFF_PLAN' : 'MISSED';
  } else {
    day.status = statuses.some(s => s !== 'PENDING') ? 'IN_PROGRESS' : 'PENDING';
  }
  day.workoutElapsedSeconds = mine.reduce((sum, p) => sum + Math.max(0, Number(p.workoutElapsedSeconds) || 0), 0);
  day.clientCompletionMode = mine.some(p => p.clientCompletionMode === 'TRACKED') ? 'TRACKED'
    : mine.some(p => p.clientCompletionMode === 'ALREADY_COMPLETED') ? 'ALREADY_COMPLETED' : null;
  day.overallWorkoutNote = mine
    .filter(p => String(p.overallWorkoutNote ?? '').trim())
    .map(p => (mine.length > 1 ? `${p.name} : ${String(p.overallWorkoutNote).trim()}` : String(p.overallWorkoutNote).trim()))
    .join('\n');
}
