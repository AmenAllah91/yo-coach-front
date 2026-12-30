import { programErrorKey } from '@shared/models/http-error-message';
import { DestroyRef, inject } from '@angular/core';
import { EMPTY, Observable, catchError, timeout } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { TeamLibraryService } from 'app/service/team-library.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { closeDayOutlet, inDayOutlet, openFullEditor, startingEditorView } from '@shared/program-calendar/day-outlet';
import { dayWindowPlan, forgetDayWindowPlan } from '@shared/program-calendar/day-window-prefetch';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { mealDayActive } from '@shared/models/client-day-activity';
import { mealLines, plannedMeals } from '@shared/models/calendar-day';
import { MealDay } from '@shared/models/MealPlan';
import { todayIso } from '@shared/models/program-schedule';
import { CalendarDayWindow } from '@shared/program-calendar/day-window';
import { CALENDAR_PREFS } from '@shared/program-calendar/day-window-bars.component';
import { CalendarDayAction, ProgramCalendarComponent } from '@shared/program-calendar/program-calendar.component';
import { CalendarLine, CalendarWeek, buildCalendarWeeks, calendarColumns, isoOf, todayColumn } from '@shared/program-calendar/program-calendar.model';
import { ToastService } from 'app/service/toast.service';
import { nutritionContent, NutritionDraftState } from './nutrition-draft-state';
import { NutritionClientMode } from './nutrition-client-mode';
import { mealDisplayName } from '@shared/models/meal-name';
import { intlLocale, pickText } from '@shared/i18n/app-lang';
import { NutritionService } from 'app/service/nutrition.service';
import { PlanDeleteRequest, PlanGone, clientPlanItem } from '@shared/components/plan-delete-dialogs/plan-delete-dialogs.component';
import { forgetCachedNutritionPlan } from './nutrition-plans/nutrition-plans-cache';

/** What the calendar needs from one of the three nutrition editors (full plan, macros per meal, macros per day). */
export interface NutritionCalendarEditor {
  days: MealDay[];
  selectedDay: MealDay | null;
  durationWeeks: number;
  planName: string;
  readonly draft: NutritionDraftState;
  readonly clientMode: NutritionClientMode;
  readonly copy: { readOnly: boolean; modal: unknown; openDay(): void; openWeek(repeat?: boolean): void };
  readonly savePlanFn: () => void;
  planEditOpen: boolean;
  pendingDurationWeeks: number | null;
  mobileStructureOpen: boolean;
  selectDay(day: MealDay): void;
  onDurationWeeksChange(weeks: number): void;
  toggleCheatMeal(): void | Promise<void>;
  /** « Vider le jour » : le jour reste à sa place (jamais retiré). */
  clearDay(): void | Promise<void>;
  goBack(): void;
  /** After the days were replaced or moved: totals, `mealPlan.mealDays`… (the dates are refreshed here). */
  afterDaysChanged?(): void;
  /** A small window of the editor is open over the day window (food picker, meal templates…). */
  editorWindowOpen?(): boolean;
}

/**
 * The « Calendrier » mode of a nutrition editor, the same as the workout editor's (shared/program-calendar): the
 * weeks and cards, the day window, whole weeks, the ⋮ / ⋯ actions. One per editor, built in its constructor.
 */
export class NutritionCalendar {
  private static readonly COMPACT_KEY = 'yc.nutritionEditor.calendarCompact';
  readonly maxWeeks = 12;

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly schedule = inject(ProgramScheduleService);
  private readonly nutrition = inject(NutritionService);
  private readonly library = inject(TeamLibraryService);
  /** Opened over the client's profile (outlet « day », day-outlet.ts): only the day window. */
  readonly embedded = inDayOutlet(this.route);
  /** On opening: the coach's choice in Settings › Preferences; the Liste | Calendrier switch is for this visit. */
  viewMode: 'list' | 'calendar' = startingEditorView(this.route, inject(CoachSettingsService));
  detailed = CALENDAR_PREFS.detailed(NutritionCalendar.COMPACT_KEY);
  calendar?: ProgramCalendarComponent<MealDay>;
  private weeksCache: CalendarWeek<MealDay>[] | null = null;
  private unsavedCache: boolean | null = null;

