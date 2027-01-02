import { NutritionCopiesComponent } from '../../../shared/nutrition-copies/nutrition-copies.component';
import { ClientProfileCacheService } from 'app/service/client-profile-cache.service';
import { MacroChartComponent } from '@shared/components/macro-chart/macro-chart.component';
import { CopyDaysModalComponent } from '@shared/program-copy/copy-days-modal.component';
import { ClientProgramDatesComponent } from '@shared/components/client-program-dates/client-program-dates.component';
import { CopiedDayBannerComponent } from '@shared/program-copy/copied-day-banner.component';
import { ProgramDayClipboardService } from '@shared/program-copy/program-day-clipboard.service';
import { mealDayLocked, nutritionCopyController } from '../nutrition-day-copy';
import { minimumWeeksKept } from '@shared/models/program-days';
import { NutritionFix, targetFixKey, goToNutritionFix, nutritionDayFixes, nutritionFixesTitle } from '../nutrition-fixes';
import { enterToNext } from '@shared/enter-next';
import { NutritionDraftState, nutritionMealHasContent } from '../nutrition-draft-state';
import { AfterViewChecked, Component, DoCheck, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { ActiveDayRail } from '@shared/program-calendar/active-day-rail';
import { ProgramStructureRailComponent } from '@shared/program-structure-rail/program-structure-rail.component';
import { nutritionRailWeeks } from '../nutrition-rail';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { LeavesUnsavedChanges, warnBeforeUnload } from '@config/guard/unsaved-changes.guard';
import { NutritionClientMode } from '../nutrition-client-mode';
import { OverlapChoice, ProgramOverflowComponent } from '@shared/components/program-overflow/program-overflow.component';
import { LockedProgramBannerComponent } from '@shared/components/locked-program-banner/locked-program-banner.component';
import { ClientService } from 'app/service/client.service';
import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { ToastService } from 'app/service/toast.service';
import { EmptyDaysModalComponent } from '@shared/components/empty-days-modal/empty-days-modal.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FeatherModule } from 'angular-feather';
import { Router, ActivatedRoute } from '@angular/router';
import { DragDropModule, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { MealDay, Meal, MealPlan } from '@shared/models/MealPlan';
import { NutritionService } from 'app/service/nutrition.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { NutritionCalendar } from '../nutrition-calendar';
import { ProgramCalendarComponent } from '@shared/program-calendar/program-calendar.component';
import { DayWindowFootComponent, DayWindowHeadComponent, ViewSwitchComponent } from '@shared/program-calendar/day-window-bars.component';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ScaleCaloriesDialogComponent } from '../scale-calories/scale-calories-dialog.component';
import { DayMacroSplitComponent } from '../day-macro-split/day-macro-split.component';
import { MacroGrams, nutritionDayLocked } from '../nutrition-scale';
import { ModalAssignToclientComponent } from '../../clients/modal-assign-toclient/modal-assign-toclient.component';
import { NutritionMealCopy } from '../nutrition-meal-copy';
import { mealDisplayName, newMealName, renumberMeals } from '@shared/models/meal-name';
import { goBackInApp } from '../../../service/back-navigation.service';

import { PlanDeleteDialogsComponent } from '@shared/components/plan-delete-dialogs/plan-delete-dialogs.component';
@Component({
  selector: 'app-create-macro-plan',
  standalone: true,
  imports: [PlanDeleteDialogsComponent, NutritionCopiesComponent, MacroChartComponent, ProgramStructureRailComponent, ProgramCalendarComponent, DayWindowHeadComponent, DayWindowFootComponent, ViewSwitchComponent, CommonModule, FormsModule, FeatherModule, DragDropModule, TranslateModule, EmptyDaysModalComponent, LockedProgramBannerComponent, ProgramOverflowComponent, CopyDaysModalComponent, CopiedDayBannerComponent, ClientProgramDatesComponent, ScaleCaloriesDialogComponent, DayMacroSplitComponent, ModalAssignToclientComponent],
  templateUrl: './create-macro-plan.component.html',
  styleUrls: ['./create-macro-plan.component.scss', '../_nutrition-rename-modal.scss', '../_nutrition-builder-template.scss', '../../program-library/_workout-builder-layout.scss', '../../program-library/_plan-edit-dialog.scss', '../_nutrition-rail-parity.scss', '../_nutrition-day-parity.scss', '../../program-library/_builder-rail-readable.scss', '../../../shared/program-calendar/_program-calendar-editor.scss', '../../program-library/_builder-rail-active.scss', '../_nutrition-fixes.scss'],
})
export class CreateMacroPlanComponent implements OnInit, OnDestroy, DoCheck, AfterViewChecked, LeavesUnsavedChanges {
  /** Phones: the week/day structure opens over the page (same as the workout builder). */
  mobileStructureOpen = false;
  /** Used by the toolbar "Save" (through the empty-days check of the draft state) and to retry after it. */
  readonly savePlanFn = () => this.savePlan();

  draft = new NutritionDraftState(this.nutritionService, this.route, 'EACH_MEAL', () => this.translate.currentLang, this.router, (key, params) => this.translate.instant(key, params), inject(ClientProfileCacheService));

  planName = '';
  planDescription = '';
  isMealPlanTemplate = false;
  showPlanDescription = false;

  days: MealDay[] = [];
  selectedDay: MealDay | null = null;

  showDayDescription = false;
  viewMode: 'total' | 'meals' = 'meals';
  showModeModal = false;
  durationWeeks = 4;
  private scheduleStartDate = '';
  private scheduleEndDate = '';
  /** Toutes les durées de 1 à 12 semaines (« Ajouter une semaine » passe de 6 à 7…). */
  readonly durationOptions = Array.from({ length: 12 }, (_, i) => i + 1);
  pendingDurationWeeks: number | null = null;
  pendingDurationRemovedDays = 0;
  collapsedWeeks = new Set<number>();

  isEditMode = false;
  planId: string | null = null;

  userId = sessionStorage.getItem('userId');

  trackByDay = (_: number, d: MealDay) => d.id;
  trackByMeal = (_: number, m: Meal) => m.id;

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private nutritionService: NutritionService,
    private coachSettingsService: CoachSettingsService,
    private translate: TranslateService,
    private clientService: ClientService,
    private toastService: ToastService,
    private dayClipboard: ProgramDayClipboardService,
    public programSchedule: ProgramScheduleService,
    private confirmDialog: ConfirmDialogService,
  ) {}

  /** A client's plan (route `clients/create-macro-plan/:idClient`): dates, client, read-only, P9 (backlog-programmes.md ED). */
  readonly clientMode = new NutritionClientMode(this.route, this.router, this.clientService, this.programSchedule,
    this.nutritionService, this.toastService, this.translate);
  /** « Copier vers… », « Dupliquer la semaine », « Copier le jour » / « Coller sur… » of the day rail. */
  readonly copy = nutritionCopyController(this, 'nutrition:MEAL_MACROS', (day) => this.updateDayTotals(day), this.dayClipboard, this.toastService, this.translate);
  /** « Copier ce repas vers d'autres jours » (2026-12-09). */
  readonly mealCopy = new NutritionMealCopy(this, (day) => this.updateDayTotals(day), this.toastService, this.translate);

  /** Le mode Calendrier, le même que l'éditeur de séances (nutrition-calendar.ts, shared/program-calendar). */
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  /* « À corriger » box by box (nutrition-fixes.ts): the wrong box in red, the day's badge goes to the first one. */
  readonly targetFixKey = targetFixKey;

  dayFixes(): NutritionFix[] {
    if (this.draft.readOnly) return [];
    return nutritionDayFixes(this.selectedDay, 'EACH_MEAL', (key, params) => this.translate.instant(key, params), (meal, index) => this.displayMealName(meal, index));
  }

  fixesTitle(): string {
    const colon = String(this.translate.currentLang || '').startsWith('fr') ? ' : ' : ': ';
    return nutritionFixesTitle(this.dayFixes(), this.translate.instant('FIX_DAY_GO'), colon);
  }

  goToFix(): void {
    goToNutritionFix(this.hostEl.nativeElement, this.dayFixes()[0]);
  }

  /** Entrée: the next box (Maj+Entrée: the previous one), as in the workout editor. */
  onFieldEnter(event: Event, step: 1 | -1): void {
    enterToNext(event, '.np-macro-row input', step);
  }

  readonly cal = new NutritionCalendar(this, this.hostEl, this.translate, this.confirmDialog, this.toastService);
  @ViewChild(ProgramCalendarComponent) set calendarRef(calendar: ProgramCalendarComponent | undefined) {
    this.cal.calendar = calendar;
  }

  /** « Continuer » created the plan: left with nothing but its name, it is deleted again (nutrition-draft-state.ts). */
  ngOnDestroy(): void {
    this.draft.discardIfEmptyNew(this.clientMode.active);
  }

  ngDoCheck(): void {
    this.cal.check();
  }

  /** Le jour ouvert reste visible dans la liste de gauche (défile jusqu'à lui quand il change). */
  private readonly activeDayRail = new ActiveDayRail(() => this.hostEl.nativeElement);

  ngAfterViewChecked(): void {
    this.activeDayRail.follow(this.selectedDay, this.mobileStructureOpen);
  }

  /** La semaine qui contient le jour ouvert (son titre est mis en couleur). */
  weekHasSelectedDay(week: { days: Array<{ day: MealDay }> }): boolean {
    return !!this.selectedDay && week.days.some(item => item.day === this.selectedDay);
  }

  @HostListener('document:keydown.escape')
  onCalendarEscape(): void {
    this.cal.escape();
  }

  /** Les jours ont bougé ou ont été remplacés (calendrier) : les totaux suivent. */
  afterDaysChanged(): void {
    this.days.forEach((day) => this.updateDayTotals(day));
  }

  /** Une petite fenêtre de l'éditeur est ouverte par-dessus la fenêtre du jour. */
  editorWindowOpen(): boolean {
    return false;
  }
  @ViewChild(ProgramOverflowComponent) overflow?: ProgramOverflowComponent;

  /** « Décaler » or « Retirer » chosen (P9): the save goes on with it. */
  onOverflowChosen(choice: OverlapChoice): void {
    this.draft.overlap = choice;
    this.savePlanFn();
  }

  duplicateLocked(): void {
    this.clientMode.duplicateLocked(this.draft.currentPlanId, 'nutrition/create-macro-plan/');
  }

  dayLabel(index: number): string { return this.translate.instant('DAY_NUMBER', { number: index + 1 }); }
  mealCountLabel(count: number): string { return this.translate.instant(count === 1 ? 'MEAL_COUNT_ONE' : 'MEAL_COUNT_MANY', { count }); }
  displayDayName(day: MealDay, index: number): string {
    return /^Day \d+$/.test(day.dayOfWeek || '') ? this.dayLabel(index) : day.dayOfWeek;
  }
  displayMealName(meal: Meal, index: number): string {
    return mealDisplayName(meal, index, this.translate);
  }

  /** The same rename window as the full plan editor (crayon, field, « Mettre à jour »). */
  renamingMeal: Meal | null = null;
  mealNameDraft = '';

  promptMealRename(meal: Meal): void {
    this.renamingMeal = meal;
    // The name the coach sees (« Repas 2 »), not a stored placeholder (« Meal 2 »).
    this.mealNameDraft = this.displayMealName(meal, Math.max(0, (this.selectedDay?.meals || []).indexOf(meal)));
  }

  closeRenameMealModal(): void {
    this.renamingMeal = null;
    this.mealNameDraft = '';
  }

  confirmRenameMeal(): void {
    if (!this.renamingMeal || !this.mealNameDraft.trim()) return;
    this.renameMeal(this.renamingMeal, this.mealNameDraft.trim());
    this.closeRenameMealModal();
  }


  get canCreateTemplate(): boolean {
    const roles = this.getCurrentRoles();

    return roles.some((role) =>
      role === 'ROLE_ADMIN' ||
      role === 'ADMIN' ||
      role === 'ROLE_SUPER_ADMIN' ||
      role === 'SUPER_ADMIN'
    );
  }

  private getCurrentRoles(): string[] {
    const roles = new Set<string>();

    const cleanRole = (value: any): string => {
      return String(value)
        .replace(/\\/g, '')
        .replace(/"/g, '')
        .replace(/'/g, '')
        .trim()
        .toUpperCase();
    };

    const addRole = (value: any) => {
      if (!value) return;

      if (Array.isArray(value)) {
        value.forEach(addRole);
        return;
      }

      if (typeof value === 'object') {
        ['authority', 'name', 'role', 'value'].forEach((key) => {
          if (value[key]) addRole(value[key]);
        });
        return;
      }

      String(value)
        .replace('[', '')
        .replace(']', '')
        .replace(/"/g, '')
        .replace(/'/g, '')
        .replace(/,/g, ' ')
        .split(/\s+/)
        .map(cleanRole)
        .filter(Boolean)
        .forEach((role) => roles.add(role));
    };

    const currentToken =
      sessionStorage.getItem('access_token') ||
      sessionStorage.getItem('accessToken') ||
      sessionStorage.getItem('token') ||
      sessionStorage.getItem('id_token') ||
      sessionStorage.getItem('idToken');

    const payload = this.decodeJwtPayload(currentToken);

    if (payload) {
      addRole(payload.authorities);
      addRole(payload.roles);
      addRole(payload.scope);
      addRole(payload.scp);
      addRole(payload.auth);
      addRole(payload.realm_access?.roles);

      const resourceAccess = payload.resource_access;
      if (resourceAccess && typeof resourceAccess === 'object') {
        Object.values(resourceAccess).forEach((entry: any) =>
          addRole(entry?.roles)
        );
      }
    }

    if (roles.size === 0) {
      try {
        addRole(JSON.parse(sessionStorage.getItem('roles') || '[]'));
      } catch {
        addRole(sessionStorage.getItem('roles'));
      }

      try {
        addRole(JSON.parse(sessionStorage.getItem('authorities') || '[]'));
      } catch {
        addRole(sessionStorage.getItem('authorities'));
      }
    }

    return Array.from(roles);
  }

  private decodeJwtPayload(token: string | null): any {
    if (!token || !token.includes('.')) return null;

    try {
      const payload = token.split('.')[1];
      const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(
        normalized.length + ((4 - (normalized.length % 4)) % 4),
        '=',
      );

      return JSON.parse(atob(padded));
    } catch {
      return null;
    }
  }

  ngOnInit() {
    this.planId = (this.route.snapshot.paramMap.get('id') || this.route.snapshot.queryParamMap.get('draftId'));
    this.durationWeeks = this.normalizeDurationWeeks(
      Number(this.route.snapshot.queryParamMap.get('durationWeeks')) || this.durationWeeks
    );
    this.planName = this.route.snapshot.queryParamMap.get('name') || '';
    this.scheduleStartDate = this.route.snapshot.queryParamMap.get('startDate') || '';
    this.scheduleEndDate = this.route.snapshot.queryParamMap.get('endDate') || '';
    this.clientMode.init(this.draft, () => this.overflow ? this.overflow.askWhenChecked() : false);
    // The same fields as the save.
    this.draft.editedPlan = () => ({ name: this.planName, details: this.planDescription, mealDays: this.days,
      isMealPlanTemplate: this.canCreateTemplate && this.isMealPlanTemplate });

    if (this.planId) {
      this.isEditMode = true;
      this.loadPlanForEdit(this.planId);
    } else {
      this.createInitialDays();
    }

    if (!this.route.snapshot.paramMap.get('id') && !this.route.snapshot.queryParamMap.get('draftId')) {
      // Created from the « Modèles YoCoach » tab by an admin: a YoCoach template from the start (2026-11-20).
      if (this.route.snapshot.queryParamMap.get('template') === '1' && this.canCreateTemplate) this.isMealPlanTemplate = true;
      this.durationWeeks = Math.max(1, Math.min(12, Number(this.route.snapshot.queryParamMap.get('durationWeeks')) || this.coachSettingsService.getProgramWeeks()));
      this.resizeDraftDays(this.durationWeeks, false);
      this.selectedDay = this.days[0] || null;
      this.clientMode.refreshDates(this.days);
      this.draft.rememberContent();
      this.cal.openFromRoute(this.route.snapshot.queryParamMap.get('open'));
      if (this.planName.trim()) this.savePlan();
    }
}

  hasUnsavedChanges(): boolean {
    return this.draft.hasUnsavedChanges();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    warnBeforeUnload(event, this);
  }

  private normalizeDurationWeeks(value: number): number {
    return Math.max(1, Math.min(Number(value) || 4, 12));
  }

  private createInitialDays(): void {
    const totalDays = this.durationWeeks * 7;
    for (let index = 0; index < totalDays; index++) {
      this.addDay();
    }
    this.selectedDay = this.days[0] || null;
  }

  /** Semaines et jours de « Structure du programme » (même composant que l'éditeur de séances). */
  get railWeeks() {
    return nutritionRailWeeks(this.draft, this.days, this.nutritionWeeks, this.translate, (day) => mealDayLocked(this.clientMode.active, day));
  }

  get nutritionWeeks(): Array<{ weekNumber: number; days: Array<{ day: MealDay; index: number }> }> {
    const weeks: Array<{ weekNumber: number; days: Array<{ day: MealDay; index: number }> }> = [];

    this.days.forEach((day, index) => {
      const weekIndex = Math.floor(index / 7);
      if (!weeks[weekIndex]) {
        weeks[weekIndex] = { weekNumber: weekIndex + 1, days: [] };
      }

      weeks[weekIndex].days.push({ day, index });
    });

    return weeks;
  }

  isWeekCollapsed(weekNumber: number): boolean {
    return this.collapsedWeeks.has(weekNumber);
  }

  toggleWeek(weekNumber: number): void {
    if (this.collapsedWeeks.has(weekNumber)) {
      this.collapsedWeeks.delete(weekNumber);
    } else {
      this.collapsedWeeks.add(weekNumber);
    }
  }

  /* ===================================================
        LOAD PLAN IN EDIT MODE
  ======================================================*/
  /** « Réessayer » after the plan could not be read. */
  retryLoad(): void {
    if (this.planId) this.loadPlanForEdit(this.planId);
  }

  loadPlanForEdit(id: string) {
    this.cal.readPlan(id, () => this.nutritionService.getNutritionPlanById(id, this.cal.embedded)).subscribe((plan) => {
        this.draft.load(plan);
      this.planName = plan.name;
      this.planDescription = plan.details;
      this.isMealPlanTemplate = this.canCreateTemplate
        ? Boolean((plan as any).isMealPlanTemplate)
        : false;
      this.days = plan.mealDays || [];
      this.clientMode.load(plan, this.days, () => this.emptyClientDay());
      // Not full weeks (an older program): no length preselected, so that choosing one resizes it.
      this.durationWeeks = this.days.length % 7 ? 0 : this.normalizeDurationWeeks(Math.ceil((this.days.length || 28) / 7));

      // Fix IDs if backend returns null
      this.days.forEach((d) => {
        d.id = d.id ?? crypto.randomUUID();
        d.meals.forEach((m) => (m.id = m.id ?? crypto.randomUUID()));
      });

      this.days.forEach((d) => this.updateDayTotals(d));
      this.selectedDay = this.clientMode.requestedDay(this.days) || this.days[0];
      this.draft.collapsedWeeks.delete(this.draft.selectedWeek(this.days, this.selectedDay));
      this.draft.rememberContent();
      this.cal.openFromRoute(this.route.snapshot.queryParamMap.get('open'));
    });
  }

  /** An empty day added to an older client plan, up to its saved end. */
  private emptyClientDay(): MealDay {
    return { id: crypto.randomUUID(), date: '', dayOfWeek: `Day ${this.days.length + 1}`, cheatMeal: false, refeedDay: false,
      description: '', showDescription: false, meals: [], dayTargets: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 } };
  }

  /* ===================================================
      CREATE / EDIT DAY
  ======================================================*/
  addDay() {
    const dayNumber = this.days.length + 1;
    const newDay: MealDay = {
      id: crypto.randomUUID(),
      date: '',
      dayOfWeek: `Day ${dayNumber}`,
      cheatMeal: false,
      refeedDay: false,
      description: '',
      showDescription: false,
      meals: [],
      dayTargets: {
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
      },
    };

    this.days.push(newDay);
    this.selectedDay = newDay;
    this.addDefaultMeals();
    this.clientMode.refreshDates(this.days);
  }

  /** Les repas d'un jour neuf (réglage du coach : nombre de repas créés d'office, sinon un seul) au jour ouvert. */
  private addDefaultMeals(): void {
    const defaultMealsCount = this.coachSettingsService.getDefaultMealsCount();
    const autoCreateMeals = this.coachSettingsService.getConfig().nutrition.autoCreateMeals;
    const count = autoCreateMeals ? defaultMealsCount : 1;
    for (let i = 0; i < count; i++) {
      this.addMeal();
    }
  }

  /**
   * Programme d'un client : le moins de semaines possible. Une semaine déjà commencée (jour passé ou suivi par le
   * client) ne se supprime pas, ni par sa 🗑 ni en raccourcissant la durée.
   */
  get minimumWeeks(): number {
    return minimumWeeksKept(this.days, (day) => mealDayLocked(this.clientMode.active, day));
  }

  onDurationWeeksChange(value: number) {
    const nextWeeks = this.normalizeDurationWeeks(value);
    const currentWeeks = this.normalizeDurationWeeks(Math.ceil((this.days.length || 1) / 7));
    const targetDays = nextWeeks * 7;
    const selectedId = this.selectedDay?.id;

    // A week already started stays: said at once (the server would refuse the save), the list keeps its value.
    const minimum = this.minimumWeeks;
    if (targetDays < this.days.length && nextWeeks < minimum) {
      this.toastService.show({
        type: 'warning',
        title: this.translate.instant('PLAN_SHORTEN_LOCKED_TITLE'),
        message: this.translate.instant('PLAN_EDIT_WEEK_STARTED', { week: minimum }),
      });
      this.durationWeeks = nextWeeks;
      setTimeout(() => (this.durationWeeks = this.days.length % 7 ? 0 : currentWeeks));
      return;
    }

    if (targetDays < this.days.length) {
      this.pendingDurationWeeks = nextWeeks;
      this.pendingDurationRemovedDays = this.days.length - targetDays;
      this.durationWeeks = this.days.length % 7 ? 0 : currentWeeks;
      return;
    } else {
      while (this.days.length < targetDays) {
        this.addDay();
      }
    }

    this.durationWeeks = nextWeeks;
    this.days.forEach((day, index) => {
      day.dayOfWeek = `Day ${index + 1}`;
      this.updateDayTotals(day);
    });
    this.selectedDay = this.days.find((day) => day.id === selectedId) || this.days[0] || null;
  }

  // ---------- « Modifier le programme » (programme déjà créé : plus de carte de réglages) ----------

  planEditOpen = false;
  planEdit = { name: '', details: '', weeks: 1, visible: false };
  planEditError = '';
  /** La durée réduite attend la confirmation (jours retirés) avant l'enregistrement. */
  private saveAfterDuration = false;
  /**
   * 2026-12-23: the days go only when a saved program is saved right after (« Modifier le programme »): « irréversible »
   * then; otherwise nothing is saved yet and the window says so.
   */
  get durationSavesNow(): boolean {
    return this.saveAfterDuration && !!this.draft.currentPlanId;
  }

  /** Ouvre la fenêtre avec les valeurs actuelles : rien ne change tant que le coach n'enregistre pas. */
  openPlanEdit() {
    this.planEdit = {
      name: this.planName || '',
      details: this.planDescription || '',
      weeks: this.durationWeeks,
      visible: !!this.isMealPlanTemplate,
    };
    this.planEditError = '';
    this.planEditOpen = true;
    setTimeout(() => document.getElementById('pePlanName')?.focus());
  }

  closePlanEdit() {
    this.planEditOpen = false;
  }

  savePlanEdit() {
    const name = (this.planEdit.name || '').trim();
    if (!name) {
      this.planEditError = 'PLAN_EDIT_NAME_REQUIRED';
      document.getElementById('pePlanName')?.focus();
      return;
    }
    // Moins de semaines que la dernière semaine commencée : la fenêtre reste ouverte, le message est sous la durée.
    if (Number(this.planEdit.weeks) < this.minimumWeeks) {
      document.getElementById('pePlanWeeks')?.focus();
      return;
    }
    this.planName = name;
    this.planDescription = (this.planEdit.details || '').trim();
    this.showPlanDescription = !!this.planDescription;
    if (this.canCreateTemplate && !this.clientMode.active) this.isMealPlanTemplate = this.planEdit.visible;
    this.planEditOpen = false;

    const weeks = Number(this.planEdit.weeks);
    if (weeks && weeks !== this.durationWeeks) {
      this.onDurationWeeksChange(weeks);
      // Moins de semaines : la confirmation des jours retirés s'affiche, l'enregistrement suit sa réponse.
      if (this.pendingDurationWeeks) {
        this.saveAfterDuration = true;
        return;
      }
    }
    this.draft.saveDraft(this.days, this.savePlanFn);
  }

  /** Après « Supprimer les jours » ou « Annuler » de la confirmation, le reste de la fenêtre est enregistré. */
  afterDurationChoice() {
    if (!this.saveAfterDuration) return;
    this.saveAfterDuration = false;
    this.draft.saveDraft(this.days, this.savePlanFn);
  }

  confirmDurationReduction() {
    if (!this.pendingDurationWeeks) return;
    const nextWeeks = this.pendingDurationWeeks;
    const targetDays = nextWeeks * 7;
    const selectedId = this.selectedDay?.id;

    this.days = this.days.slice(0, targetDays);
    this.clientMode.refreshDates(this.days);
    this.durationWeeks = nextWeeks;
    this.pendingDurationWeeks = null;
    this.pendingDurationRemovedDays = 0;
    this.days.forEach((day, index) => {
      day.dayOfWeek = `Day ${index + 1}`;
      this.updateDayTotals(day);
    });
    this.selectedDay = this.days.find((day) => day.id === selectedId) || this.days[0] || null;
  }

  cancelDurationReduction() {
    this.pendingDurationWeeks = null;
    this.pendingDurationRemovedDays = 0;
  }

  /** Un jour lâché sur un autre : les deux échangent leur place, avec « Annuler » (la même règle que le calendrier). */
  onDropDay(event: CdkDragDrop<MealDay[]>) {
    this.cal.onListDrop(event.previousIndex, event.currentIndex);
  }


  onDropMeal(event: CdkDragDrop<Meal[]>) {
    if (!this.selectedDay) return;
    moveItemInArray(this.selectedDay.meals, event.previousIndex, event.currentIndex);
    this.updateDayTotals(this.selectedDay);
  }

  /** ⧉ d'une semaine (colonne de gauche) : elle devient la semaine choisie, puis la fenêtre « Dupliquer la semaine » s'ouvre. */
  duplicateWeek(week: { days: Array<{ day: MealDay }> }, ev?: Event) {
    ev?.stopPropagation();
    const days = (week?.days || []).map((item) => item.day);
    if (!days.length) return;
    if (!days.includes(this.selectedDay as MealDay)) this.selectDay(days[0]);
    this.copy.openWeek();
  }


  selectDay(day: MealDay) {
    this.selectedDay = day;
    // Sa semaine s'ouvre dans la liste de gauche, pour qu'on voie où on est.
    this.draft.collapsedWeeks.delete(this.draft.selectedWeek(this.days, day));
  }

  togglePlanDescription() {
    this.showPlanDescription = !this.showPlanDescription;
  }

  toggleDayDescription() {
    if (!this.selectedDay) return;
    this.selectedDay.showDescription = !this.selectedDay.showDescription;
  }

  duplicateSelectedDay() {
    if (!this.selectedDay) return;

    const dup: MealDay = {
      ...this.selectedDay,
      id: crypto.randomUUID(),
      meals: this.selectedDay.meals.map((m) => ({
        ...m,
        id: crypto.randomUUID(),
      })),
    };

    this.days.push(dup);
    this.days.forEach((d, idx) => (d.dayOfWeek = `Day ${idx + 1}`));
    this.selectedDay = dup;
    this.updateDayTotals(dup);
    this.clientMode.refreshDates(this.days);
  }

  /* ===================================================
      MEALS
  ======================================================*/
  /** « Jour libre »: no meals nor targets that day (the client sees a free day). */
  /** Un jour déjà suivi par le client, ou passé : lecture seule, avec un bandeau (le serveur garde les jours passés). */
  get dayLocked(): boolean {
    return !this.draft.readOnly && this.clientMode.dayLocked(this.selectedDay);
  }

  /** Jour passé que le client n'a pas suivi : le bandeau le dit en une phrase. */
  get dayPast(): boolean {
    return !this.draft.readOnly && this.clientMode.dayPast(this.selectedDay);
  }

  async toggleCheatMeal(): Promise<void> {
    const day = this.selectedDay;
    if (!day || this.draft.readOnly || this.clientMode.refuseDone(day)) return;
    const question = this.draft.freeDayQuestion(this.days, day);
    if (question && (!(await this.confirmDialog.ask(question)) || this.selectedDay !== day)) return;
    const cheatMeal = !day.cheatMeal;
    day.cheatMeal = cheatMeal;
    if (cheatMeal) {
      // « Remettre des repas » gives these meals back (this visit of the editor).
      this.draft.rememberFreedContent(day);
      day.refeedDay = false;
      day.meals = [];
    } else if (!day.meals?.length) {
      // 2026-12-23: the meals it had before « Jour libre », else the meals of a new day (not a single one).
      const before = this.draft.takeFreedContent(day);
      if (before?.meals?.length) {
        day.meals = before.meals;
        this.updateDayTotals(day);
      } else {
        this.addDefaultMeals();
        this.updateDayTotals(day);
      }
    }
  }

  /** « Vider le jour » : possible sur ce jour (rempli, pas libre, pas déjà fait par le client). */
  get canClearDay(): boolean {
    const day = this.selectedDay;
    return this.draft.canClearDay(day, !!day && mealDayLocked(this.clientMode.active, day));
  }

  /** « Vider le jour » : ses repas repartent comme ceux d'un jour neuf, le jour reste à sa place ; toujours demandé. */
  async clearDay(): Promise<void> {
    const day = this.selectedDay;
    if (!day || this.clientMode.refuseDone(day) || !this.canClearDay) return;
    if (!(await this.confirmDialog.ask(this.draft.clearDayQuestion(this.days, day))) || this.selectedDay !== day) return;
    day.refeedDay = false;
    day.meals = [];
    day.dayTargets = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    this.renamingMeal = null;
    this.addDefaultMeals();
    this.updateDayTotals(day);
  }

  addMeal() {
    if (!this.selectedDay) return;

    const meal: Meal = {
      id: crypto.randomUUID(),
      name: newMealName(this.selectedDay.meals.length, this.translate),
      mealTargets: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
      foods: [],
    };

    this.selectedDay.meals.push(meal);
    this.updateDayTotals(this.selectedDay);
  }

  async removeMeal(meal: Meal) {
    const day = this.selectedDay;
    if (!day) return;
    // A meal with macros: asked first; an empty one goes at once.
    if (nutritionMealHasContent(meal)) {
      const confirmed = await this.confirmDialog.ask({
        title: 'DELETE_MEAL_ASK_TITLE',
        text: 'DELETE_MEAL_ASK_TEXT',
        params: { name: this.displayMealName(meal, Math.max(day.meals.indexOf(meal), 0)) },
        confirm: 'DELETE',
        icon: 'trash-2',
      });
      if (!confirmed || !day.meals.includes(meal)) return;
    }
    day.meals = day.meals.filter(
      (m) => m.id !== meal.id
    );
    this.updateDayTotals(day);
  }

  renameMeal(meal: Meal, name: string) {
    meal.name = name || meal.name;
  }

  updateMealCalories(meal: Meal) {
    const { proteinG = 0, carbsG = 0, fatG = 0 } = meal.mealTargets;
    meal.mealTargets.calories = Math.round(proteinG * 4 + carbsG * 4 + fatG * 9);

    if (this.selectedDay) this.updateDayTotals(this.selectedDay);
  }

  updateDayTotals(day: MealDay) {
    // Called after every change of the day's meals (added, removed, moved, duplicated, copied) and before saving:
    // « Repas N » stored = « Repas N » shown = what the client's app shows.
    renumberMeals(day.meals, this.translate);
    const totals = day.meals.reduce(
      (acc, m) => ({
        proteinG: acc.proteinG + (m.mealTargets.proteinG || 0),
        carbsG: acc.carbsG + (m.mealTargets.carbsG || 0),
        fatG: acc.fatG + (m.mealTargets.fatG || 0),
        calories: acc.calories + (m.mealTargets.calories || 0),
      }),
      { proteinG: 0, carbsG: 0, fatG: 0, calories: 0 }
    );

    // Whole numbers, as the server stores them (NutritionMath.applyDayTargets): the same total everywhere.
    day.dayTargets = {
      proteinG: Math.round(totals.proteinG),
      carbsG: Math.round(totals.carbsG),
      fatG: Math.round(totals.fatG),
      calories: Math.round(totals.calories),
    };
  }

  /** « Adapter les calories » window (nutrition-scale.ts). */
  scaleOpen = false;

  /** P/C/F scaled to the gram (kcal from them, as updateMealCalories): the day totals follow. */
  afterScale(days: MealDay[]): void {
    days.forEach((day) => this.updateDayTotals(day));
    this.scaleOpen = false;
  }

  /** The open day can no longer change: a finished plan, or a client's past or followed day. */
  get selectedDayLocked(): boolean {
    return this.draft.readOnly || (!!this.selectedDay && nutritionDayLocked(this.clientMode.active, this.selectedDay));
  }

  /** « Répartir sur les N repas »: the day's P/C/F split over its meals (nutrition-scale.ts splitDayMacros). */
  applyDaySplit(parts: MacroGrams[]): void {
    const day = this.selectedDay;
    if (!day || this.selectedDayLocked) return;
    (day.meals || []).forEach((meal, index) => {
      const part = parts[index];
      if (!part) return;
      meal.mealTargets = { ...(meal.mealTargets || { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }),
        proteinG: part.proteinG, carbsG: part.carbsG, fatG: part.fatG };
      this.updateMealCalories(meal);
    });
    this.updateDayTotals(day);
  }

  /* ===================================================
      SAVE (CREATE OR UPDATE)
  ======================================================*/
  savePlan() {
    this.draft.error = '';
    if (!this.planName.trim()) {
      this.draft.error = this.translate.instant('NUTRITION_PLAN_NAME_REQUIRED');
      return;
    }
    // The day and meal to fix, translated, before sending (R2), as the plan of foods does; an empty meal never blocks.
    const dayValidation = this.draft.firstIssue(this.days);
    if (dayValidation) {
      this.draft.error = dayValidation;
      return;
    }
    // Whole grams: MacroTargets is an Integer on CE (a typed 12.5 was cut to 12 by the server, not rounded).
    this.days.forEach(day => (day.meals || []).forEach(meal => {
      const t = meal.mealTargets;
      if (!t) return;
      const before = [t.proteinG, t.carbsG, t.fatG];
      t.proteinG = Math.round(Number(t.proteinG) || 0);
      t.carbsG = Math.round(Number(t.carbsG) || 0);
      t.fatG = Math.round(Number(t.fatG) || 0);
      if (before.some((value, i) => value !== [t.proteinG, t.carbsG, t.fatG][i])) this.updateMealCalories(meal);
      t.calories = Math.round(Number(t.calories) || 0);
    }));
    this.days.forEach(day => this.updateDayTotals(day));
    this.clientMode.refreshDates(this.days);

    const plan = {
      name: this.planName, details: this.planDescription, mealDays: this.days,
      trackingMode: 'EACH_MEAL', coach: { id: this.userId }, client: null,
      startDate: '', endDate: '',
      isMealPlanTemplate: this.canCreateTemplate && this.isMealPlanTemplate,
      ...(this.clientMode.active ? this.clientMode.planFields() : {}),
    } as MealPlan;
    this.draft.save(plan, this.savePlanFn);
  }

  resetForm() {
    this.planName = '';
    this.planDescription = '';
    this.days = [];
    this.selectedDay = null;
    this.addDay();
  }

  /** Without a question (confirmRemoval false) it runs at once, before returning. */
  async resizeDraftDays(value: number, confirmRemoval = true): Promise<void> {
    const weeks = Math.max(1, Math.min(12, Math.floor(Number(value) || 4)));
    const count = weeks * 7;
    if (count < this.days.length && confirmRemoval && !(await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.SHORTEN_PLAN_TITLE',
      text: 'CONFIRM_ACTION.SHORTEN_PLAN_TEXT',
      confirm: 'CONFIRM_ACTION.SHORTEN_PLAN_CONFIRM',
    }))) return;
    while (this.days.length < count) this.addDay();
    this.days = this.days.slice(0, count);
    this.clientMode.refreshDates(this.days);
    this.durationWeeks = weeks;
    if (!this.days.includes(this.selectedDay!)) this.selectedDay = this.days[0];
  }

  /** Standard application back action used by the shared Workout/Nutrition header. */
  goBack(): void {
    if (!this.clientMode.goBack()) goBackInApp('/nutrition/plans');
  }
}
