import { MacroChartComponent } from '@shared/components/macro-chart/macro-chart.component';
import { Component, Input, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription, catchError, distinctUntilChanged, forkJoin, map, of, skip } from 'rxjs';
import { ProgramPauseState } from 'app/service/program-pause.state';
import { environment } from '@env/environment';
import { NutritionService } from 'app/service/nutrition.service';
import { MealplanDayService } from 'app/service/mealplan-day.service';
import { FoodReplacementGroupItem, FoodReplacementGroupsService } from 'app/service/food-replacement-groups.service';
import { DocumentService } from 'app/service/document.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { CompletionCelebrationComponent } from '../shared/completion-celebration.component';
import { CelebrationView, nutritionCelebration } from '../shared/celebration';
import { WeekMark, WeekStripComponent, addDays, mondayOf } from '../shared/week-strip.component';
import { HistoryTimelineComponent } from '../shared/history-timeline.component';
import {
  NutritionTotals, capitalizeFirst, clientVisibleMeals, consumedTotals, dateKey, foodMacros, isMealReported,
  mealMacros, mealPortion, mealReportStatus, planDate, portionLabel, programWeek, targetTotals,
  canTickFoods, eatenPart, notEatenFoodIds,
} from '../shared/client-plan-utils';
import { arLocaleOr, enOrAr } from '@shared/i18n/app-lang';
import { loadErrorText } from '@shared/models/http-error-message';

/** A day with only macros (no meal): one free photo of the day, sent as the meal « day » (CE MealDayServiceImpl.DAY_PHOTO_ID). */
const DAY_PHOTO = { id: 'day', name: '' };

/** Days during which the client can correct a finished day (ClientDayRules.CLIENT_EDIT_DAYS on the server). */
const CLIENT_EDIT_DAYS = 7;

type MealStatus = 'AS_PLANNED' | 'MODIFIED' | 'SKIPPED';
interface DayItem { plan: any; day: any; date: Date; }
/** One day of the week shown: its date and what is planned on it (nothing = empty line). */
interface WeekRow { key: string; date: Date; today: boolean; selected: boolean; items: DayItem[]; }
interface FileProgram { plan: any; type: 'PDF' | 'EXCEL'; isCurrent: boolean; upcoming: boolean; }
interface ReplacementOption { item: FoodReplacementGroupItem; groupId?: string; quantity: number; name: string; calories: number; protein: number; carbs: number; fat: number; }

/**
 * Client nutrition, same content and logic as the mobile NutritionScreen and NutritionDetailScreen: month list
 * (upcoming / past), nutrition files, the day page (macro charts, meals with recipe, foods and swaps, meal
 * reports and photos, daily feedback, complete day / off-plan).
 */
import { programFileClientSaveName, programFileOpenErrorKey } from '@shared/models/program-file-check';
import { clientCanSwapFromIds, swappableIdsFromServer } from 'app/components/nutrition/food-servings/client-swap-mark';
import { fileProgramWeek, isFilePlan } from '@shared/models/program-file-check';
import { isoDate } from '@shared/models/program-schedule';
import { ProgramFileViewerComponent } from '@shared/components/program-file-viewer/program-file-viewer.component';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ProgramPdfService } from '@shared/program-pdf/program-pdf.service';
import { openPdfWindow, printInWindow, programForDate } from '@shared/program-pdf/program-pdf';
@Component({
  selector: 'app-client-nutrition',
  standalone: true,
  imports: [MacroChartComponent, CommonModule, FormsModule, FeatherModule, TranslateModule, ProgramFileViewerComponent, CompletionCelebrationComponent, WeekStripComponent, HistoryTimelineComponent],
  templateUrl: './client-nutrition.component.html',
  styleUrl: './client-nutrition.component.scss',
})
export class ClientNutritionComponent implements OnInit, OnDestroy {
  @Input() previewClientId = '';
  /** The tab to open first (the coach's « Voir comme mon client » on a file: « Fichiers »). */
  @Input() startTab: 'program' | 'files' = 'program';
  @Input() previewMode = false;

  view: 'list' | 'history' | 'files' | 'file' | 'day' = 'list';
  loading = true;
  error = '';
  upcoming = true;
  month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  /** Week shown in the list (its Monday) and the day opened in it. Display only. */
  weekStart = mondayOf(new Date());
  selectedDate = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  plans: any[] = [];
  /** The program files given by the coach are always shown (audit PDF/Excel, G1): a failed settings read hid them. */
  filesEnabled = true;
  toast: { message: string; tone: 'success' | 'error' | 'info' } | null = null;

  // Day page
  item: DayItem | null = null;
  expandedMeal: number | null = 0;
  hunger = '';
  energy = '';
  digestion = '';
  overallNote = '';
  savingDay = false;
  showCompleteSheet = false;
  showOffPlanSheet = false;
  uploadingMealId: string | null = null;
  mealPhotoUrls = new Map<string, string>();
  coverUrls = new Map<string, string>();
  foodImages = new Map<string, string>();
  viewedPhoto: string | null = null;

  // Meal report sheet
  reportMeal: any | null = null;
  reportStatus: MealStatus = 'AS_PLANNED';
  reportNote = '';
  readonly dayPhoto = DAY_PHOTO;
  /** Part of a « modified » meal eaten: ¼, ½, ¾ or all (1, the default). */
  reportPortion = 1;
  /** Foods of a « modified » meal the client did not eat, when the meal is ticked off food by food (2027-01-02). */
  reportNotEaten = new Set<string>();
  readonly portionOptions: { value: number; label: string }[] = [
    { value: 0.25, label: '¼' }, { value: 0.5, label: '½' }, { value: 0.75, label: '¾' }, { value: 1, label: '' },
  ];

  // Food swap sheet
  loadingSwapFoodId: string | null = null;
  replacingFoodId: string | null = null;
  swapMeal: any | null = null;
  swapFood: any | null = null;
  swapOptions: ReplacementOption[] = [];
  swapSelected: ReplacementOption | null = null;
  /**
   * The foods of the opened plan that have a replacement (as in the app, 2026-12-09: « Changer » showed on every food,
   * then said « Aucun aliment de remplacement trouvé »). Null while unknown: no « Changer » until the answer.
   * Kept 10 minutes per plan.
   */
  swappableFoodRefIds: Set<string> | null = null;
  private static readonly swappableCache = new Map<string, { ids: Set<string>; at: number }>();

  showPdfPreview = false;

  // Files
  openedFile: FileProgram | null = null;
  private fileReturnView: 'list' | 'files' = 'files';
  fileDoneBusy: string | null = null;
  private startTabPicked = false;

  private clientId = sessionStorage.getItem('userId') || '';
  private initialDayId = '';
  private initialPlanId = '';
  private openedInitial = false;
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private subscriptions = new Subscription();
  private plansRequest?: Subscription;
  private readonly pause = inject(ProgramPauseState);

  constructor(
    private nutritionService: NutritionService,
    private mealplanDayService: MealplanDayService,
    private replacementGroups: FoodReplacementGroupsService,
    private documents: DocumentService,
    private translate: TranslateService,
    private route: ActivatedRoute,
    private theme: ClientThemeService,
  ) {}

  get fr(): boolean { return this.translate.currentLang?.startsWith('fr') ?? false; }
  private get locale(): string { return this.fr ? 'fr-FR' : arLocaleOr('en-US'); }
  t(en: string, fr: string): string { return this.fr ? fr : enOrAr(en); }

  ngOnInit(): void {
    this.theme.ensureLoaded();
    if (this.previewClientId) this.clientId = this.previewClientId;
    if (!this.previewMode) {
      // 2026-12-19: the pause starts or ends (the coach is blocked / unblocked): the plans are read again.
      this.subscriptions.add(this.pause.paused$.pipe(distinctUntilChanged(), skip(1)).subscribe(() => this.load()));
      this.subscriptions.add(this.route.queryParamMap.subscribe(params => {
        this.initialDayId = params.get('dayId') || '';
        this.initialPlanId = params.get('planId') || '';
        this.openedInitial = false;
        this.load();
      }));
    } else {
      this.load();
    }
  }

  ngOnDestroy(): void {
    if (this.feedbackTimer) { clearTimeout(this.feedbackTimer); this.sendFeedback(); }
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.subscriptions.unsubscribe();
    this.plansRequest?.unsubscribe();
    document.body.classList.remove('client-workout-detail-open');
  }