  readonly win: CalendarDayWindow<MealDay>;

  constructor(
    private readonly editor: NutritionCalendarEditor,
    private readonly host: { nativeElement: HTMLElement },
    private readonly translate: TranslateService,
    private readonly confirmDialog: ConfirmDialogService,
    private readonly toast: ToastService,
  ) {
    // Saved from the window over the profile: the next click reads the plan again (day-window-prefetch.ts).
    inject(DestroyRef).onDestroy(() => {
      if (this.embedded && this.editor.draft.savedAt) forgetDayWindowPlan(this.route.snapshot.paramMap.get('id'));
    });
    this.editor.draft.libraryLocked = (plan) => this.library.locked(plan);
    this.editor.draft.clientDaysKept = (saved) => this.takeClientDays(saved?.mealDays);
    this.editor.draft.serverTotals = (saved) => this.takeServerTotals(saved?.mealDays);
    // Saved meanwhile elsewhere: the same message as the workout editor, with « Recharger » (never overwritten).
    this.editor.draft.planChanged = () => this.toast.show({
      type: 'error',
      title: this.translate.instant('NUTRITION_SAVE_PLAN_CHANGED'),
      duration: 15000,
      actions: [{ label: this.translate.instant('RELOAD_PAGE'), run: () => window.location.reload(), icon: 'fa-redo' }],
    });
    // 2026-12-23: a named meal left empty is kept but never shown to the client: said after the save, not in silence.
    this.editor.draft.emptyMealsSaved = (meals) => {
      const first = meals[0];
      const label = this.translate.instant('DAY_NUMBER', { number: first.day });
      this.toast.show({
        type: 'warning',
        title: this.translate.instant(meals.length === 1 ? 'NUTRITION_EMPTY_MEAL_SAVED_ONE' : 'NUTRITION_EMPTY_MEAL_SAVED_MANY',
          { name: first.name, day: label, count: meals.length }),
        duration: 9000,
      });
    };
    this.win = new CalendarDayWindow<MealDay>({
      days: () => this.editor.days,
      selected: () => this.editor.selectedDay,
      select: (day) => this.select(day),
      content: () => this.content(),
      restore: (days) => this.restore(days),
      save: () => this.editor.draft.saveDraft(this.editor.days, this.editor.savePlanFn),
      saving: () => this.editor.draft.saving,
      unsaved: () => this.editor.draft.hasUnsavedChanges(),
      readOnly: () => this.editor.draft.readOnly,
      subWindowOpen: () => this.subWindowOpen(),
      closeSubPanels: () => undefined,
      goBack: () => (this.embedded ? this.closeEmbedded() : this.editor.goBack()),
      toList: () => this.showDayInList(),
      t: (key, params) => this.translate.instant(key, params),
      dateLabel: (day) => (this.editor.clientMode.active ? this.editor.draft.dayDate(day) : ''),
      scrollTop: () => setTimeout(() => this.host.nativeElement.querySelector('.np-card--day')?.scrollTo({ top: 0 })),
    });
  }

  ht(en: string, fr: string): string {
    return pickText(this.translate.currentLang, en, fr);
  }

  private locale(): string {
    return intlLocale(this.translate.currentLang, 'en-US');
  }

  /** Once per change detection (the editor's ngDoCheck). */
  check(): void {
    this.weeksCache = null;
    this.unsavedCache = null;
    this.win.check(this.editor.draft.error);
  }

  get unsaved(): boolean {
    return this.unsavedCache ??= this.editor.draft.hasUnsavedChanges();
  }

  get editing(): boolean {
    return this.viewMode === 'calendar' && this.win.open;
  }

  private content(): string {
    return nutritionContent(this.editor.draft.editedPlan ? this.editor.draft.editedPlan() : { mealDays: this.editor.days });
  }

  private select(day: MealDay): void {
    this.editor.selectDay(day);
    this.editor.draft.collapsedWeeks.delete(this.editor.draft.selectedWeek(this.editor.days, day));
  }

