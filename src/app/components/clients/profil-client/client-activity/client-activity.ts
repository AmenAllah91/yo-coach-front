import { TranslateService } from '@ngx-translate/core';
import { currentLang } from '@shared/i18n/app-lang';
import { totalMacros } from '@shared/models/nutrition-math';
import { isWarmupSetType } from '@shared/models/exercise-groups';
import { plannedMeals } from '@shared/models/calendar-day';
import { localDate } from '@shared/models/program-schedule';
import { playableSessions, sessionStatus, sessionTitle } from '../../shared/workout-session-log';

/**
 * Workout and nutrition days as the coach follows them (profile dashboard, coach dashboard): built from the
 * assigned plans, which already hold the days, sessions, meals and the client logs.
 */

export type WorkoutActivityStatus =
  | 'COMPLETED'
  | 'COMPLETED_AFTER_WORKOUT'
  | 'IN_PROGRESS'
  | 'OVERDUE'
  | 'MISSED'
  | 'NOT_STARTED'
  | 'UPCOMING';

export interface WorkoutActivity {
  id: string;
  planId: string;
  programName: string;
  programDescription: string;
  week: number;
  dayInWeek: number;
  workoutName: string;
  scheduledDate: Date;
  status: WorkoutActivityStatus;
  durationSeconds: number | null;
  completedCount: number;
  skippedCount: number;
  totalExercises: number;
  partialCount: number;
  completedSets: number;
  missedSets: number;
  pendingSets: number;
  totalSets: number;
  /** Le client a fini la séance sans faire aucune série d'échauffement (elles ne comptent pas dans les totaux). */
  warmupSkipped?: boolean;
  overallNote: string;
  missedReason: string;
  exercises: any[];
  exerciseLogs: any[];
  /**
   * Several workouts in the day (« Cardio » then « Musculation », 2026-12-15): each with its own status, as the client
   * started and finished it. Empty for a day of one workout.
   */
  sessions: WorkoutSessionActivity[];
}

export interface WorkoutSessionActivity {
  name: string;
  status: WorkoutActivityStatus;
}

/** The status the coach reads, from a day's or a workout's own status, its completion mode and its date. */
function activityStatus(raw: string, completionMode: string, scheduledDate: Date, today: number): WorkoutActivityStatus {
  if (raw === 'COMPLETED' && completionMode === 'ALREADY_COMPLETED') return 'COMPLETED_AFTER_WORKOUT';
  if (raw === 'COMPLETED') return 'COMPLETED';
  if (raw === 'MISSED') return 'MISSED';
  // A workout cannot remain active once its scheduled day has passed.
  // This also turns old pending workouts into items that need resolution.
  if (scheduledDate.getTime() < today) return 'OVERDUE';
  if (raw === 'IN_PROGRESS' || raw === 'PAUSED') return 'IN_PROGRESS';
  if (scheduledDate.getTime() > today) return 'UPCOMING';
  return 'NOT_STARTED';
}

/** Each workout of a day that has several, with its own status (as the client sees it). */
export function workoutSessionActivities(day: any, scheduledDate: Date, today: number, fr = false): WorkoutSessionActivity[] {
  const places = playableSessions(day);
  if (places.length < 2) return [];
  return places.map(index => {
    const own = (day?.sessionProgress || []).find((p: any) => Number(p?.index) === index);
    const mode = String(own?.clientCompletionMode ?? ((day?.sessionProgress || []).length ? '' : day?.clientCompletionMode) ?? '').toUpperCase();
    return { name: sessionTitle(day, index, fr), status: activityStatus(sessionStatus(day, index), mode, scheduledDate, today) };
  });
}

export type NutritionActivityStatus = 'COMPLETED' | 'IN_PROGRESS' | 'NOT_LOGGED' | 'OFF_PLAN';