  // -------------------------------------------------------------------------
  // Loading (mobile NutritionProvider.load)
  // -------------------------------------------------------------------------
  load(): void {
    if (!this.clientId) { this.loading = false; this.error = this.somethingWentWrong; return; }
    this.plansRequest?.unsubscribe();
    this.loading = !this.plans.length;
    this.error = '';
    this.plansRequest = this.nutritionService.getNutritionPlanByClientId(this.clientId, true).subscribe({
      next: (response: any) => {
        const plans: any[] = Array.isArray(response) ? response : (response?.content || []);
        this.subscriptions.add(this.hydrate(plans).subscribe(full => {
          this.plans = [...full].sort((a, b) =>
            (planDate(b.createdAt)?.getTime() ?? -Infinity) - (planDate(a.createdAt)?.getTime() ?? -Infinity));
          this.loading = false;
          this.pickStartTab();
          this.openInitialTarget();
        }));
      },
      // 2026-12-25: never Angular's technical text (« Http failure response for … »).
      error: err => { this.loading = false; this.error = loadErrorText(err, this.somethingWentWrong); },
    });
  }

  /** Coach preview: plans listed without meals are read in detail (the client list is already complete). */
  private hydrate(plans: any[]) {
    const needsDetail = (plan: any) => !!plan?.id && !this.isFileProgram(plan)
      && (!(plan.mealDays || []).length || (plan.mealDays || []).every((day: any) => !day?.meals?.length));
    if (!this.previewClientId || !plans.some(needsDetail)) return of(plans);
    return forkJoin(plans.map(plan => needsDetail(plan)
      ? this.nutritionService.getNutritionPlanById(plan.id, true).pipe(map((detail: any) => ({ ...detail, ...plan, mealDays: detail?.mealDays || plan.mealDays })), catchError(() => of(plan)))
      : of(plan)));
  }

  private openInitialTarget(): void {
    if (this.openedInitial || this.view === 'day') return;
    if (this.initialPlanId) {
      const plan = this.plans.find(item => item.id === this.initialPlanId);
      if (plan) {
        this.openedInitial = true;
        if (this.isFileProgram(plan)) {
          // From the home card: the file itself opens (« Retour » comes back to the week).
          const file = this.filePrograms.find(item => item.plan.id === plan.id);
          if (file) this.openFile(file); else this.view = 'files';
          return;
        }
        const first = plan.mealDays?.[0];
        const focus = planDate(plan.startDate) || (first ? this.dayDate(plan, first) : null);
        if (focus) { this.month = new Date(focus.getFullYear(), focus.getMonth(), 1); this.showWeekOf(focus); }
        const day = this.initialDayId ? (plan.mealDays || []).find((d: any) => d.id === this.initialDayId) : first;
        if (day) this.openDay({ plan, day, date: this.dayDate(plan, day) || this.today });
        return;
      }
    }
    if (this.initialDayId) {
      for (const plan of this.plans) {
        const day = (plan.mealDays || []).find((d: any) => d.id === this.initialDayId);
        if (day) { this.openedInitial = true; this.openDay({ plan, day, date: this.dayDate(plan, day) || this.today }); return; }
      }
    }
  }

