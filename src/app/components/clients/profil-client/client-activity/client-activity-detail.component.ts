import { MacroChartComponent } from '@shared/components/macro-chart/macro-chart.component';
import { WorkoutReactionComponent } from './workout-reaction.component';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { catchError, of } from 'rxjs';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { MealplanDayService } from 'app/service/mealplan-day.service';
import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { DayFeeling, dayFeelingOn, feelingText } from '@shared/models/calendar-day';
import {
  NutritionActivity,
  WorkoutActivity,
  findExerciseLog,
  minSecLabel,
  nutritionDayStatusLabel,
  workoutActivityDuration,
  workoutActivityMode,
  workoutActivityStatusLabel,
} from './client-activity';
import { foodMacros, portionLabel, portionValue } from '../../shared/client-plan-utils';
import { intlLocale, pickText } from '@shared/i18n/app-lang';

/**
 * What the client did on a workout or nutrition day, read-only for the coach (profile dashboard, coach dashboard).
 * The host keeps the open day, Escape and the page scroll lock.
 */
@Component({
  selector: 'app-client-activity-detail',
  standalone: true,
  imports: [CommonModule, TranslateModule, MacroChartComponent, WorkoutReactionComponent],
  templateUrl: './client-activity-detail.component.html',
  styleUrls: ['./client-activity.scss', './client-activity-detail.component.scss'],
})
export class ClientActivityDetailComponent implements OnChanges {
  @Input() workout: WorkoutActivity | null = null;
  @Input() nutrition: NutritionActivity | null = null;
  @Input() clientName = '';
  /** The client of the day: the coach can react to a workout done (« Féliciter votre client », 2026-12-23). */
  @Input() clientId = '';
  /** Coach dashboard: the day is being read, or could not be shown (translation key). */
  @Input() loading = false;
  @Input() notice: string | null = null;
  @Input() showProfileLink = false;
  /** The client's « Programmes » tab: « Modifier » opens the day in the editor. */
  @Input() canEdit = false;
  /** The calendar (a workout done or past): « Voir dans l'éditeur » instead of « Modifier la séance ». */
  @Input() editLabel: string | null = null;
  /** « Envoyer un message »: hidden for an assistant without the messages (the calendar). */
  @Input() canMessage = true;
  /**
   * 2026-12-30: « Répondre » under each thing the client wrote (their note, a reason, an exercise, a meal): the host
   * opens the chat on the client with that text quoted ({@link reply}). Off where the host has no chat to open.
   */
  @Input() canReply = false;
  @Output() edit = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();
  @Output() message = new EventEmitter<void>();
  /** The message ready in the chat: « Votre note du jeudi 10 décembre sur Squat : « … » », the coach writes under it. */
  @Output() reply = new EventEmitter<string>();
  @Output() openProfile = new EventEmitter<void>();