export interface NutritionActivity {
  id: string;
  planId: string;
  programName: string;
  week: number;
  dayInWeek: number;
  dayName: string;
  scheduledDate: Date;
  status: NutritionActivityStatus;
  meals: any[];
  mealLogs: any[];
  plannedMeals: number;
  loggedMeals: number;
  asPlannedMeals: number;
  modifiedMeals: number;
  skippedMeals: number;
  hunger: string;
  energy: string;
  digestion: string;
  overallNote: string;
  loggedAt: any;
  totals: { calories: number; protein: number; carbs: number; fat: number };
  /** `label`: the meal's stored name, shown as the client's app shows it (« Repas N » from `mealNumber` only when empty). */
  photos: Array<{ url: string; label: string; time: string; mealId?: string; mealNumber?: number }>;
}

function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function safeDate(value: any): Date | null {
  // « 2026-12-24 » is that day for the coach, wherever they are (not the day before west of London).
  const date = localDate(value);
  return date ? startOfDay(date) : null;
}

function resolveProgramDayDate(day: any, planStart: Date | null, index: number): Date | null {
  const explicitDate = safeDate(day?.date);
  if (explicitDate) return explicitDate;
  if (!planStart) return null;

  const dayNumber = Number(day?.dayNumber || index + 1);
  const date = new Date(planStart);
  date.setDate(planStart.getDate() + Math.max(0, dayNumber - 1));
  return startOfDay(date);
}