  setViewMode(mode: 'list' | 'calendar'): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.win.reset();
    this.editor.mobileStructureOpen = false;
  }

  setDetailed(on: boolean): void {
    this.detailed = on;
    CALENDAR_PREFS.setDetailed(NutritionCalendar.COMPACT_KEY, on);
  }

  /** The plan could not be read: a message and « Réessayer », never an endless « Ouverture du jour… ». */
  loadError = false;
  /** What the load error says (2026-12-23): « Ce programme n'existe plus » for a removed plan. */
  loadErrorKey = 'NUTRITION_LOAD_ERROR';

  /**
   * The plan to edit: over the client's profile, the one its week card already read (shown at once). A failure sets
   * `loadError` (and blocks the save: the empty editor would erase the plan); « Réessayer » calls it again.
   */
  readPlan<T>(id: string, read: () => Observable<T>): Observable<T> {
    this.loadError = false;
    this.editor.draft.loadFailed = false;
    return (this.embedded ? dayWindowPlan(id, read) : read()).pipe(
      // 2026-12-23: never an endless « Ouverture du jour… »: no answer after 30 s is an error with « Réessayer ».
      timeout(30_000),
      catchError((error) => {
        console.error('Nutrition plan not loaded:', error);
        this.loadError = true;
        this.loadErrorKey = programErrorKey(error) || 'NUTRITION_LOAD_ERROR';
        this.editor.draft.loadFailed = true;
        return EMPTY;
      }),
    );
  }

  /** Over the client's profile: back to it as it was, read again if something was saved. */
  closeEmbedded(): void {
    if (this.editor.draft.savedAt) this.schedule.changed$.next();
    closeDayOutlet(this.router);
  }

  private showDayInList(): void {
    const day = this.editor.selectedDay;
    if (this.embedded) {
      openFullEditor(this.router, this.route, this.editor.days.indexOf(day as MealDay) + 1);
      return;
    }
    this.setViewMode('list');
    if (day) this.select(day);
    setTimeout(() => {
      window.scrollTo({ top: 0 });
      this.host.nativeElement.querySelector('.np-day.is-active')?.scrollIntoView({ block: 'nearest' });
    });
  }

  /** Opened from the client's profile on a day (`?day=N&open=1`): its window at once, « Fermer » goes back there. */
  openFromRoute(open: string | null): void {
    if (open !== '1' && !this.embedded) return;
    const day = this.editor.selectedDay;
    if (!day) {
      // Over the client's profile, a plan without that day (removed meanwhile): the message, not a spinner.
      if (this.embedded) {
        this.loadError = true;
        this.loadErrorKey = 'NUTRITION_CALENDAR.DAY_OPEN_FAILED';
      }
      return;
    }
    if (this.editor.draft.readOnly && !this.embedded) return;
    setTimeout(() => {
      this.viewMode = 'calendar'; // for this visit only: the coach's kept choice does not change
      this.win.returnOnClose = true;
      this.win.openDay(day);
    });
  }

  /** Escape: the day window's question, then the window (a small window over it first). */
  escape(): void {
    this.win.escape();
  }

  private subWindowOpen(): boolean {
    return !!this.editor.copy.modal || this.editor.planEditOpen || !!this.editor.draft.emptyDaysPrompt
      || this.editor.pendingDurationWeeks !== null || !!this.editor.editorWindowOpen?.()
      || !!document.querySelector('.cd-backdrop, .np-planedit');
  }

  /**
   * After a save of a client's plan: the days the client logged while the editor was open. The server kept them as
   * the client did them (never erased by a save); here they become done (and locked), and the coach is told.
   */
  private takeClientDays(saved: MealDay[] | null | undefined): boolean {
    if (!this.editor.clientMode.active) return false;
    const stored = new Map((saved || []).filter((day) => day?.id).map((day) => [day.id, day]));
    const labels: string[] = [];
    this.editor.days.forEach((day, index) => {
      const done = stored.get(day.id) as (MealDay & Record<string, unknown>) | undefined;
      if (!done || !mealDayActive(done) || mealDayActive(day)) return;
      const mine = day as MealDay & Record<string, unknown>;
      for (const field of ['status', 'clientMealLogs', 'hunger', 'energy', 'digestion', 'overallNote']) mine[field] = done[field];
      const date = this.editor.draft.dayDate(day);
      labels.push([this.translate.instant('WEEK_DAY_LABEL', { week: Math.floor(index / 7) + 1, day: (index % 7) + 1 }), date].filter(Boolean).join(' · '));
    });
    if (!labels.length) return false;
    const list = labels.join(', ');
    this.toast.show({
      type: 'info',
      title: this.translate.instant('NUTRITION_CALENDAR.CLIENT_LOGGED_TITLE'),
      message: this.translate.instant('NUTRITION_CALENDAR.CLIENT_LOGGED_TEXT', { list }),
      duration: 10000,
    });
    return true;
  }

  /**
   * After a save: the totals the server stored (meal = sum of its foods, day = sum of its meals) are the ones shown,
   * so the editor, the calendar and the client's app never say two different numbers. Days by id (else by place),
   * meals by place (the server keeps their order).
   */
  private takeServerTotals(saved: MealDay[] | null | undefined): void {
    if (!saved?.length) return;
    const byId = new Map(saved.filter((day) => day?.id).map((day) => [day.id, day]));
    this.editor.days.forEach((day, index) => {
      const stored = (day.id && byId.get(day.id)) || (saved.length === this.editor.days.length ? saved[index] : undefined);
      if (!stored) return;
      if (stored.dayTargets) day.dayTargets = { ...stored.dayTargets };
      const meals = day.meals || [];
      const storedMeals = stored.meals || [];
      if (meals.length !== storedMeals.length) return;
      meals.forEach((meal, m) => {
        const other = storedMeals[m];
        if (other?.mealTargets) meal.mealTargets = { ...other.mealTargets };
        const options = meal.options || [];
        const storedOptions = other?.options || [];
        if (options.length !== storedOptions.length) return;
        options.forEach((option, o) => {
          const targets = storedOptions[o]?.mealTargets;
          if (targets) option.mealTargets = { ...targets };
        });
      });
    });
    this.weeksCache = null;
  }

  // ---------- The weeks and the cards ----------

  get columns(): string[] {
    return calendarColumns({ days: this.editor.days, client: this.editor.clientMode.active, locale: this.locale(),
      iso: (day: MealDay) => isoOf(day.date), t: (k, p) => this.translate.instant(k, p) });
  }

  get todayColumn(): number {
    return todayColumn(this.weeks);
  }

  get weekCount(): number {
    return Math.ceil((this.editor.days.length || 0) / 7);
  }

  get weeks(): CalendarWeek<MealDay>[] {
    return this.weeksCache ??= buildCalendarWeeks<MealDay>({
      kind: 'NUTRITION',
      days: this.editor.days,
      client: this.editor.clientMode.active,
      readOnly: this.editor.draft.readOnly,
      detailed: this.detailed,
      today: todayIso(),
      locale: this.locale(),
      state: (day) => this.editor.draft.dayRailState(this.editor.days, day),
      started: (day) => mealDayActive(day),
      status: (day) => String((day as { status?: string }).status || ''),
      iso: (day) => isoOf(day.date),
      title: (day) => this.title(day),
      meta: (day) => this.meta(day),
      lines: (day) => this.lines(day),
      t: (key, params) => this.translate.instant(key, params),
      ht: (en, fr) => this.ht(en, fr),
    });
  }

  private kcal(value: unknown): string {
    const n = Math.round(Number(value) || 0);
    return n.toLocaleString(this.locale());
  }

  /** « 2 100 kcal », else « Repas ». */
  private title(day: MealDay): string {
    const kcal = Number(day.dayTargets?.calories) || 0;
    return kcal > 0 ? `${this.kcal(kcal)} kcal` : this.translate.instant('NUTRITION_CALENDAR.MEALS_TITLE');
  }

  /** « 4 repas · P 150 g · G 200 g · L 70 g » */
  private meta(day: MealDay): string {
    const parts: string[] = [];
    // An empty meal is not counted: the client does not see it (backlog-programmes.md R3).
    const meals = plannedMeals(day).length;
    if (meals) parts.push(this.translate.instant(meals > 1 ? 'NUTRITION_CALENDAR.MEALS' : 'NUTRITION_CALENDAR.MEALS_ONE', { count: meals }));
    const t = day.dayTargets;
    if (t && (t.proteinG || t.carbsG || t.fatG)) {
      parts.push(this.translate.instant('NUTRITION_CALENDAR.MACROS',
        { protein: Math.round(t.proteinG || 0), carbs: Math.round(t.carbsG || 0), fat: Math.round(t.fatG || 0) }));
    }
    return parts.join(' · ');
  }

  /** One line per meal: its name, its calories, its foods. */
  private lines(day: MealDay): CalendarLine[] {
    return mealLines(day).map((meal) => ({
      label: '',
      name: mealDisplayName(meal, meal.number - 1, this.translate)
        + (meal.kcal ? ` · ${this.kcal(meal.kcal)} kcal` : '')
        + (meal.optionCount > 1 ? ` · ${this.translate.instant('MEAL_OPTIONS.COUNT', { count: meal.optionCount })}` : ''),
      detail: meal.foods.join(', '),
    }));
  }

  // ---------- Actions of the calendar ----------

  onDayAction(event: { type: CalendarDayAction; day: MealDay }): void {
    this.select(event.day);
    if (event.type === 'copy') this.editor.copy.openDay();
    else if (event.type === 'rest') this.editor.toggleCheatMeal();
    else if (event.type === 'clear') this.editor.clearDay();
  }

  /** `repeat`: « Répéter sur les semaines suivantes » (the same window, every week after this one chosen). */
  onDuplicateWeek(week: CalendarWeek<MealDay>, repeat = false): void {
    if (!week.days.includes(this.editor.selectedDay as MealDay)) this.select(week.days[0]);
    this.editor.copy.openWeek(repeat);
  }

  /** The days moved or were replaced: numbers, dates and totals follow. */
  private renumber(): void {
    this.editor.days.forEach((day, index) => (day.dayOfWeek = `Day ${index + 1}`));
    this.editor.clientMode.refreshDates(this.editor.days);
    this.editor.afterDaysChanged?.();
  }

  /** « Ajouter une semaine »: 7 empty days at once, the duration follows (an incomplete week is completed first). */
  addWeek(): void {
    if (this.editor.draft.readOnly) return;
    const before = this.editor.days.length;
    const weeks = before % 7 ? this.weekCount : this.weekCount + 1;
    if (weeks > this.maxWeeks) return;
    const selected = this.editor.selectedDay;
    this.editor.onDurationWeeksChange(weeks);
    const first = this.editor.days[before];
    if (!first) {
      if (selected) this.editor.selectDay(selected);
      return;
    }
    this.select(first);
    if (this.viewMode === 'calendar') this.calendar?.scrollToWeek(Math.floor(before / 7) + 1);
    else setTimeout(() => this.host.nativeElement.querySelector('.np-day.is-active')?.scrollIntoView({ block: 'nearest' }));
  }

  /** « Supprimer la semaine »: its days go, the next weeks move up; always asked first. */
  async deleteWeek(weekNumber: number): Promise<void> {
    if (this.editor.draft.readOnly || this.weekCount <= 1) return;
    const start = (weekNumber - 1) * 7;
    const removed = this.editor.days.slice(start, start + 7);
    if (!removed.length) return;
    const week = this.weeks[weekNumber - 1];
    if (week?.cells.some((cell) => cell.locked)) {
      this.toast.show({
        type: 'warning',
        title: this.translate.instant('NUTRITION_CALENDAR.WEEK_LOCKED_TITLE'),
        message: this.translate.instant('NUTRITION_CALENDAR.WEEK_LOCKED_TEXT'),
      });
      return;
    }
    const filled = week?.filled ?? 0;
    const confirmed = await this.confirmDialog.ask({
      title: 'NUTRITION_CALENDAR.DELETE_WEEK_TITLE',
      text: filled ? 'NUTRITION_CALENDAR.DELETE_WEEK_TEXT_FILLED' : 'NUTRITION_CALENDAR.DELETE_WEEK_TEXT',
      params: { week: weekNumber, count: filled },
      confirm: 'DELETE',
      icon: 'trash-2',
    });
    if (!confirmed || this.editor.days[start] !== removed[0]) return;
    this.editor.days.splice(start, removed.length);
    // The list: the folded weeks stay folded under their new number.
    const collapsed = this.editor.draft.collapsedWeeks;
    const moved = [...collapsed].filter((n) => n !== weekNumber).map((n) => (n > weekNumber ? n - 1 : n));
    collapsed.clear();
    moved.forEach((n) => collapsed.add(n));
    if (!this.editor.days.includes(this.editor.selectedDay as MealDay)) this.editor.selectDay(this.editor.days[Math.min(start, this.editor.days.length - 1)]);
    this.editor.durationWeeks = this.weekCount;
    this.renumber();
  }

  /** A card dropped on another day: the two days swap (« Annuler » puts them back). */
  onSwap(event: { from: MealDay; to: MealDay }): void {
    if (!this.swap(event.from, event.to)) return;
    this.toast.show({
      type: 'success',
      title: this.translate.instant('NUTRITION_CALENDAR.DAYS_SWAPPED'),
      message: this.translate.instant('NUTRITION_CALENDAR.NOT_SAVED_YET'),
      duration: 8000,
      actions: [{ label: this.translate.instant('COPY_DAYS.UNDO'), run: () => this.swap(event.from, event.to), icon: 'fa-undo' }],
    });
  }

  /** The list (« Structure du programme »): a day dropped on another one swaps with it too, the same « Annuler ». */
  onListDrop(from: number, to: number): void {
    const days = this.editor.days;
    if (this.editor.draft.readOnly || !this.editor.clientMode.canSwapDays(days, from, to)) return;
    this.onSwap({ from: days[from], to: days[to] });
  }

  private swap(a: MealDay, b: MealDay): boolean {
    const days = this.editor.days;
    const ia = days.indexOf(a);
    const ib = days.indexOf(b);
    if (ia < 0 || ib < 0 || ia === ib) return false;
    days[ia] = b;
    days[ib] = a;
    this.renumber();
    return true;
  }

  /** « Abandonner les changements »: the days as when the window opened. */
  private restore(days: MealDay[]): void {
    const index = Math.max(0, this.editor.days.indexOf(this.editor.selectedDay as MealDay));
    this.editor.days = days;
    this.editor.durationWeeks = this.editor.days.length % 7 ? 0 : this.weekCount;
    this.editor.selectDay(this.editor.days[Math.min(index, this.editor.days.length - 1)]);
    this.renumber();
  }

  // ---------- « Supprimer ce plan » / « Retirer ce plan » au bas de « Modifier » (2026-12-30) ----------

  /** The window open over the editor (PlanDeleteDialogsComponent), or null. */
  deleteRequest: PlanDeleteRequest | null = null;

  /**
   * A plan saved on the server that the coach may change: in the library, one an assistant may delete (team library);
   * a client's plan, always (the window then offers « Arrêter aujourd'hui » once the client followed it).
   */
  get canDeletePlan(): boolean {
    const draft = this.editor.draft;
    if (!draft.currentPlanId || draft.readOnly || draft.loadFailed || draft.gone || this.embedded) return false;
    return this.editor.clientMode.active || this.library.removable({ authorId: draft.authorId });
  }

  /** « Modifier » closes (nothing of it is saved) and the delete or remove window opens. */
  askDeletePlan(): void {
    const id = this.editor.draft.currentPlanId;
    if (!id || !this.canDeletePlan) return;
    this.editor.planEditOpen = false;
    const client = this.editor.clientMode;
    const name = this.editor.planName || '';
    const days = this.editor.days || [];
    this.deleteRequest = {
      kind: 'NUTRITION',
      id,
      name,
      client: client.active
        ? {
            name: client.clientName,
            item: clientPlanItem({
              id,
              name,
              startDate: client.startDate,
              endDate: client.endDate || this.editor.draft.savedEnd,
              stoppedAt: this.editor.draft.stoppedAt,
              totalDays: days.length,
              doneDays: days.filter((day) => mealDayActive(day)).length,
            }),
          }
        : null,
      send: () => this.nutrition.deleteNutritionPlan(id, true),
    };
  }

  /** Deleted, removed or stopped today: the lists forget it and the coach goes back where they came from. */
  planGone(how: PlanGone): void {
    const id = this.deleteRequest?.id;
    this.deleteRequest = null;
    if (id && how === 'deleted') forgetCachedNutritionPlan(id);
    const clientId = this.editor.clientMode.clientId;
    if (clientId) this.editor.draft.forgetClientCache(clientId);
    this.editor.draft.markGone();
    this.editor.goBack();
  }
}