  /**
   * 2026-12-30: how the client felt that day in their nutrition (hunger, energy, digestion), under the workout's note:
   * a « Dur » with a low energy says why. Null when they noted none (nothing shown) or the coach cannot read nutrition
   * (an assistant without it: the server sends no meal plan).
   */
  dayFeeling: DayFeeling | null = null;
  private feelingRead = 0;
  private readonly schedule = inject(ProgramScheduleService);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor(
    private translate: TranslateService,
    private coachSettingsService: CoachSettingsService,
    private mealplanDayService: MealplanDayService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['nutrition'] && this.nutrition) this.loadNutritionPhotoUrls(this.nutrition);
    if (changes['workout'] || changes['clientId']) this.loadDayFeeling();
  }

  /** The client's nutrition day of the workout's date, read from their calendar (a day to come has nothing to read). */
  private loadDayFeeling(): void {
    const read = ++this.feelingRead;
    this.dayFeeling = null;
    const activity = this.workout;
    if (!activity || !this.clientId || activity.status === 'UPCOMING' || activity.status === 'NOT_STARTED') return;
    const date = activity.scheduledDate;
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    this.schedule.calendar(this.clientId, iso, iso).subscribe({
      next: (period) => {
        if (read !== this.feelingRead) return; // another day opened meanwhile
        this.dayFeeling = dayFeelingOn(period?.mealPlans || [], iso);
        this.cdr.markForCheck();
      },
      error: () => undefined, // a line less, nothing else changes
    });
  }

  /** « Faim : Élevée · Énergie : Basse · Digestion : Bonne », only what the client noted. */
  dayFeelingLine(feeling: DayFeeling): string {
    const part = (label: string, kind: 'HUNGER' | 'ENERGY' | 'DIGESTION', value: string) =>
      value ? `${this.translate.instant(label)} : ${feelingText(this.translate, kind, value)}` : '';
    return [
      part('CALENDAR_HUNGER', 'HUNGER', feeling.hunger),
      part('CALENDAR_ENERGY', 'ENERGY', feeling.energy),
      part('CALENDAR_DIGESTION', 'DIGESTION', feeling.digestion),
    ].filter(Boolean).join(' · ');
  }

  /** Ce que le client a ressenti sur l'exercice (Facile / Bien / Dur), s'il l'a dit. */
  difficultyLabel(log: any): string | null {
    const lang = this.translate.currentLang;
    switch (String(log?.difficulty ?? '')) {
      case 'EASY': return pickText(lang, 'Easy', 'Facile');
      case 'GOOD': return pickText(lang, 'Just right', 'Bien');
      case 'HARD': return pickText(lang, 'Hard', 'Dur');
      default: return null;
    }
  }

  get dateLocale(): string {
    return intlLocale(this.translate.currentLang, 'en-US');
  }

  /** « Répondre »: the client's text quoted with its day (and what it is about), as the calendar's day panel does. */
  replyTo(date: Date, text: string, label = ''): void {
    const day = date.toLocaleDateString(this.dateLocale, { weekday: 'long', day: 'numeric', month: 'long' });
    const quote = this.translate.instant(label ? 'CALENDAR_REPLY_QUOTE_ON' : 'CALENDAR_REPLY_QUOTE', { date: day, label, text: String(text).trim() });
    this.reply.emit(`${quote}\n\n`);
  }

  /** Stored meal photos are private: their links are asked for when the day opens. */
  private loadNutritionPhotoUrls(activity: NutritionActivity): void {
    activity.mealLogs.forEach((log: any, logIndex: number) => {
      const hasStoredPhoto = log?.photoPath && String(log.photoPath) !== 'null';
      const mealIndex = activity.meals.findIndex((meal: any) => meal?.id === log?.mealId);
      const resolvedMealIndex = mealIndex >= 0 ? mealIndex : logIndex;
      const meal = activity.meals[resolvedMealIndex];
      const mealId = log?.mealId || meal?.id;

      if (!hasStoredPhoto || !activity.planId || !activity.id || !mealId) return;

      this.mealplanDayService
        .getMealPhotoUrl(activity.planId, activity.id, mealId)
        .pipe(catchError(() => of(null)))
        .subscribe((result) => {
          if (!result?.photoUrl) return;

          log.photoUrl = result.photoUrl;
          const existingPhoto = activity.photos.find((photo) =>
            photo.mealId === mealId
          );
          if (existingPhoto) {
            existingPhoto.url = result.photoUrl;
          } else {
            activity.photos.push({
              url: result.photoUrl,
              label: log?.mealName || meal?.name || '',
              mealNumber: resolvedMealIndex + 1,
              time: log?.photoAt || log?.loggedAt || log?.createdAt || '',
              mealId,
            });
          }
        });
    });
  }

  /* ---------- Nutrition ---------- */

  /**
   * The meal's name as the client's app shows it: its stored name (the editors keep « Repas N » equal to the meal's
   * place, 2026-12-22), « Repas N » only when it has none. Never renumbered here: the client and the coach read the same.
   */
  mealLabel(meal: { name?: string } | null | undefined, index: number): string {
    const name = String(meal?.name || '').trim();
    return name || this.translate.instant('MEAL_NUMBER', { number: Math.max(0, index) + 1 });
  }

  photoLabel(photo: { label: string; mealNumber?: number }): string {
    return photo.mealNumber ? this.mealLabel({ name: photo.label }, photo.mealNumber - 1) : photo.label || this.translate.instant('MEAL_PHOTO');
  }

  nutritionDayStatusLabel(activity: NutritionActivity): string {
    return nutritionDayStatusLabel(this.translate, activity);
  }

  nutritionReportTitle(activity: NutritionActivity): string {
    return activity.status === 'IN_PROGRESS' || activity.status === 'OFF_PLAN'
      ? this.translate.instant('REVIEW_LOG_FOR_DAY', { day: activity.dayName })
      : this.translate.instant('NUTRITION_REPORT_FOR_DAY', { day: activity.dayName });
  }

  nutritionMealLog(activity: NutritionActivity, index: number): any {
    const meal = activity.meals[index];
    return activity.mealLogs.find((log: any) =>
      meal?.id && log?.mealId === meal.id
    ) || activity.mealLogs[index] || null;
  }

  nutritionMealState(log: any): string {
    if (!log) return 'Not logged';
    const value = String(log?.status || log?.completionMode || '').toUpperCase();
    if (value === 'SKIPPED' || log?.skipped) return 'Skipped';
    if (value === 'MODIFIED' || log?.modified) return 'Modified';
    if (value === 'OFF_PLAN' || log?.offPlan) return 'Off-plan';
    // A photo or a note without report: the client did not say whether the plan was followed.
    if (!value && !log?.asPlanned && !log?.logged) return 'Not logged';
    return 'As planned';
  }

  nutritionMealStateLabel(log: any): string {
    if (!log) return this.translate.instant('NUTRITION_MEAL_NOT_LOGGED');
    const value = String(log?.status || log?.completionMode || '').toUpperCase();
    if (value === 'SKIPPED' || log?.skipped) return this.translate.instant('NUTRITION_MEAL_SKIPPED');
    if (value === 'MODIFIED' || log?.modified) {
      // « Modifié · ½ »: the part of the meal the client said he ate; « Modifié » alone when he ticked off the foods
      // (each food not eaten is shown).
      const part = this.notEatenIds(log).length ? '' : portionLabel(this.nutritionMealPortion(log));
      return this.translate.instant('MODIFIED') + (part ? ` · ${part}` : '');
    }
    if (value === 'OFF_PLAN' || log?.offPlan) return this.translate.instant('NUTRITION_ACTIVITY_STATUS_OFF_PLAN');
    if (!value && !log?.asPlanned && !log?.logged) {
      const photo = (log?.photoPath && String(log.photoPath) !== 'null') || log?.photoUrl;
      return this.translate.instant(photo ? 'MEAL_PHOTO_SENT' : 'NUTRITION_MEAL_NOT_LOGGED');
    }
    return this.translate.instant('AS_PLANNED');
  }

  /** Part of a « modified » meal eaten (¼, ½, ¾, all); 1 for any other report and the older ones. */
  nutritionMealPortion(log: any): number {
    return this.nutritionMealState(log) === 'Modified' ? portionValue(log?.portion) : 1;
  }

  /** What the client ate of a meal: its planned value times the part eaten, or minus the foods he did not eat. */
  nutritionMealValue(log: any, meal: any, key: 'calories' | 'protein' | 'carbs' | 'fat'): number {
    const planned = Number(log?.[key] || meal?.[key] || 0);
    const left = (meal?.foods || []).filter((food: any) => this.foodNotEaten(log, food));
    if (left.length) {
      const out = left.reduce((sum: number, food: any) => sum + Number(foodMacros(food)[key] || 0), 0);
      return Math.max(0, Math.round(planned - out));
    }
    return Math.round(planned * this.nutritionMealPortion(log));
  }

  /** Foods of a « modified » meal the client did not eat (ticked off one by one, 2027-01-02). */
  private notEatenIds(log: any): string[] {
    if (this.nutritionMealState(log) !== 'Modified' || !Array.isArray(log?.notEatenFoodIds)) return [];
    return log.notEatenFoodIds.map((id: any) => String(id));
  }

  foodNotEaten(log: any, food: any): boolean {
    const id = String(food?.id ?? '');
    return !!id && this.notEatenIds(log).includes(id);
  }

  /**
   * 2026-12-23: what the client ate, from what they reported (as planned, a part of a modified meal, an option chosen,
   * nothing for a skipped or unreported meal), next to the day's targets. Null when nothing can be said: no report
   * yet, or a day off the plan.
   */
  nutritionEaten(activity: NutritionActivity): { calories: number; protein: number; carbs: number; fat: number } | null {
    if (activity.status === 'OFF_PLAN' || activity.status === 'NOT_LOGGED') return null;
    // A day marked done without a report per meal: eaten as planned.
    const allPlanned = activity.status === 'COMPLETED' && !activity.mealLogs.length;
    let reported = false;
    const total = { calories: 0, protein: 0, carbs: 0, fat: 0 };
    activity.meals.forEach((meal: any, index: number) => {
      const log = this.nutritionMealLog(activity, index);
      const state = allPlanned ? 'As planned' : this.nutritionMealState(log);
      if (state === 'Not logged' || state === 'Off-plan') return;
      reported = true;
      if (state === 'Skipped') return;
      (['calories', 'protein', 'carbs', 'fat'] as const).forEach((key) => (total[key] += this.nutritionMealValue(allPlanned ? null : log, meal, key)));
    });
    return reported ? total : null;
  }

  /** « Remplacé par le client (prévu : Riz 150 g) » on a food the client swapped. */
  replacedLabel(food: any): string {
    const planned = food?.replacedFrom;
    if (!planned) return '';
    const quantity = Number(planned.quantity);
    const amount = Number.isFinite(quantity) && quantity > 0 ? String(Math.round(quantity * 100) / 100) : '';
    const text = [planned.name, amount, planned.unit].filter((part) => part !== null && part !== undefined && String(part).trim()).join(' ');
    return text ? this.translate.instant('FOOD_REPLACED_BY_CLIENT', { planned: text }) : '';
  }

  /* ---------- Workout ---------- */

  workoutActivityDetailTitle(activity: WorkoutActivity): string {
    const dayLabel = `${this.translate.instant('DAY')} ${activity.dayInWeek}`;
    const name = activity.workoutName.trim();
    return !name || /^(day|jour)\s*\d+$/i.test(name) ? dayLabel : `${dayLabel} – ${name}`;
  }

  workoutActivityStatusLabel(activity: Pick<WorkoutActivity, 'status'>): string {
    return workoutActivityStatusLabel(this.translate, activity);
  }

  workoutActivityMode(activity: WorkoutActivity): string {
    return workoutActivityMode(this.translate, activity);
  }

  workoutActivityDuration(activity: WorkoutActivity): string {
    return workoutActivityDuration(this.translate, activity);
  }

  workoutActivityLog(activity: WorkoutActivity, exercise: any, index: number): any {
    return findExerciseLog(activity.exerciseLogs, exercise, index);
  }

  /** A set as the coach planned it or the client did it: « 10 rép. · 20 kg », or its duration for a timed set. */
  formatActivitySet(set: any, exercise: any): string {
    // Exercice au temps d'un circuit ou d'un superset : secondes (durationSec).
    if (String(exercise?.measure || '').toUpperCase() === 'TIME') {
      const sec = Number(set?.durationSec);
      if (!Number.isFinite(sec) || sec <= 0) return '—';
      const weight = Number(set?.weight) > 0
        ? ` · ${this.formatActivityWeight(set?.weight)} ${this.coachSettingsService.getWeightUnit()}` : '';
      return `${minSecLabel(0, sec)}${weight}`;
    }
    const duration = Number(set?.duration);
    const timed = String(exercise?.type || exercise?.exerciseRef?.type || '').toUpperCase() === 'CARDIO'
      || (Number.isFinite(duration) && duration > 0 && !set?.reps);
    if (timed) {
      if (!Number.isFinite(duration) || duration <= 0) return '—';
      const minutes = Math.floor(duration / 60);
      const seconds = Math.round(duration % 60);
      return minSecLabel(minutes, seconds);
    }
    const reps = set?.reps ?? '—';
    return `${reps} ${this.translate.instant('REPS_SHORT')} · ${this.formatActivityWeight(set?.weight)} ${this.coachSettingsService.getWeightUnit()}`;
  }

  performedSet(log: any, plannedSet: any, index: number): any {
    return (log?.sets || []).find(
      (set: any) => Number(set?.setNumber) === Number(plannedSet?.setNumber || index + 1)
    ) || null;
  }

  exerciseActivityState(activity: WorkoutActivity, exercise: any, index: number): string {
    const log = this.workoutActivityLog(activity, exercise, index);
    if (log?.skipped) return 'Skipped';
    const statuses = (exercise?.sets || []).map((set: any, setIndex: number) =>
      this.workoutSetStatus(activity, exercise, index, set, setIndex)
    );
    if (statuses.includes('Done') && statuses.includes('Missed')) return 'Partially completed';
    if (log?.completed) return 'Completed';
    if (activity.status === 'COMPLETED_AFTER_WORKOUT') return 'Completed';
    if (activity.status === 'COMPLETED' && !activity.exerciseLogs.length) return 'Completed';
    if (activity.status === 'IN_PROGRESS' && log) return 'In progress';
    return 'Pending';
  }

  exerciseActivityStateLabel(activity: WorkoutActivity, exercise: any, index: number): string {
    const state = this.exerciseActivityState(activity, exercise, index);
    // « En attente » only while the workout can still go on: finished, nothing ticked; past and never logged.
    if (state === 'Pending' && activity.status === 'COMPLETED') return this.translate.instant('EXERCISE_ACTIVITY_UNCHECKED');
    if (state === 'Pending' && activity.status === 'OVERDUE') return this.translate.instant('EXERCISE_ACTIVITY_NOT_LOGGED');
    const key = `EXERCISE_ACTIVITY_${state.toUpperCase().replace(/ /g, '_')}`;
    return this.translate.instant(key);
  }

  exerciseStateIcon(activity: WorkoutActivity, exercise: any, index: number): string {
    switch (this.exerciseActivityState(activity, exercise, index)) {
      case 'Completed': return 'fa-circle-check';
      case 'Partially completed': return 'fa-circle-half-stroke';
      case 'Skipped': return 'fa-circle-minus';
      case 'In progress': return 'fa-circle-play';
      default: return 'fa-clock';
    }
  }

  workoutSetStatus(activity: WorkoutActivity, exercise: any, exerciseIndex: number, set: any, setIndex: number): string {
    const log = this.workoutActivityLog(activity, exercise, exerciseIndex);
    const actual = this.performedSet(log, set, setIndex);
    const status = String(actual?.status || '').toUpperCase();
    if (status === 'MISSED' || actual?.missed === true) return 'Missed';
    if (status === 'COMPLETED' || status === 'DONE' || actual?.completed === true || (actual && status !== 'PENDING')) return 'Done';
    if (activity.status === 'COMPLETED_AFTER_WORKOUT' || (activity.status === 'COMPLETED' && !activity.exerciseLogs.length)) return 'Done';
    if (activity.status === 'MISSED' || log?.skipped) return 'Missed';
    return 'Pending';
  }

  workoutSetStatusLabel(activity: WorkoutActivity, exercise: any, exerciseIndex: number, set: any, setIndex: number): string {
    const status = this.workoutSetStatus(activity, exercise, exerciseIndex, set, setIndex);
    if (status === 'Pending' && activity.status === 'COMPLETED') return this.translate.instant('WORKOUT_SET_STATUS_UNCHECKED');
    if (status === 'Pending' && activity.status === 'OVERDUE') return '—';
    return this.translate.instant(`WORKOUT_SET_STATUS_${status.toUpperCase()}`);
  }

  exerciseSetSummary(activity: WorkoutActivity, exercise: any, index: number): string {
    const sets = exercise?.sets || [];
    const done = sets.filter((set: any, setIndex: number) => this.workoutSetStatus(activity, exercise, index, set, setIndex) === 'Done').length;
    const missed = sets.filter((set: any, setIndex: number) => this.workoutSetStatus(activity, exercise, index, set, setIndex) === 'Missed').length;
    return this.translate.instant('EXERCISE_SET_SUMMARY', { sets: sets.length, done, missed });
  }

  formatActivityDate(date: Date): string {
    return date.toLocaleDateString(intlLocale(this.translate.currentLang, 'en-US'), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  formatActivityRest(set: any): string {
    const min = Number(set?.restMin || 0);
    const sec = Number(set?.restSec || 0);
    return `${min}:${String(sec).padStart(2, '0')}`;
  }

  private formatActivityWeight(value: any): string {
    const converted = this.coachSettingsService.convertWeightFromKg(value);
    return converted === null ? '—' : this.coachSettingsService.formatNumber(converted);
  }

  workoutSetTypeLabel(type: any): string {
    const value = String(type || 'REGULAR').toUpperCase();
    if (value === 'WARM_UP') return this.translate.instant('SET_TYPE_WARM_UP');
    if (value === 'DROP_SET') return this.translate.instant('SET_TYPE_DROP_SET');
    if (value === 'FAILURE') return this.translate.instant('SET_TYPE_FAILURE');
    return '—';
  }
}