function firstNutritionNumber(...values: any[]): number {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function resolveNutritionMealMacros(meal: any): { calories: number; protein: number; carbs: number; fat: number } {
  const targets = meal?.mealTargets || {};
  const foodTotals = totalMacros(meal?.foods);

  return {
    calories: firstNutritionNumber(meal?.calories, targets?.calories, foodTotals.calories),
    protein: firstNutritionNumber(meal?.protein, targets?.proteinG, foodTotals.protein),
    carbs: firstNutritionNumber(meal?.carbs, targets?.carbsG, foodTotals.carbs),
    fat: firstNutritionNumber(meal?.fat, targets?.fatG, foodTotals.fat),
  };
}

/**
 * The client's log of an exercise, as the calendar reads it (shared/models/calendar-day.ts): by exercise id, else by
 * its number (letter or position), else by position only for an old log that has neither (never another exercise's).
 */
export function findExerciseLog(logs: any[], exercise: any, index: number): any {
  const byPosition = logs[index];
  const letter = String.fromCharCode(65 + index);
  return logs.find((log: any) => !!exercise?.id && log?.exerciseId === exercise.id)
    || logs.find((log: any) =>
      log?.displayNumber === letter || String(log?.displayNumber ?? '') === String(index + 1))
    || (byPosition && !byPosition.exerciseId && byPosition.displayNumber == null ? byPosition : null);
}

/** Every workout day of the plans (rest days and empty days left out), the latest first. */
export function buildWorkoutActivities(plans: any[]): WorkoutActivity[] {
  const today = startOfDay(new Date()).getTime();
  const activities: WorkoutActivity[] = [];

  for (const plan of plans || []) {
    const days = plan?.workoutDays || [];
    const planStart = safeDate(plan?.startDate);
    days.forEach((day: any, index: number) => {
      if (day?.restDay === true) return;
      const scheduledDate = resolveProgramDayDate(day, planStart, index);
      if (!scheduledDate) return;
      const sessions = day?.workoutSessions || [];
      const exercises = sessions.flatMap((session: any) => session?.exercises || []);
      if (!exercises.length) return;

      const logs = day?.clientExerciseLogs || [];
      const skippedCount = logs.filter((log: any) => log?.skipped === true).length;
      // Each exercise counts once: done (logged as completed, or at least one set done), partial among them.
      let completedCount = 0;
      let partialCount = 0;
      let completedSets = 0;
      let missedSets = 0;
      let pendingSets = 0;
      let totalSets = 0;
      // Les séries d'échauffement ne comptent pas dans les totaux de séries (sauf si la séance n'a que ça).
      let warmupSets = 0;
      let warmupDone = 0;
      const onlyWarmup = exercises.every((exercise: any) => (exercise?.sets || []).every((set: any) => isWarmupSetType(set?.type)));
      exercises.forEach((exercise: any, exerciseIndex: number) => {
        const log = findExerciseLog(logs, exercise, exerciseIndex);
        const plannedSets = exercise?.sets || [];
        let exerciseDone = 0;
        let exerciseMissed = 0;
        plannedSets.forEach((set: any, setIndex: number) => {
          const actual = (log?.sets || []).find((item: any) =>
            Number(item?.setNumber) === Number(set?.setNumber || setIndex + 1)
          );
          const setStatus = String(actual?.status || '').toUpperCase();
          const missed = setStatus === 'MISSED' || actual?.missed === true;
          const done = !missed && (setStatus === 'COMPLETED' || setStatus === 'DONE' || actual?.completed === true || (!!actual && setStatus !== 'PENDING'));
          if (missed) exerciseMissed++;
          if (done) exerciseDone++;
          if (!onlyWarmup && isWarmupSetType(set?.type)) {
            warmupSets++;
            if (done) warmupDone++;
            return;
          }
          totalSets++;
          if (missed) missedSets++;
          else if (done) completedSets++;
          else pendingSets++;
        });
        if (log?.skipped) return;
        if (log?.completed === true || exerciseDone > 0) completedCount++;
        if (exerciseDone > 0 && exerciseMissed > 0) partialCount++;
      });
      const rawStatus = String(day?.status || '').toUpperCase();
      const completionMode = String(day?.clientCompletionMode || '').toUpperCase();
      const status = activityStatus(rawStatus, completionMode, scheduledDate, today);
      const sessionActivities = workoutSessionActivities(day, scheduledDate, today, currentLang() === 'fr');
      if (status === 'COMPLETED_AFTER_WORKOUT') {
        completedCount = Math.max(0, exercises.length - skippedCount);
        completedSets = Math.max(0, totalSets - missedSets);
        pendingSets = 0;
      } else if (status === 'COMPLETED' && !logs.length) {
        completedCount = exercises.length;
        completedSets = totalSets;
        pendingSets = 0;
      } else if (status === 'MISSED') {
        missedSets = totalSets;
        completedSets = 0;
        pendingSets = 0;
      }

      const dayNumber = Number(day?.dayNumber || index + 1);
      activities.push({
        id: day?.id || `${plan?.id || 'plan'}-${dayNumber}`,
        planId: plan?.id || '',
        programName: plan?.name || 'Workout program',
        programDescription: plan?.details || plan?.description || '',
        week: Math.max(1, Math.ceil(dayNumber / 7)),
        dayInWeek: ((dayNumber - 1) % 7) + 1,
        workoutName:
          sessionActivities.map(session => session.name).join(' + ') ||
          sessions.find((session: any) => String(session?.name || '').trim())?.name ||
          day?.name ||
          day?.title ||
          day?.dayOfWeek ||
          `Day ${dayNumber}`,
        scheduledDate,
        status,
        durationSeconds: status === 'COMPLETED_AFTER_WORKOUT'
          ? null
          : Number(day?.workoutElapsedSeconds || 0) || null,
        completedCount: Math.min(exercises.length, completedCount),
        skippedCount,
        totalExercises: exercises.length,
        partialCount,
        completedSets,
        missedSets,
        pendingSets,
        totalSets,
        warmupSkipped: warmupSets > 0 && warmupDone === 0 && logs.length > 0
          && (status === 'COMPLETED' || status === 'COMPLETED_AFTER_WORKOUT'),
        overallNote: day?.overallWorkoutNote || '',
        missedReason: day?.missedReason || day?.statusReason || day?.overallWorkoutNote || '',
        exercises,
        exerciseLogs: logs,
        sessions: sessionActivities,
      });
    });
  }

  return activities.sort(
    (a, b) => b.scheduledDate.getTime() - a.scheduledDate.getTime()
  );
}

/** Every nutrition day of the plans up to today, the latest first. */
function hasText(value: unknown): boolean {
  const text = String(value ?? '').trim();
  return !!text && text !== 'null';
}

export function buildNutritionActivities(plans: any[]): NutritionActivity[] {
  const today = startOfDay(new Date()).getTime();
  const activities: NutritionActivity[] = [];

  for (const plan of plans || []) {
    const planStart = safeDate(plan?.startDate);
    (plan?.mealDays || []).forEach((day: any, index: number) => {
      const scheduledDate = resolveProgramDayDate(day, planStart, index);
      if (!scheduledDate || scheduledDate.getTime() > today) return;

      // The meals the client sees: an empty one can never be reported, it would keep the day from being done.
      const meals = plannedMeals(day).map((meal: any) => {
        const macros = resolveNutritionMealMacros(meal);
        return { ...meal, ...macros };
      });
      const rawMealLogs = day?.clientMealLogs || day?.mealLogs || day?.loggedMeals || [];
      const mealLogs = rawMealLogs.map((log: any, logIndex: number) => {
        const mealId = log?.mealId || meals[logIndex]?.id;
        const photoUrl = log?.photoUrl || log?.imageUrl || '';

        return {
          ...log,
          mealId,
          photoUrl,
        };
      });
      const rawStatus = String(
        day?.nutritionStatus || day?.clientStatus || day?.status || ''
      ).toUpperCase().replace('-', '_');
      const offPlan = rawStatus === 'OFF_PLAN' || rawStatus === 'OFFPLAN' ||
        day?.offPlan === true || day?.followedPlan === false;
      const loggedMeals = mealLogs.filter((log: any) => {
        const logStatus = String(log?.status || log?.completionMode || '').toUpperCase();
        return log?.logged === true ||
          ['AS_PLANNED', 'COMPLETED', 'MODIFIED', 'SKIPPED'].includes(logStatus);
      }).length;
      let status: NutritionActivityStatus;

      if (offPlan) status = 'OFF_PLAN';
      else if (rawStatus === 'COMPLETED') status = 'COMPLETED';
      // A past day whose meals are all reported is done, even if the client did not close it.
      else if (scheduledDate.getTime() < today && meals.length > 0 && loggedMeals >= meals.length) status = 'COMPLETED';
      else if (rawStatus === 'IN_PROGRESS' || loggedMeals > 0) status = 'IN_PROGRESS';
      // A photo or a note alone (no "as planned / modified / skipped" yet) is still something the client sent.
      else if (mealLogs.some((log: any) => hasText(log?.photoPath) || hasText(log?.photoUrl) || hasText(log?.note))) status = 'IN_PROGRESS';
      // Today is not over: nothing reported yet is « en cours », not « non renseigné ».
      else if (scheduledDate.getTime() === today) status = 'IN_PROGRESS';
      else status = 'NOT_LOGGED';

      const asPlannedMeals = mealLogs.filter((log: any) => {
        const value = String(log?.status || log?.completionMode || '').toUpperCase();
        return value === 'AS_PLANNED' || value === 'COMPLETED' || log?.asPlanned === true;
      }).length;
      const modifiedMeals = mealLogs.filter((log: any) => {
        const value = String(log?.status || log?.completionMode || '').toUpperCase();
        return value === 'MODIFIED' || log?.modified === true;
      }).length;
      const skippedMeals = mealLogs.filter((log: any) => {
        const value = String(log?.status || log?.completionMode || '').toUpperCase();
        return value === 'SKIPPED' || log?.skipped === true;
      }).length;
      const mealTotals = meals.reduce((sum: any, meal: any) => ({
        calories: sum.calories + meal.calories,
        protein: sum.protein + meal.protein,
        carbs: sum.carbs + meal.carbs,
        fat: sum.fat + meal.fat,
      }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
      const dayTargets = day?.dayTargets || {};
      const totals = {
        calories: firstNutritionNumber(dayTargets?.calories, day?.totalCalories, mealTotals.calories),
        protein: firstNutritionNumber(dayTargets?.proteinG, day?.totalProtein, mealTotals.protein),
        carbs: firstNutritionNumber(dayTargets?.carbsG, day?.totalCarbs, mealTotals.carbs),
        fat: firstNutritionNumber(dayTargets?.fatG, day?.totalFat, mealTotals.fat),
      };
      const photos = mealLogs.flatMap((log: any, logIndex: number) => {
        const urls = [log?.photoUrl, log?.imageUrl, ...(log?.photos || [])]
          .map((photo: any) => typeof photo === 'string' ? photo : photo?.url)
          .filter(Boolean);
        const mealIndex = meals.findIndex((meal: any) => meal?.id === log?.mealId);
        return urls.map((url: string) => ({
          url,
          label: log?.mealName || meals[mealIndex >= 0 ? mealIndex : logIndex]?.name || '',
          mealNumber: (mealIndex >= 0 ? mealIndex : logIndex) + 1,
          time: log?.photoAt || log?.loggedAt || log?.createdAt || '',
          mealId: log?.mealId,
        }));
      });
      const dayNumber = Number(day?.dayNumber || index + 1);

      activities.push({
        id: day?.id || `${plan?.id || 'nutrition'}-${dayNumber}`,
        planId: plan?.id || '',
        programName: plan?.name || 'Nutrition plan',
        week: Math.max(1, Math.ceil(dayNumber / 7)),
        dayInWeek: ((dayNumber - 1) % 7) + 1,
        dayName: day?.name || `Day ${dayNumber}`,
        scheduledDate,
        status,
        meals,
        mealLogs,
        plannedMeals: meals.length,
        loggedMeals,
        asPlannedMeals,
        modifiedMeals,
        skippedMeals,
        hunger: day?.hunger ?? day?.dailyFeedback?.hunger ?? '',
        energy: day?.energy ?? day?.dailyFeedback?.energy ?? '',
        digestion: day?.digestion ?? day?.dailyFeedback?.digestion ?? '',
        overallNote: day?.overallNote ?? day?.clientNote ?? day?.dailyFeedback?.note ?? '',
        loggedAt: day?.loggedAt || day?.updatedAt || '',
        totals,
        photos,
      });
    });
  }

  return activities.sort((a, b) => b.scheduledDate.getTime() - a.scheduledDate.getTime());
}

/* ---------- Labels shared by the lists and the detail window ---------- */

export function workoutActivityStatusLabel(translate: TranslateService, activity: Pick<WorkoutActivity, 'status'>): string {
  const status = activity.status === 'COMPLETED_AFTER_WORKOUT' ? 'COMPLETED'
    : activity.status === 'NOT_STARTED' ? 'UPCOMING'
    : activity.status === 'OVERDUE' ? 'NOT_LOGGED'
    : activity.status;
  return translate.instant(`WORKOUT_ACTIVITY_STATUS_${status}`);
}

export function workoutActivityMode(translate: TranslateService, activity: WorkoutActivity): string {
  if (activity.status === 'COMPLETED_AFTER_WORKOUT') return translate.instant('AFTER_WORKOUT');
  if (activity.status === 'COMPLETED') return translate.instant('LIVE_WORKOUT');
  if (activity.status === 'IN_PROGRESS') return translate.instant('ONGOING');
  if (activity.status === 'OVERDUE') return translate.instant('NO_ACTIVITY');
  if (activity.status === 'MISSED') return translate.instant('WORKOUT_MISSED');
  return translate.instant('NOT_STARTED_LABEL');
}

export function workoutActivityDuration(translate: TranslateService, activity: WorkoutActivity): string {
  if (activity.status === 'COMPLETED_AFTER_WORKOUT' || activity.status === 'MISSED') return translate.instant('NOT_RECORDED');
  if (activity.durationSeconds === null) return '—';
  const minutes = Math.floor(activity.durationSeconds / 60);
  const seconds = activity.durationSeconds % 60;
  return minSecLabel(minutes, seconds);
}

/** « 5 min 1s »; in Arabic « 5 د 1 ث » (دقيقة / ثانية). */
export function minSecLabel(minutes: number, seconds: number): string {
  const [min, sec] = currentLang() === 'ar' ? [' د', ' ث'] : [' min', 's'];
  return minutes ? `${minutes}${min}${seconds ? ` ${seconds}${sec}` : ''}` : `${seconds}${sec}`;
}

/** The day's pill: « En cours » only today; a past day with some meals reported is « Partiel ». */
export function nutritionDayStatusLabel(translate: TranslateService, activity: NutritionActivity): string {
  if (activity.status === 'IN_PROGRESS' && activity.scheduledDate.getTime() < startOfDay(new Date()).getTime()) {
    return translate.instant('NUTRITION_ACTIVITY_STATUS_PARTIAL');
  }
  return translate.instant(`NUTRITION_ACTIVITY_STATUS_${activity.status}`);
}