  // -------------------------------------------------------------------------
  // List
  // -------------------------------------------------------------------------
  private get today(): Date { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate()); }
  /** Stored date, else plan start + dayNumber - 1 (mobile fallbackDate); null when neither is known. */
  private dayDate(plan: any, day: any): Date | null {
    const own = planDate(day?.date);
    if (own) return own;
    const start = planDate(plan?.startDate);
    if (!start) return null;
    const number = Number(day?.dayNumber) > 0 ? Number(day.dayNumber) : (plan?.mealDays || []).indexOf(day) + 1;
    return new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.max(number, 1) - 1);
  }

  /** A day with nothing to follow (no visible meal, no target, not a cheat day): not listed. */
  private isEmptyDay(day: any): boolean {
    return !day?.cheatMeal && !clientVisibleMeals(day).length && targetTotals(day).calories <= 0;
  }

  /** NutritionDay.status on mobile: the stored one, else IN_PROGRESS from the day itself, PENDING before. */
  dayStatus(item: DayItem): string {
    const stored = String(item.day?.status || '').trim().toUpperCase();
    if (stored) return stored;
    return item.date.getTime() <= this.today.getTime() ? 'IN_PROGRESS' : 'PENDING';
  }

  private get dayItems(): DayItem[] {
    const items: DayItem[] = [];
    for (const plan of this.plans) {
      if (this.isFileProgram(plan)) continue;
      for (const day of plan.mealDays || []) {
        // Undated days used to all land on today: one "today's plan" card per day of the plan.
        const date = this.dayDate(plan, day);
        if (date && !this.isEmptyDay(day)) items.push({ plan, day, date });
      }
    }
    return items;
  }

  /**
   * By date, as the workouts (and the mobile app): « Upcoming » is today and after, today first; « Past » the days
   * before, whatever their status. A day the client has started today stays in « Upcoming ».
   */
  get visibleItems(): DayItem[] {
    const today = this.today.getTime();
    return this.dayItems
      .filter(item => (this.upcoming ? item.date.getTime() >= today : item.date.getTime() < today))
      .filter(item => item.date.getFullYear() === this.month.getFullYear() && item.date.getMonth() === this.month.getMonth())
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  /**
   * The coach fills a plan as it goes (backlog-programmes.md R6): the client gets the filled days, the plan runs
   * until its end date. Shown in "Upcoming" for the months between the last day received and that end date.
   */
  get preparingNext(): boolean {
    if (!this.upcoming) return false;
    const today = this.today.getTime();
    const monthStart = this.month.getTime();
    const monthEnd = new Date(this.month.getFullYear(), this.month.getMonth() + 1, 0).getTime();
    return this.plans.some(plan => {
      if (this.isFileProgram(plan)) return false;
      const end = planDate(plan?.endDate);
      if (!end || end.getTime() < today) return false;
      const days = (plan.mealDays || []).map((day: any) => this.dayDate(plan, day)?.getTime()).filter((time: any) => Number.isFinite(time));
      const after = days.length ? Math.max(...days) + 86_400_000 : (planDate(plan?.startDate)?.getTime() ?? today);
      const from = Math.max(after, today);
      return from <= end.getTime() && from <= monthEnd && end.getTime() >= monthStart;
    });
  }

  private get isCurrentMonth(): boolean {
    const now = new Date();
    return this.month.getFullYear() === now.getFullYear() && this.month.getMonth() === now.getMonth();
  }
  get canGoPrevious(): boolean { return this.upcoming ? !this.isCurrentMonth : true; }
  get canGoNext(): boolean { return this.upcoming ? true : !this.isCurrentMonth; }
  get monthLabel(): string {
    const label = new Intl.DateTimeFormat(this.locale, { month: 'long', year: 'numeric' }).format(this.month);
    return label ? label[0].toUpperCase() + label.slice(1) : label;
  }

  setTab(upcoming: boolean): void {
    this.upcoming = upcoming;
    const now = new Date();
    const nowIndex = now.getFullYear() * 12 + now.getMonth();
    const viewIndex = this.month.getFullYear() * 12 + this.month.getMonth();
    if (upcoming ? viewIndex < nowIndex : viewIndex > nowIndex) this.month = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  shiftMonth(delta: number): void {
    if (delta < 0 ? !this.canGoPrevious : !this.canGoNext) return;
    this.month = new Date(this.month.getFullYear(), this.month.getMonth() + delta, 1);
  }

  // -------------------------------------------------------------------------
  // Week view: the same days and statuses, shown one week at a time (display only)
  // -------------------------------------------------------------------------
  /** Monday to Sunday of the week shown, each with its planned days. */
  get weekRows(): WeekRow[] {
    const items = this.dayItems;
    const today = this.today.getTime();
    const selected = dateKey(this.selectedDate);
    return Array.from({ length: 7 }, (_, index) => {
      const date = addDays(this.weekStart, index);
      const key = dateKey(date);
      return { key, date, today: date.getTime() === today, selected: key === selected, items: items.filter(item => dateKey(item.date) === key) };
    });
  }

  weekIsEmpty(rows: WeekRow[]): boolean { return rows.every(row => !row.items.length); }

  /** 2026-12-19: the coach's subscription is blocked: « Votre programme est en pause » (never in the coach's preview). */
  get programsPaused(): boolean { return !this.previewMode && this.pause.paused$.value; }

  /** A past day of a pause of the coach, not finished: « En pause », never late nor « not logged ». */
  pausedDay(item: DayItem): boolean {
    return !this.previewMode && item.date.getTime() < this.today.getTime()
      && !['COMPLETED', 'OFF_PLAN'].includes(this.dayStatus(item)) && this.pause.isPausedDay(item.date);
  }

  /** Mark under each day of the strip: ✓ completed, a dot for a planned day (orange when a past day was not finished). */
  get weekMarks(): Record<string, WeekMark> {
    const marks: Record<string, WeekMark> = {};
    const rank: WeekMark[] = ['late', 'planned', 'off', 'done'];
    const today = this.today.getTime();
    for (const row of this.weekRows) {
      for (const item of row.items) {
        const status = this.dayStatus(item);
        if (this.pausedDay(item)) continue;
        const mark: WeekMark = status === 'COMPLETED' ? 'done' : status === 'OFF_PLAN' ? 'off' : item.date.getTime() < today ? 'late' : 'planned';
        if (!marks[row.key] || rank.indexOf(mark) < rank.indexOf(marks[row.key])) marks[row.key] = mark;
      }
    }
    return marks;
  }

  /** Same rule as preparingNext, for the week shown instead of the month. */
  get preparingNextWeek(): boolean {
    const today = this.today.getTime();
    const weekStart = this.weekStart.getTime();
    const weekEnd = addDays(this.weekStart, 6).getTime();
    return this.plans.some(plan => {
      if (this.isFileProgram(plan)) return false;
      const end = planDate(plan?.endDate);
      if (!end || end.getTime() < today) return false;
      const days = (plan.mealDays || []).map((day: any) => this.dayDate(plan, day)?.getTime()).filter((time: any) => Number.isFinite(time));
      const after = days.length ? Math.max(...days) + 86_400_000 : (planDate(plan?.startDate)?.getTime() ?? today);
      const from = Math.max(after, today);
      return from <= end.getTime() && from <= weekEnd && end.getTime() >= weekStart;
    });
  }

  shiftWeek(delta: number): void { this.showWeekOf(addDays(this.weekStart, delta * 7), false); }
  goToday(): void { this.showWeekOf(this.today); }

  /** Shows the week of `date`. The day opened in it: `date` itself, or today / the first planned day when browsing. */
  private showWeekOf(date: Date, select = true): void {
    this.weekStart = mondayOf(date);
    if (select) { this.selectedDate = date; return; }
    const rows = this.weekRows;
    this.selectedDate = (rows.find(row => row.today) ?? rows.find(row => row.items.length) ?? rows[0]).date;
  }

  /** A day of the strip (or of the list) is picked: it opens in the list and comes into view. */
  selectDate(date: Date): void {
    this.selectedDate = date;
    const key = dateKey(date);
    setTimeout(() => document.querySelector(`.cn [data-day="${key}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 0);
  }

  weekdayLabel(date: Date): string { return new Intl.DateTimeFormat(this.locale, { weekday: 'short' }).format(date).toUpperCase(); }
  trackByRow = (_: number, row: WeekRow) => row.key;

  /** The day shown in full under the strip (today at first, or the day picked in the strip). */
  focusRow(rows: WeekRow[]): WeekRow { return rows.find(row => row.selected) ?? rows.find(row => row.today) ?? rows[0]; }
  /** The other days of the week that have something planned: one short line each. */
  otherRows(rows: WeekRow[]): WeekRow[] { return rows.filter(row => !row.selected && row.items.length); }

  /** « Today · Tue, Nov 17 » / « Aujourd’hui · mar. 17 nov. », or the date alone for another day. */
  focusLabel(row: WeekRow): string {
    const date = new Intl.DateTimeFormat(this.locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(row.date);
    return row.today ? `${this.t('Today', 'Aujourd’hui')} · ${date}` : capitalizeFirst(date);
  }

  /** « 4 meals · 2,100 kcal » for the short lines. */
  shortMeta(item: DayItem): string {
    return `${this.mealsCount(this.meals(item).length)} · ${this.formatNumber(this.target(item).calories)} kcal`;
  }

  /** The focus card shows no chip for a simply planned day (the date above already says it). */
  showsFocusChip(item: DayItem): boolean {
    const status = this.dayStatus(item);
    return item.date.getTime() < this.today.getTime() || ['COMPLETED', 'OFF_PLAN', 'IN_PROGRESS'].includes(status);
  }


  // -------------------------------------------------------------------------
  // History: the days up to today on a timeline, under the week strip (display only)
  // -------------------------------------------------------------------------
  /** Day the client last opened from the history: the timeline comes back on it. */
  historyDay: Date | null = null;
  private dayOpenedFrom: 'list' | 'history' = 'list';

  openHistory(): void { this.historyDay = null; this.view = 'history'; window.scrollTo({ top: 0 }); }

  /** Today and before, by day ("2026-11-16"): what is planned later stays on the main page. */
  get historyByDay(): Record<string, DayItem[]> {
    const today = this.today.getTime();
    const byDay: Record<string, DayItem[]> = {};
    for (const item of this.dayItems) {
      if (item.date.getTime() <= today) (byDay[dateKey(item.date)] ||= []).push(item);
    }
    return byDay;
  }

  historyFirstDay(byDay: Record<string, DayItem[]>): Date {
    const first = Object.keys(byDay).sort()[0];
    return (first ? planDate(first) : null) ?? this.today;
  }

  openDayFromHistory(item: DayItem): void {
    this.dayOpenedFrom = 'history';
    this.historyDay = item.date;
    this.openDay(item);
  }

  historyMarks(byDay: Record<string, DayItem[]>): Record<string, WeekMark> {
    const marks: Record<string, WeekMark> = {};
    const rank: WeekMark[] = ['late', 'planned', 'off', 'done'];
    const today = this.today.getTime();
    for (const [key, items] of Object.entries(byDay)) {
      for (const item of items) {
        const status = this.dayStatus(item);
        if (this.pausedDay(item)) continue;
        const mark: WeekMark = status === 'COMPLETED' ? 'done' : status === 'OFF_PLAN' ? 'off' : item.date.getTime() < today ? 'late' : 'planned';
        if (!marks[key] || rank.indexOf(mark) < rank.indexOf(marks[key])) marks[key] = mark;
      }
    }
    return marks;
  }

  isToday(item: DayItem): boolean { return item.date.getTime() === this.today.getTime(); }
  highlighted(item: DayItem): boolean {
    const status = this.dayStatus(item);
    return this.isToday(item) && status !== 'COMPLETED' && status !== 'OFF_PLAN';
  }

  listTitle(item: DayItem): string {
    const name = String(item.day?.name || '').trim() || item.plan?.name;
    return `${capitalizeFirst(name)} · ${this.t('Week', 'Semaine')} ${programWeek(item.plan?.startDate, item.date)}`;
  }

  planLine(item: DayItem): string {
    const tag = capitalizeFirst(item.plan?.description);
    return tag ? `${capitalizeFirst(item.plan?.name)} · ${tag}` : capitalizeFirst(item.plan?.name);
  }

  meals(item: DayItem): any[] { return clientVisibleMeals(item.day); }
  previewMeals(item: DayItem): any[] { return this.meals(item).slice(0, 4); }
  target(item: DayItem): NutritionTotals { return targetTotals(item.day); }
  mealsCount(n: number): string { return this.fr ? `${n} repas` : (n === 1 ? '1 meal' : `${n} meals`); }
  formatNumber(value: number): string { return new Intl.NumberFormat(this.locale).format(Math.round(value)); }

  listStatus(item: DayItem): { label: string; color: string; icon?: string } {
    const status = this.dayStatus(item);
    const today = this.isToday(item);
    if (this.pausedDay(item)) return { label: this.t('Paused', 'En pause'), color: 'var(--yc-text-secondary)', icon: 'pause' };
    // A past day is never « planned » nor « in progress »: never logged, or partly logged.
    if (item.date.getTime() < this.today.getTime() && !['COMPLETED', 'OFF_PLAN'].includes(status)) {
      return this.dayLogged(item.day)
        ? { label: this.t('Partial', 'Partielle'), color: '#D97706' }
        : { label: this.t('Not logged', 'Non renseignée'), color: '#C2410C' };
    }
    switch (status) {
      case 'COMPLETED': return { label: this.t('Completed', 'Terminé'), color: '#1E8E4E' };
      case 'OFF_PLAN': return { label: this.t('Off-plan', 'Hors plan'), color: '#7455D9' };
      case 'IN_PROGRESS': return { label: this.t('In progress', 'En cours'), color: 'var(--yc-primary)' };
      default: return today ? { label: this.t('Today', 'Aujourd’hui'), color: 'var(--yc-primary)' }
        : { label: this.t('Planned', 'Prévu'), color: 'var(--yc-text-secondary)', icon: 'calendar' };
    }
  }

  /** At least one meal of the day was reported by the client. */
  private dayLogged(day: any): boolean {
    return clientVisibleMeals(day).some((meal: any) => !!mealReportStatus(day, meal));
  }

  /** Lead badge of a meal row: [icon, color, filled] or null for the plain number. */
  mealLead(day: any, meal: any): { icon: string; color: string; filled: boolean } | null {
    switch (mealReportStatus(day, meal)) {
      case 'AS_PLANNED': return { icon: 'check', color: '#1E8E4E', filled: true };
      case 'MODIFIED': return { icon: 'edit-2', color: '#D97706', filled: true };
      case 'SKIPPED': return { icon: 'minus', color: 'var(--yc-text-hint)', filled: false };
      default: return null;
    }
  }

  mealCalories(meal: any): number { return mealMacros(meal).calories; }

  /** Optional time set by the coach ("HH:mm"), in the client's language (08:00 / 8:00 AM); '' when none. */
  mealTimeLabel(meal: any): string {
    const match = /^(\d{1,2}):(\d{2})/.exec(String(meal?.mealTime || '').trim());
    if (!match) return '';
    const time = new Date(2000, 0, 1, Number(match[1]), Number(match[2]));
    return new Intl.DateTimeFormat(this.locale, { hour: this.fr ? '2-digit' : 'numeric', minute: '2-digit' }).format(time);
  }
  capitalize(value: string): string { return capitalizeFirst(value); }
  weekdayShort(date: Date): string { return new Intl.DateTimeFormat(this.locale, { weekday: 'short' }).format(date).toUpperCase().replace('.', ''); }
  dayNumber(date: Date): string { return String(date.getDate()).padStart(2, '0'); }
  monthShort(date: Date): string { return new Intl.DateTimeFormat(this.locale, { month: 'short' }).format(date).toUpperCase().replace('.', ''); }

  // -------------------------------------------------------------------------
  // Files (mobile _filesEntry / _openFilesPage)
  // -------------------------------------------------------------------------
  isFileProgram(plan: any): boolean {
    return isFilePlan(plan);
  }

  private fileType(plan: any): 'PDF' | 'EXCEL' {
    const type = String(plan?.resourceType || '').toUpperCase();
    if (['XLS', 'XLSX', 'EXCEL'].includes(type)) return 'EXCEL';
    if (type === 'PDF') return 'PDF';
    const name = String(plan?.originalFileName || plan?.fileName || '').toLowerCase().trim();
    if (/\.xlsx?$/.test(name)) return 'EXCEL';
    if (name.endsWith('.pdf')) return 'PDF';
    return /spreadsheet|excel/.test(String(plan?.fileContentType || '').toLowerCase()) ? 'EXCEL' : 'PDF';
  }

  /** Started and not ended (its real end when another program took its place). A future file is « À venir ». */
  private isCurrentFile(plan: any): boolean {
    const start = planDate(plan?.startDate);
    const end = planDate(plan?.stoppedAt) || planDate(plan?.endDate);
    const today = this.today.getTime();
    return (!start || start.getTime() <= today) && (!end || end.getTime() >= today);
  }

  private isUpcomingFile(plan: any): boolean {
    const start = planDate(plan?.startDate);
    return !!start && start.getTime() > this.today.getTime();
  }

  get filePrograms(): FileProgram[] {
    if (!this.filesEnabled) return [];
    return this.plans.filter(plan => this.isFileProgram(plan))
      .map(plan => ({ plan, type: this.fileType(plan), isCurrent: this.isCurrentFile(plan), upcoming: this.isUpcomingFile(plan) }) as FileProgram)
      .sort((a, b) => {
        if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
        const ad = (planDate(a.plan.startDate) || planDate(a.plan.createdAt) || new Date(0)).getTime();
        const bd = (planDate(b.plan.startDate) || planDate(b.plan.createdAt) || new Date(0)).getTime();
        return bd - ad;
      });
  }
  get currentFiles(): FileProgram[] { return this.filePrograms.filter(file => file.isCurrent); }
  get upcomingFiles(): FileProgram[] { return this.filePrograms.filter(file => file.upcoming); }
  get historyFiles(): FileProgram[] { return this.filePrograms.filter(file => !file.isCurrent && !file.upcoming); }
  get filesSummary(): string {
    const n = this.filePrograms.length; const active = this.currentFiles.length; const s = n > 1 ? 's' : '';
    return this.fr ? `${n} document${s} de votre coach${active > 0 ? ` · ${active} actif${active > 1 ? 's' : ''}` : ''}`
      : `${n} document${s} from your coach${active > 0 ? ` · ${active} active` : ''}`;
  }

  fileDateRange(file: FileProgram): string {
    const start = planDate(file.plan.startDate); const end = planDate(file.plan.endDate);
    const format = (date: Date) => new Intl.DateTimeFormat(this.locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
    if (!start && !end) return this.t('No dates', 'Aucune date');
    if (start && !end) return this.t(`From ${format(start)}`, `À partir du ${format(start)}`);
    if (!start && end) return this.t(`Until ${format(end)}`, `Jusqu’au ${format(end)}`);
    return `${format(start!)} - ${format(end!)}`;
  }

  fileSize(file: FileProgram): string {
    const bytes = Number(file.plan.fileSizeBytes || 0);
    if (bytes <= 0) return 'File';
    return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  /** The file opens in the shared viewer (audit PDF/Excel 2026-11-23, lot 2): sharp PDF, Excel read here. */
  /** A client with only PDF / Excel programs lands on « Fichiers ». */
  private pickStartTab(): void {
    if (this.startTabPicked || this.view !== 'list') return;
    this.startTabPicked = true;
    if (!this.filePrograms.length) return;
    // No program built in the app running or to come, but a file is: the files open first (2026-11-24).
    const builderLive = this.builderPlans.some(plan => this.isCurrentFile(plan) || this.isUpcomingFile(plan));
    const fileLive = this.currentFiles.length > 0 || this.upcomingFiles.length > 0;
    if (this.startTab === 'files' || !this.builderPlans.length || (!builderLive && fileLive)) this.view = 'files';
  }

  /** The programs built in the app (not a PDF / Excel). */
  get builderPlans(): any[] { return this.plans.filter(plan => !this.isFileProgram(plan)); }

  /** « Programme » | « Fichiers » only when the client has both; one kind alone is shown without tabs (2026-11-24). */
  get showPlanTabs(): boolean { return this.filePrograms.length > 0 && this.builderPlans.length > 0; }

  /** « Votre coach vous a envoyé 2 fichiers. » under an empty week. */
  get filesSentLine(): string {
    const n = this.filePrograms.length;
    return n > 1 ? this.t(`Your coach sent you ${n} files.`, `Votre coach vous a envoyé ${n} fichiers.`)
      : this.t('Your coach sent you a file.', 'Votre coach vous a envoyé un fichier.');
  }

  openFiles(): void { this.view = 'files'; }

  /** Opened from the files list or from a day card: « Retour » goes back there. */
  openFile(file: FileProgram): void {
    this.fileReturnView = this.view === 'list' ? 'list' : 'files';
    this.openedFile = file;
    this.view = 'file';
    this.markFileOpened(file);
  }

  /** The coach sees « Ouvert par le client le 12 déc. » (2026-12-23). Never for the coach's « Voir comme mon client ». */
  private markFileOpened(file: FileProgram): void {
    if (!this.previewMode && file?.plan?.id) this.nutritionService.markFileOpened(file.plan.id);
  }
  closeFile(): void { this.openedFile = null; this.view = this.fileReturnView; }

  /** Week N of M of a file program today. */
  fileWeek(file: FileProgram): { week: number; weeks: number } | null {
    return fileProgramWeek(file.plan, isoDate(new Date()));
  }

  fileDoneCount(file: FileProgram): number {
    return new Set<string>((file.plan.fileDoneDates || []).map((d: string) => String(d).slice(0, 10))).size;
  }

  isFileDoneToday(file: FileProgram): boolean {
    const today = isoDate(new Date());
    return (file.plan.fileDoneDates || []).some((d: string) => String(d).slice(0, 10) === today);
  }

  /** « J'ai fait » on a file program (audit PDF/Excel 2026-11-23, lot 3): shown at once, undone if the server refuses. */
  toggleFileDone(file: FileProgram): void {
    if (this.fileDoneBusy || !file.plan?.id) return;
    const today = isoDate(new Date());
    const before: string[] = [...(file.plan.fileDoneDates || [])];
    const done = !this.isFileDoneToday(file);
    file.plan.fileDoneDates = done ? [...before, today] : before.filter(d => String(d).slice(0, 10) !== today);
    this.fileDoneBusy = file.plan.id;
    this.subscriptions.add(this.nutritionService.markNutritionFileDay(file.plan.id, today, done).subscribe({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      next: (plan: any) => {
        this.fileDoneBusy = null;
        if (plan?.fileDoneDates) file.plan.fileDoneDates = plan.fileDoneDates;
      },
      error: () => {
        this.fileDoneBusy = null;
        file.plan.fileDoneDates = before;
        this.showToast(this.t('Could not save. Please try again.', 'Enregistrement impossible. Réessayez.'), 'error');
      },
    }));
  }

  downloadFile(file: FileProgram): void {
    this.subscriptions.add(this.nutritionService.downloadNutritionFile(file.plan).subscribe({
      next: (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        // The program's name, never the coach's own file name (« prog_Karim_v3_final.pdf »).
        link.download = programFileClientSaveName(file.plan, file.type);
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        this.markFileOpened(file);
        this.showToast(this.t(`File downloaded: ${link.download}`, `Fichier téléchargé : ${link.download}`), 'success');
      },
      error: (error: any) => this.showToast(this.translate.instant(programFileOpenErrorKey(error, true)), 'error'),
    }));
  }

  // -------------------------------------------------------------------------
  // Day page (mobile NutritionDetailScreen)
  // -------------------------------------------------------------------------
  openDay(item: DayItem): void {
    this.item = item;
    const day = item.day;
    this.hunger = day.hunger || '';
    this.energy = day.energy || '';
    this.digestion = day.digestion || '';
    this.overallNote = day.overallNote || '';
    this.expandedMeal = clientVisibleMeals(day).length ? 0 : null;
    this.editing = false;
    this.view = 'day';
    // The free photo of a day with only macros has the same id on every day.
    this.mealPhotoUrls.delete(DAY_PHOTO.id);
    if (!this.previewMode) document.body.classList.add('client-workout-detail-open');
    window.scrollTo({ top: 0 });
    this.loadFoodImages();
    this.loadMealPhotos();
    this.loadCovers();
    this.loadSwappableFoods();
  }

  backToList(): void {
    if (this.feedbackTimer) { clearTimeout(this.feedbackTimer); this.feedbackTimer = null; this.sendFeedback(); }
    this.item = null;
    this.editing = false;
    this.view = this.dayOpenedFrom;
    this.dayOpenedFrom = 'list';
    document.body.classList.remove('client-workout-detail-open');
    this.load();
  }

  get day(): any { return this.item?.day; }
  get status(): string { return this.item ? this.dayStatus(this.item) : 'PENDING'; }
  get finished(): boolean { return this.status === 'COMPLETED' || this.status === 'OFF_PLAN'; }
  get visibleMeals(): any[] { return clientVisibleMeals(this.day); }
  get isFullMealPlan(): boolean { return this.visibleMeals.some(meal => (meal.foods || []).length > 0); }
  get isMacroEachMeal(): boolean { return this.visibleMeals.length > 0 && this.visibleMeals.every(meal => !(meal.foods || []).length); }
  get isMacroTotalDay(): boolean { return this.visibleMeals.length === 0; }
  get reported(): number { return this.visibleMeals.filter(meal => isMealReported(this.day, meal)).length; }
  get dayTarget(): NutritionTotals { return targetTotals(this.day); }
  /** A day with only macros (no meal) has nothing to count: only its target is shown, never a « consumed ». */
  get consumed(): NutritionTotals { return consumedTotals(this.day); }

  get headerTitle(): string {
    if (!this.item) return '';
    const text = new Intl.DateTimeFormat(this.locale, { weekday: 'long', month: 'long', day: 'numeric' }).format(this.item.date);
    return text[0].toUpperCase() + text.slice(1);
  }

  get headerSubtitle(): string {
    if (!this.item) return '';
    const name = capitalizeFirst(String(this.day?.name || '').trim() || this.item.plan?.name);
    return `${name} · ${this.t('Week', 'Semaine')} ${programWeek(this.item.plan?.startDate, this.item.date)} · ${this.dayKind}`;
  }

  /** Mobile _subtitleFor: the day description, else its dominant macro. */
  private get dayKind(): string {
    const description = String(this.day?.description || '').trim();
    if (description) return description;
    const t = this.day?.dayTargets || {};
    // Compared in kcal (P×4, G×4, L×9), not in grams: 90 g of fat weigh more than 160 g of protein.
    const p = Number(t.proteinG || 0) * 4; const c = Number(t.carbsG || 0) * 4; const f = Number(t.fatG || 0) * 9;
    if (p >= c && p >= f) return this.t('High Protein', 'Riche en protéines');
    if (c <= p && c <= f) return this.t('Low Carb', 'Faible en glucides');
    if (f >= p && f >= c) return this.t('Higher Fat', 'Plus riche en lipides');
    return this.t('Meal Plan', 'Plan de repas');
  }

  get statusBadge(): { label: string; color: string } {
    switch (this.status) {
      case 'IN_PROGRESS': return { label: this.t('In progress', 'En cours'), color: 'var(--yc-primary)' };
      case 'COMPLETED': return { label: this.t('Completed', 'Terminé'), color: '#1E8E4E' };
      case 'OFF_PLAN': return { label: this.t('Off-plan', 'Hors plan'), color: '#7455D9' };
      default: return { label: this.t('Pending', 'En attente'), color: 'var(--yc-text-secondary)' };
    }
  }

  toggleMeal(index: number): void { this.expandedMeal = this.expandedMeal === index ? null : index; }

  macros(meal: any): NutritionTotals { return mealMacros(meal); }
  mealStatus(meal: any): string { return mealReportStatus(this.day, meal); }
  mealChip(meal: any): { label: string; color: string } {
    const status = this.mealStatus(meal);
    switch (status) {
      case 'AS_PLANNED': return { label: this.t('As planned', 'Comme prévu'), color: '#1E8E4E' };
      case 'MODIFIED': {
        // Foods ticked off: « Modifié » alone, each food not eaten says it.
        const part = notEatenFoodIds(this.day, meal).length ? '' : portionLabel(mealPortion(this.day, meal));
        return { label: this.t('Modified', 'Modifié') + (part ? ` · ${part}` : ''), color: '#D97706' };
      }
      case 'SKIPPED': return { label: this.t('Skipped', 'Sauté'), color: 'var(--yc-text-secondary)' };
      default: return { label: status, color: 'var(--yc-text-secondary)' };
    }
  }

  mealLog(meal: any): any {
    return (this.day?.clientMealLogs || []).find((log: any) => String(log?.mealId) === String(meal?.id));
  }
  mealNote(meal: any): string { return String(this.mealLog(meal)?.note ?? meal?.note ?? '').trim(); }
  hasPhoto(meal: any): boolean { return !!String(this.mealLog(meal)?.photoPath ?? meal?.photoPath ?? '').trim() || this.mealPhotoUrls.has(meal.id); }

  /** A photo alone no longer makes a recipe: any meal can have one. */
  isRecipe(meal: any): boolean {
    return meal?.template === true || Number(meal?.totalTimeMinutes || 0) > 0
      || this.directions(meal).length > 0 || (meal?.tags || []).length > 0;
  }
  directions(meal: any): string[] { return (meal?.directions || []).map((step: any) => String(step ?? '').trim()).filter(Boolean); }
  recipeChips(meal: any): { icon: string; text: string }[] {
    const chips: { icon: string; text: string }[] = [];
    const time = Number(meal?.totalTimeMinutes || 0);
    const servings = Number(meal?.servings || 0);
    if (time > 0) chips.push({ icon: 'clock', text: `${this.number(time)} min` });
    if (servings > 0) chips.push({ icon: 'users', text: this.fr ? `${this.number(servings)} portion${servings > 1 ? 's' : ''}` : enOrAr(`${this.number(servings)} serving${servings > 1 ? 's' : ''}`) });
    for (const tag of meal?.tags || []) chips.push({ icon: 'tag', text: String(tag) });
    return chips;
  }

  /** Meal described by its macros only: its single line is the macros typed by the coach, not a food. */
  macrosOnly(meal: any): boolean { return meal?.macrosOnly === true; }

  foodsLabel(meal: any): string {
    const n = (meal?.foods || []).length;
    if (!n || this.macrosOnly(meal)) return '';
    return ` · ${this.fr ? `${n} aliment${n > 1 ? 's' : ''}` : enOrAr(`${n} food${n > 1 ? 's' : ''}`)}`;
  }

  foodMacros(food: any): NutritionTotals { return foodMacros(food); }
  foodUnit(food: any): string { return String(food?.unit || food?.foodRef?.servingDescription || food?.foodRef?.unit || 'g'); }
  foodImage(food: any): string | null {
    const own = String(food?.imageUrl || food?.foodRef?.imageUrl || '').trim();
    if (own) return own;
    const refId = this.foodRefId(food);
    return refId ? this.foodImages.get(refId) || null : null;
  }
  private foodRefId(food: any): string {
    const ref = food?.foodRef;
    return String(ref?.id || ref?._id || food?.foodRefId || (typeof ref === 'string' ? ref : '') || '').trim();
  }
  foodTint(index: number): string { return ['#E5484D', '#D97706', '#1E9E63', '#0C86C8', '#7455D9'][index % 5]; }
  number(value: number): string { return Number.isInteger(value) ? String(value) : value.toFixed(1); }
  quantity(value: any): string { const n = Number(value); return Number.isFinite(n) ? String(n) : String(value ?? ''); }

  private loadFoodImages(): void {
    const ids = new Set<string>();
    for (const meal of this.day?.meals || []) {
      for (const food of meal.foods || []) {
        if (!String(food?.imageUrl || food?.foodRef?.imageUrl || '').trim() && this.foodRefId(food)) ids.add(this.foodRefId(food));
      }
    }
    ids.forEach(id => this.subscriptions.add(this.nutritionService.getFoodForClient(id, true).pipe(catchError(() => of(null))).subscribe((food: any) => {
      const url = String(food?.imageUrl || '').trim();
      if (url) this.foodImages.set(id, url);
    })));
  }

  private loadMealPhotos(): void {
    const item = this.item;
    if (!item) return;
    const meals = [...(item.day.meals || []), ...(clientVisibleMeals(item.day).length ? [] : [DAY_PHOTO])];
    for (const meal of meals) {
      if (!String(this.mealLog(meal)?.photoPath ?? meal?.photoPath ?? '').trim()) continue;
      this.subscriptions.add(this.mealplanDayService.getMealPhotoUrl(item.plan.id, item.day.id, meal.id).pipe(catchError(() => of(null))).subscribe(result => {
        if (result?.photoUrl) this.mealPhotoUrls.set(meal.id, this.absolute(result.photoUrl));
      }));
    }
  }

  /** Cover images may be stored as a document path: resolved once. */
  private loadCovers(): void {
    for (const meal of this.day?.meals || []) {
      const cover = String(meal?.coverImage || '').trim();
      if (!cover || this.coverUrls.has(cover)) continue;
      // Photo saved by the meal editor as an image data URL: shown as it is.
      if (cover.startsWith('data:image/') || (cover.startsWith('http') && !cover.includes('X-Amz'))) { this.coverUrls.set(cover, cover); continue; }
      this.subscriptions.add(this.documents.refreshStoredFileUrl(cover).pipe(catchError(() => of(cover.startsWith('http') ? cover : ''))).subscribe(url => {
        if (url) this.coverUrls.set(cover, String(url).trim());
      }));
    }
  }
  coverUrl(meal: any): string { return this.coverUrls.get(String(meal?.coverImage || '').trim()) || ''; }

  private absolute(url: string): string { return url.startsWith('http') ? url : `${environment.baseApiUrl}${url}`; }

  uploadMealPhoto(event: Event, meal: any): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.item) return;
    if (file.size > 8 * 1024 * 1024) { this.showToast(this.t('The photo must not exceed 8 MB.', 'La photo ne doit pas dépasser 8 MB.'), 'error'); return; }
    const item = this.item;
    this.uploadingMealId = meal.id;
    this.subscriptions.add(this.mealplanDayService.uploadMealPhoto(item.plan.id, item.day.id, meal.id, file).subscribe({
      next: result => {
        this.uploadingMealId = null;
        this.mealPhotoUrls.set(meal.id, result?.photoUrl ? this.absolute(result.photoUrl) : URL.createObjectURL(file));
        this.showToast(this.t('Meal photo uploaded.', 'Photo du repas importée.'), 'success');
      },
      error: () => { this.uploadingMealId = null; this.showToast(this.t('Photo upload failed', 'Échec de l’envoi de la photo'), 'error'); },
    }));
  }

  // Meal report (mobile _openMealReportSheet)
  openReport(meal: any): void {
    if (this.previewMode) return;
    this.reportMeal = meal;
    this.reportStatus = (this.mealStatus(meal) as MealStatus) || 'AS_PLANNED';
    if (!['AS_PLANNED', 'MODIFIED', 'SKIPPED'].includes(this.reportStatus)) this.reportStatus = 'AS_PLANNED';
    this.reportNote = this.mealNote(meal);
    this.reportPortion = mealPortion(this.day, meal);
    this.reportNotEaten = new Set(notEatenFoodIds(this.day, meal));
  }

  /** The meal in the sheet is ticked off food by food under « Modifié » (it has foods, not only macros). */
  get reportTicksFoods(): boolean { return canTickFoods(this.reportMeal); }
  get reportFoods(): any[] { return (this.reportMeal?.foods || []).filter((food: any) => !!String(food?.id ?? '').trim()); }
  /** Every food unticked: nothing eaten, « Sauté » is the answer. */
  get reportAllLeftOut(): boolean {
    const foods = this.reportFoods;
    return foods.length > 0 && foods.every((food: any) => this.reportNotEaten.has(String(food.id)));
  }
  get reportCanSave(): boolean { return !(this.reportStatus === 'MODIFIED' && this.reportTicksFoods && this.reportAllLeftOut); }
  toggleReportFood(food: any): void {
    const id = String(food?.id ?? '');
    if (!id) return;
    if (this.reportNotEaten.has(id)) this.reportNotEaten.delete(id); else this.reportNotEaten.add(id);
  }
  /** On the meal card: a food the client said he did not eat. */
  foodNotEaten(meal: any, food: any): boolean { return notEatenFoodIds(this.day, meal).includes(String(food?.id)); }

  get reportTitle(): string {
    const name = String(this.reportMeal?.name || '');
    return this.fr ? `Rapport · ${capitalizeFirst(name)}` : enOrAr(`Report ${name.toLowerCase()}`);
  }

  /** Optimistic: the report shows at once and comes back if the request fails. */
  saveReport(): void {
    const meal = this.reportMeal;
    const item = this.item;
    if (meal && !this.reportCanSave) return;
    this.reportMeal = null;
    if (!meal || !item) return;
    const day = item.day;
    const previous = { status: day.status, logs: (day.clientMealLogs || []).map((log: any) => ({ ...log })) };
    const note = this.reportNote.trim();
    const logs: any[] = [...(day.clientMealLogs || [])];
    const index = logs.findIndex(log => String(log?.mealId) === String(meal.id));
    const next: any = { ...(index >= 0 ? logs[index] : {}), mealId: meal.id, status: this.reportStatus, note };
    // The part eaten only goes with a « modified » meal (the server drops it otherwise).
    if (this.reportStatus === 'MODIFIED') next.portion = this.reportPortion; else delete next.portion;
    // Ticked off food by food: the foods not eaten, and the part they leave (the server works it out the same way).
    if (this.reportStatus === 'MODIFIED' && canTickFoods(meal)) {
      const notEaten = (meal.foods || []).map((food: any) => String(food?.id ?? '')).filter((id: string) => id && this.reportNotEaten.has(id));
      next.notEatenFoodIds = notEaten;
      next.portion = notEaten.length ? eatenPart(meal, notEaten) : 1;
    } else {
      delete next.notEatenFoodIds;
    }
    if (index >= 0) logs[index] = next; else logs.push(next);
    day.clientMealLogs = logs;
    // A correction of a finished day keeps its status (completed, off-plan): only an open day becomes in progress.
    const status = this.finished ? day.status : 'IN_PROGRESS';
    if (this.status === 'PENDING') day.status = 'IN_PROGRESS';
    this.subscriptions.add(this.mealplanDayService.updatePlanDay({
      id: day.id, status, clientMealLogs: logs, ...this.feedbackPayload(),
    }, item.plan.id).subscribe({
      next: () => { day.status = status; this.showToast(this.t('Meal report saved.', 'Rapport du repas enregistré.'), 'success'); },
      error: () => {
        day.status = previous.status; day.clientMealLogs = previous.logs;
        this.showToast(this.t('The report could not be saved. Please try again.', 'Le rapport n\'a pas pu être enregistré. Réessayez.'), 'error');
      },
    }));
  }

  // Food swap (mobile _canSwap / _loadSwappableFoods)
  canSwap(food: any): boolean { return !this.previewMode && clientCanSwapFromIds(food, this.swappableFoodRefIds); }

  private loadSwappableFoods(): void {
    const planId = String(this.item?.plan?.id || '').trim();
    this.swappableFoodRefIds = null;
    if (this.previewMode || !planId) return;
    const hasCatalogFood = (this.day?.meals || []).some((meal: any) => (meal?.foods || []).some((food: any) => !food?.manual && this.foodRefId(food)));
    if (!hasCatalogFood) return;
    const kept = ClientNutritionComponent.swappableCache.get(planId);
    if (kept && Date.now() - kept.at < 10 * 60 * 1000) { this.swappableFoodRefIds = kept.ids; return; }
    this.subscriptions.add(this.replacementGroups.getFoodRefIdsWithReplacementGroups(planId, true).subscribe({
      next: ids => {
        const found = swappableIdsFromServer(ids);
        ClientNutritionComponent.swappableCache.set(planId, { ids: found, at: Date.now() });
        if (String(this.item?.plan?.id || '').trim() === planId) this.swappableFoodRefIds = found;
      },
      // No « Changer » (the swap needs the network anyway); asked again at the next opening.
      error: () => {},
    }));
  }

  // Food swap (mobile _openReplaceFoodSheet)
  openSwap(meal: any, food: any): void {
    if (this.previewMode || !this.item || this.loadingSwapFoodId || this.replacingFoodId) return;
    const item = this.item;
    this.loadingSwapFoodId = food.id;
    this.subscriptions.add(this.replacementGroups.getReplacementGroupsForAssignedFood(item.plan.id, item.day.id, meal.id, food.id).subscribe({
      next: groups => {
        this.loadingSwapFoodId = null;
        const originalName = String(food?.name || food?.foodRef?.name || '').trim().toLowerCase();
        const originalRef = this.foodRefId(food);
        const options = (groups || []).flatMap(group => (group.foods || []).map(option => ({ option, groupId: group.id }))).filter(({ option }) =>
          !(originalRef && option.foodRefId === originalRef) && String(option.name || '').trim().toLowerCase() !== originalName);
        if (!options.length) { this.showToast(this.t('No replacement foods found', 'Aucun aliment de remplacement trouvé')); return; }
        this.swapMeal = meal;
        this.swapFood = food;
        this.swapSelected = null;
        this.swapOptions = options.map(({ option, groupId }) => {
          const serving = Number(option.servingSize) > 0 ? Number(option.servingSize) : 100;
          // 2026-11-23: the quantity CE will give (scaled on the planned one: rice 250 g → pasta 250 g, not the 100 g of the group).
          const quantity = Number(option.adjustedQuantity ?? option.quantity ?? 100);
          const factor = quantity / serving;
          return {
            item: option, groupId, quantity, name: option.name ? capitalizeFirst(option.name) : 'Food',
            calories: Math.round(Number(option.energy || 0) * factor), protein: Math.round(Number(option.protein || 0) * factor),
            carbs: Math.round(Number(option.carbohydrates || 0) * factor), fat: Math.round(Number(option.fat || 0) * factor),
          };
        });
      },
      error: () => { this.loadingSwapFoodId = null; this.showToast(this.t('Failed to load replacement foods', 'Impossible de charger les aliments de remplacement'), 'error'); },
    }));
  }

  closeSwap(): void { this.swapMeal = null; this.swapFood = null; this.swapOptions = []; this.swapSelected = null; }

  swapDelta(option: ReplacementOption): number { return option.calories - Math.round(foodMacros(this.swapFood).calories); }

  confirmSwap(): void {
    const option = this.swapSelected; const meal = this.swapMeal; const food = this.swapFood; const item = this.item;
    this.closeSwap();
    if (!option || !meal || !food || !item) return;
    this.replacingFoodId = food.id;
    this.subscriptions.add(this.nutritionService.replaceAssignedMealFood(item.plan.id, item.day.id, meal.id, food.id, {
      replacementFoodRefId: option.item.foodRefId, servingId: option.item.servingId ?? null,
      quantity: option.quantity, unit: option.item.unit, groupId: option.groupId ?? null,
    }).subscribe({
      next: (updatedPlan: any) => {
        this.replacingFoodId = null;
        const updatedDay = (updatedPlan?.mealDays || []).find((d: any) => d.id === item.day.id);
        if (updatedPlan) {
          const index = this.plans.findIndex(plan => plan.id === updatedPlan.id);
          const merged = { ...item.plan, ...updatedPlan };
          if (index >= 0) this.plans[index] = merged;
          this.item = { plan: merged, day: updatedDay || item.day, date: item.date };
        }
        this.loadFoodImages();
        this.showToast(this.t('Food replaced successfully', 'Aliment remplacé avec succès'), 'success');
      },
      error: () => { this.replacingFoodId = null; this.showToast(this.t('Failed to replace food', 'Échec du remplacement de l\'aliment'), 'error'); },
    }));
  }

  // « Options de repas » (2026-12-13): the coach gave the meal several versions; the client picks one for this day.
  optionsMeal: any | null = null;
  choosingOptionMealId: string | null = null;

  hasMealOptions(meal: any): boolean { return (meal?.options || []).some((option: any) => (option?.foods || []).length); }

  /** How many versions the meal has: the one in it and its other options. */
  mealOptionTotal(meal: any): number { return 1 + (meal?.options || []).filter((option: any) => (option?.foods || []).length).length; }

  /** « Changer de repas »: like the food swap, never on the coach's preview nor on a finished day not being edited. */
  get canChangeMealOption(): boolean { return !this.previewMode && (!this.finished || this.editing); }

  /** Every version of the meal: the one eaten (its foods) first, then the others, in the coach's order. */
  mealVersions(meal: any): { id: string; name: string; foods: any[]; macros: NutritionTotals; current: boolean; planned: boolean }[] {
    const plannedId = String(meal?.plannedOptionId || meal?.optionId || '');
    const current = {
      id: String(meal?.optionId || ''), name: this.currentOptionLabel(meal), foods: meal?.foods || [],
      macros: mealMacros(meal), current: true, planned: !!plannedId && String(meal?.optionId || '') === plannedId,
    };
    const others = (meal?.options || []).filter((option: any) => (option?.foods || []).length).map((option: any, index: number) => ({
      id: String(option?.id || ''),
      name: String(option?.name || '').trim() || this.translate.instant('MEAL_OPTIONS.OPTION', { number: index + 2 }),
      foods: option.foods, macros: mealMacros(option), current: false, planned: !!plannedId && String(option?.id || '') === plannedId,
    }));
    return [current, ...others];
  }

  currentOptionLabel(meal: any): string {
    return String(meal?.optionName || '').trim() || this.translate.instant('MEAL_OPTIONS.OPTION', { number: 1 });
  }

  plannedOptionLabel(meal: any): string {
    return String(meal?.plannedOptionName || '').trim() || this.translate.instant('MEAL_OPTIONS.OPTION', { number: 1 });
  }

  versionFoods(foods: any[]): string {
    return (foods || []).map(food => capitalizeFirst(String(food?.name || food?.foodRef?.name || '').trim())).filter(Boolean).join(', ');
  }

  openMealOptions(meal: any): void {
    if (!this.canChangeMealOption || this.choosingOptionMealId) return;
    this.optionsMeal = meal;
  }

  closeMealOptions(): void { this.optionsMeal = null; }

  /** A version chosen (or « Revenir » to the coach's one): saved at once, the page shows the plan sent back. */
  chooseMealOption(meal: any, optionId: string, name: string): void {
    const item = this.item;
    this.optionsMeal = null;
    if (!item || !meal?.id || !optionId || this.choosingOptionMealId || String(meal.optionId || '') === optionId) return;
    this.choosingOptionMealId = meal.id;
    this.subscriptions.add(this.nutritionService.chooseAssignedMealOption(item.plan.id, item.day.id, meal.id, optionId).subscribe({
      next: (updatedPlan: any) => {
        this.choosingOptionMealId = null;
        const updatedDay = (updatedPlan?.mealDays || []).find((d: any) => d.id === item.day.id);
        if (updatedPlan) {
          const index = this.plans.findIndex(plan => plan.id === updatedPlan.id);
          const merged = { ...item.plan, ...updatedPlan };
          if (index >= 0) this.plans[index] = merged;
          this.item = { plan: merged, day: updatedDay || item.day, date: item.date };
        }
        this.loadFoodImages();
        this.loadSwappableFoods();
        this.showToast(this.translate.instant('MEAL_OPTIONS.CHANGED', { name }), 'success');
      },
      error: (err: any) => {
        this.choosingOptionMealId = null;
        this.showToast(this.translate.instant(err?.status === 403 ? 'MEAL_OPTIONS.DAY_LOCKED' : 'MEAL_OPTIONS.CHANGE_FAILED'), 'error');
      },
    }));
  }

  // Daily feedback (mobile _buildDailyFeedback)
  get feedbackRows(): { key: 'hunger' | 'energy' | 'digestion'; title: string; options: [string, string][] }[] {
    return [
      { key: 'hunger', title: this.t('Hunger', 'Faim'), options: [['LOW', this.t('Low', 'Faible')], ['GOOD', this.t('Balanced', 'Équilibrée')], ['HIGH', this.t('High', 'Élevée')]] },
      { key: 'energy', title: this.t('Energy', 'Énergie'), options: [['LOW', this.t('Low', 'Basse')], ['GOOD', this.t('Steady', 'Stable')], ['HIGH', this.t('High', 'Haute')]] },
      { key: 'digestion', title: 'Digestion', options: [['POOR', this.t('Poor', 'Mauvaise')], ['GOOD', this.t('Good', 'Bonne')], ['GREAT', this.t('Great', 'Super')]] },
    ];
  }

  feedbackValue(key: 'hunger' | 'energy' | 'digestion'): string { return this[key]; }
  /** The mobile app may have stored the French words: both are read. */
  isFeedback(key: 'hunger' | 'energy' | 'digestion', value: string): boolean {
    return this.normalizeFeedback(this[key]) === value;
  }
  private normalizeFeedback(value: string): string {
    const v = String(value || '').trim().toLowerCase();
    if (['low', 'faible'].includes(v)) return 'LOW';
    if (['good', 'bien', 'balanced', 'steady', 'well_balanced', 'fine'].includes(v)) return 'GOOD';
    if (['high', 'élevé', 'eleve'].includes(v)) return 'HIGH';
    if (['poor', 'mauvaise'].includes(v)) return 'POOR';
    if (['great', 'excellente'].includes(v)) return 'GREAT';
    return v.toUpperCase();
  }
  /** Stored value of an option: the English word the coach pages read ('Low', 'Good', 'High', 'Poor', 'Great'). */
  private storedFeedback(value: string): string {
    const words: Record<string, string> = { LOW: 'Low', GOOD: 'Good', HIGH: 'High', POOR: 'Poor', GREAT: 'Great' };
    return words[value] || value;
  }

  setFeedback(key: 'hunger' | 'energy' | 'digestion', value: string): void {
    const stored = this.storedFeedback(value);
    if (this[key] === stored) return;
    this[key] = stored;
    this.scheduleFeedbackSave();
  }

  scheduleFeedbackSave(): void {
    if (this.previewMode) return;
    if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => { this.feedbackTimer = null; this.sendFeedback(); }, 400);
  }

  private feedbackPayload(): { hunger: string; energy: string; digestion: string; overallNote: string } {
    return { hunger: this.hunger, energy: this.energy, digestion: this.digestion, overallNote: this.overallNote.trim() };
  }

  /** Only the feedback fields: the server keeps the day's status and meal reports as stored. */
  private sendFeedback(): void {
    const item = this.item;
    if (!item) return;
    const payload = this.feedbackPayload();
    const unchanged = (Object.keys(payload) as (keyof typeof payload)[])
      .every(key => (item.day[key] || '') === payload[key]);
    if (unchanged) return;
    Object.assign(item.day, payload);
    this.mealplanDayService.updatePlanDay({ id: item.day.id, ...payload }, item.plan.id).subscribe({ error: () => undefined });
  }

  // Edit a finished day (client corrections, CLIENT_EDIT_DAYS on the server): reports and feedback are saved
  // as they change, the day keeps its status.
  editing = false;

  get editDeadline(): Date | null {
    return this.item ? new Date(this.item.date.getFullYear(), this.item.date.getMonth(), this.item.date.getDate() + CLIENT_EDIT_DAYS) : null;
  }
  get canModify(): boolean {
    const deadline = this.editDeadline;
    return !this.previewMode && this.finished && !!deadline && this.today.getTime() <= deadline.getTime();
  }
  get editDeadlineLabel(): string {
    const deadline = this.editDeadline;
    return deadline ? new Intl.DateTimeFormat(this.locale, { day: 'numeric', month: 'long' }).format(deadline) : '';
  }
  /** Meal report and photo: an open day, or a finished day being edited. */
  get canReport(): boolean { return !this.previewMode && !this.isFutureDay && (!this.finished || (this.editing && this.canModify)); }

  finishEditing(): void {
    if (this.feedbackTimer) { clearTimeout(this.feedbackTimer); this.feedbackTimer = null; this.sendFeedback(); }
    this.editing = false;
  }

  /** Day not reached yet: no report, feedback or completion in advance (the server refuses them). */
  get isFutureDay(): boolean { return !!this.item && this.item.date.getTime() > this.today.getTime(); }

  get unreportedMeals(): any[] { return this.visibleMeals.filter(meal => !isMealReported(this.day, meal)); }
  get unreportedText(): string {
    const n = this.unreportedMeals.length;
    return this.fr
      ? `${n} repas non signalé${n > 1 ? 's seront enregistrés' : ' sera enregistré'} « comme prévu ».`
      : enOrAr(`${n} meal${n > 1 ? 's' : ''} not reported will be saved “as planned”.`);
  }

  /** Complete day = the plan was followed: unreported meals are confirmed first, then logged AS_PLANNED. */
  askCompleteDay(): void {
    if (this.unreportedMeals.length) { this.showCompleteSheet = true; return; }
    this.saveDayStatus('COMPLETED');
  }

  // Complete day / off-plan (mobile _saveDayStatus)
  saveDayStatus(status: 'COMPLETED' | 'OFF_PLAN'): void {
    const item = this.item;
    if (!item || this.savingDay) return;
    if (this.feedbackTimer) { clearTimeout(this.feedbackTimer); this.feedbackTimer = null; }
    this.savingDay = true;
    const day = item.day;
    const logs = status === 'OFF_PLAN'
      ? this.visibleMeals.map(meal => ({ ...(this.mealLog(meal) || {}), mealId: meal.id, status: 'SKIPPED', note: '' }))
      : [...(day.clientMealLogs || []).filter((log: any) => !this.unreportedMeals.some(meal => String(meal.id) === String(log?.mealId))),
        ...this.unreportedMeals.map(meal => ({ ...(this.mealLog(meal) || {}), mealId: meal.id, status: 'AS_PLANNED', note: this.mealLog(meal)?.note || '' }))];
    this.subscriptions.add(this.mealplanDayService.updatePlanDay({
      id: day.id, status, clientMealLogs: logs, ...this.feedbackPayload(),
    }, item.plan.id).subscribe({
      next: () => {
        this.savingDay = false;
        Object.assign(day, { status, clientMealLogs: logs, ...this.feedbackPayload() });
        // Celebrated once the server has the completed day; never an off-plan day nor a refused one.
        const celebration = status === 'COMPLETED' ? this.celebrationView(item) : null;
        if (!celebration) this.showToast(this.t('Nutrition day marked off-plan.', 'Journée nutrition marquée hors plan.'), 'success');
        this.backToList();
        this.celebration = celebration;
      },
      error: () => { this.savingDay = false; this.showToast(this.t('Failed to update nutrition day.', 'Échec de la mise à jour de la journée nutrition.'), 'error'); },
    }));
  }

  // « Day complete! » (mobile NutritionCelebrationScreen): the day as just saved, the meals not reported « as planned »
  celebration: CelebrationView | null = null;

  private celebrationView(item: DayItem): CelebrationView {
    const day = item.day;
    const meals = clientVisibleMeals(day);
    // A day with only a total (no meal): completed means the total was eaten, as its summary shows.
    const eaten = meals.length ? consumedTotals(day) : targetTotals(day);
    const target = targetTotals(day);
    return nutritionCelebration({
      title: capitalizeFirst(String(day?.name || '').trim() || item.plan?.name),
      date: item.date,
      meals: meals.map(meal => mealReportStatus(day, meal) || 'AS_PLANNED'),
      calories: eaten.calories,
      protein: eaten.protein,
      targetCalories: target.calories,
      targetProtein: target.protein,
      seed: String(day?.id || `${item.plan?.id}-${day?.dayNumber}`),
    }, this.fr);
  }

  closeCelebration(): void { this.celebration = null; }

  /**
   * The plan in PDF (audit 2026-12-23): the same page as the coach's export (client, coach, dates, P/G/L), in the
   * coach's colors, printed by the browser. A button of the plan, not of one day.
   */
  private readonly programPdf = inject(ProgramPdfService);
  private readonly pdfSanitizer = inject(DomSanitizer);
  pdfPlan: any = null;
  pdfHtml = '';
  pdfPreview: SafeHtml | null = null;

  /** The plan of the day picked (else the one running today, the next one, the last one). */
  get pdfProgram(): any {
    return programForDate(this.builderPlans, 'mealDays', this.selectedDate);
  }

  async openPdfPreview(plan: any = this.pdfProgram): Promise<void> {
    if (!plan) return;
    this.pdfPlan = plan;
    this.pdfHtml = '';
    this.pdfPreview = null;
    this.showPdfPreview = true;
    const html = await this.programPdf.nutritionHtml(plan, { clientName: this.programPdf.clientNameOf(plan) });
    if (this.pdfPlan !== plan) return;
    this.pdfHtml = html;
    this.pdfPreview = this.pdfSanitizer.bypassSecurityTrustHtml(html);
  }

  closePdfPreview(): void {
    this.showPdfPreview = false;
    this.pdfPlan = null;
    this.pdfPreview = null;
  }

  downloadPdf(): void {
    if (!this.pdfHtml) return;
    const win = openPdfWindow();
    if (!win) { this.showToast(this.translate.instant('PROGRAM_FILES.POPUP_BLOCKED'), 'error'); return; }
    printInWindow(win, this.pdfHtml);
  }

  // -------------------------------------------------------------------------
  private get somethingWentWrong(): string { return this.t('Something went wrong', 'Une erreur est survenue'); }

  showToast(message: string, tone: 'success' | 'error' | 'info' = 'info'): void {
    this.toast = { message, tone };
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = null), 3500);
  }

  trackByDay = (_: number, item: DayItem) => `${item.plan?.id}-${item.day?.id}-${dateKey(item.date)}`;
  trackByMeal = (index: number, meal: any) => meal?.id || index;
}
