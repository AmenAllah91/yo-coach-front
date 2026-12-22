import { ActivatedRoute, Router } from '@angular/router';
import { requestedDayNumber } from '@shared/program-calendar/day-outlet';
import { TranslateService } from '@ngx-translate/core';
import { Client, ClientService } from 'app/service/client.service';
import { NutritionService } from 'app/service/nutrition.service';
import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { ToastService } from 'app/service/toast.service';
import { MealDay, MealPlan } from '@shared/models/MealPlan';
import { addDaysIso, daysBetween, todayIso } from '@shared/models/program-schedule';
import { mealDayActive } from '@shared/models/client-day-activity';
import { NutritionDraftState } from './nutrition-draft-state';
import { mealDayLocked } from './nutrition-day-copy';

import { displayFullName } from '@shared/models/display-name';
/**
 * A client's nutrition plan opened in a library builder (backlog-programmes.md ED-02..04), when the route has the
 * client (`clients/create-…/:idClient`): each day has its date, the plan is saved with its client and its dates, the
 * changes on the client's calendar are said after the save, and « Back » returns to the client's nutrition tab.
 * Without the client in the route, nothing here does anything (a library plan).
 */
export class NutritionClientMode {
  readonly clientId: string | null;
  client: Client | null = null;
  startDate = todayIso();
  endDate = '';
  duplicating = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private clients: ClientService,
    private schedule: ProgramScheduleService,
    private nutrition: NutritionService,
    private toast: ToastService,
    private translate: TranslateService,
  ) {
    this.clientId = route.snapshot.paramMap.get('idClient');
  }

  get active(): boolean {
    return !!this.clientId;
  }

  get clientName(): string {
    return this.client ? displayFullName(this.client.firstName, this.client.lastName) : '';
  }

  /** The client's name, the start chosen in the creation window (A2), and what the draft says after a save. */
  init(draft: NutritionDraftState, overlapGuard: () => boolean | Promise<boolean>): void {
    if (!this.clientId) return;
    this.startDate = this.route.snapshot.queryParamMap.get('startDate') || this.startDate;
    draft.scheduleAnnouncer = (changes, undoId) => this.schedule.announceChanges(changes, this.clientName, undoId);
    draft.overlapGuard = overlapGuard;
    this.clients.getClientById(this.clientId, true).subscribe({
      next: client => (this.client = client),
      error: () => (this.client = null),
    });
  }

  /** A loaded plan: its start, and empty days up to its saved end (older plans could have fewer days than dates). */
  load(plan: MealPlan, days: MealDay[], emptyDay: () => MealDay): void {
    if (!this.clientId) return;
    if (plan.startDate) this.startDate = String(plan.startDate).slice(0, 10);
    const end = plan.endDate ? String(plan.endDate).slice(0, 10) : '';
    const expected = end && end >= this.startDate ? daysBetween(this.startDate, end) + 1 : 0;
    while (days.length < expected) days.push(emptyDay());
    this.refreshDates(days);
  }

  /**
   * Each day's date from the start, in the order of the days. The other fields stay as the builder sets them: the
   * same days as a library plan assigned to the client.
   */
  refreshDates(days: MealDay[]): void {
    if (!this.clientId || !this.startDate) return;
    days.forEach((day, index) => {
      day.date = addDaysIso(this.startDate, index);
      (day as MealDay & { dayNumber?: number }).dayNumber = index + 1;
    });
    this.endDate = days.length ? addDaysIso(this.startDate, days.length - 1) : this.startDate;
  }

  /** The client did something in the plan: its dates no longer move (« Modifier les dates », rule D1). */
  started(days: MealDay[]): boolean {
    return this.active && days.some((day) => mealDayActive(day));
  }

  /**
   * Audit nutrition 2026-12-22 : un jour que le client a déjà suivi (repas notés, ressenti, statut). Le serveur le garde
   * tel quel (ClientDayActivity.keepMealDays) : avant, le coach pouvait le modifier, voyait « Enregistré », et
   * retrouvait l'ancienne version au rechargement. Il est donc en lecture seule, avec un bandeau.
   */
  dayDone(day: MealDay | null | undefined): boolean {
    return this.active && !!day && mealDayActive(day);
  }

  /** Un jour passé (avant aujourd'hui) que le client n'a pas suivi : lecture seule aussi, comme dans le calendrier. */
  dayPast(day: MealDay | null | undefined): boolean {
    return this.active && !!day && !mealDayActive(day) && !!day.date && String(day.date).slice(0, 10) < todayIso();
  }

  /** Déjà suivi ou passé : le jour ne se modifie plus (même règle que `mealDayLocked`). */
  dayLocked(day: MealDay | null | undefined): boolean {
    return !!day && mealDayLocked(this.active, day);
  }

  /** « Jour libre », « Vider le jour »… sur un jour déjà suivi ou passé : refusé, et dit. True quand c'est refusé. */
  refuseDone(day: MealDay | null | undefined): boolean {
    if (!this.dayLocked(day)) return false;
    this.toast.show({ type: 'warning', title: this.translate.instant(this.dayPast(day) ? 'PROGRAM_DAY_PAST_LOCKED' : 'NUTRITION_DAY_LOCKED_TITLE') });
    return true;
  }

  /**
   * Un jour glissé dans la liste sur un autre : les deux jours échangent leur place, comme dans le calendrier. Un jour
   * passé ou déjà suivi par le client ne bouge pas, et on ne lâche rien dessus.
   */
  canSwapDays(days: MealDay[], from: number, to: number): boolean {
    if (from === to || !days[from] || !days[to]) return false;
    if (!mealDayLocked(this.active, days[from]) && !mealDayLocked(this.active, days[to])) return true;
    this.toast.show({
      type: 'warning',
      title: this.translate.instant('NUTRITION_DAY_MOVE_LOCKED_TITLE'),
      message: this.translate.instant('NUTRITION_DAY_MOVE_LOCKED_TEXT'),
    });
    return false;
  }

  /** New dates from « Modifier les dates » (or its « Annuler »): the days follow, the server already has them. */
  moved(start: string, days: MealDay[], draft: NutritionDraftState): void {
    if (!this.clientId) return;
    this.startDate = start;
    this.refreshDates(days);
    draft.savedEnd = this.endDate || null;
  }

  /** What a client plan is saved with, on top of its days (never a library template). */
  planFields(): Partial<MealPlan> & { isMealPlanTemplate: boolean } {
    return {
      client: this.client ?? ({ id: this.clientId } as any),
      startDate: this.startDate,
      endDate: this.endDate,
      isMealPlanTemplate: false,
    };
  }

  /**
   * The day asked by the address (`?day=N`, « Remplir » in the client's « Programmes » tab), if any; else, for a
   * client's plan, its first day that can still change (the past and followed days are read-only).
   */
  requestedDay(days: MealDay[]): MealDay | null {
    const dayNumber = requestedDayNumber(this.route);
    if (dayNumber > 0) return days[dayNumber - 1] || null;
    return this.active ? days.find((day) => !mealDayLocked(true, day)) || null : null;
  }

  /** « Back » of a client plan: where it was opened from, else the client's nutrition tab. False for a library plan. */
  goBack(): boolean {
    if (!this.clientId) return false;
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    if (returnUrl?.startsWith('/')) void this.router.navigateByUrl(returnUrl);
    else void this.router.navigate(['/clients/profil-client', this.clientId], { queryParams: { tab: 'nutrition' } });
    return true;
  }

  /** « Dupliquer » from the read-only banner (A9): a full copy in the library, opened in its library builder. */
  duplicateLocked(planId: string | null | undefined, libraryPath: string): void {
    if (!planId || this.duplicating) return;
    this.duplicating = true;
    this.nutrition.duplicate(planId, true).subscribe({
      next: (copy: any) => {
        this.duplicating = false;
        this.toast.success(this.translate.instant('ASSIGN_FLOW.DUPLICATED'));
        if (copy?.id) void this.router.navigateByUrl(libraryPath + copy.id);
      },
      error: () => {
        this.duplicating = false;
        this.toast.error(this.translate.instant('ASSIGN_FLOW.DUPLICATE_FAILED'));
      },
    });
  }
}
