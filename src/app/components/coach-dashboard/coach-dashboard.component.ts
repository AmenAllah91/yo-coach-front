import { IfFeatureOnDirective } from '@shared/feature-switch/if-feature-on.directive';
import { TeamSpaceService } from '../../service/team-space.service';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, HostListener, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { WriteActionDirective } from 'app/shared/subscription/write-action.directive';
import { CoachDashboardService } from '../../service/coach-dashboard.service';
import { CoachSettingsService } from '../../service/coach-settings.service';
import { ChatUnreadService } from '../../service/chat-unread.service';
import { CheckinInboxService } from '../../service/checkin-inbox.service';
import {
  ALERT_PAGES,
  DASHBOARD_WIDGETS,
  DashboardAlertType,
  DashboardSummary,
  DashboardTrends,
  DashboardWidgetKey,
  TODO_ALERT_TYPES,
  WidgetStatus,
  alertTextKey,
  alertWidgetKey,
} from '../../models/coach-dashboard.model';
import { AddClientModalComponent } from '../clients/add-client-modal/add-client-modal.component';
import { ChoosePlanTypeModalComponent } from '../nutrition/choose-plan-type-modal/choose-plan-type-modal.component';
import { WidgetStateComponent } from './shared/widget-state.component';
import { AlertDrawerComponent } from './alert-drawer/alert-drawer.component';
import { CheckinsWidgetComponent } from './checkins-widget/checkins-widget.component';
import { MessagesWidgetComponent } from './messages-widget/messages-widget.component';
import { PaymentsWidgetComponent } from './payments-widget/payments-widget.component';
import { RecentActivitiesComponent } from './recent-activities/recent-activities.component';
import { PostCreateAssignComponent } from './post-create-assign/post-create-assign.component';
import { AiProgramProposalsComponent } from './ai-program-proposals/ai-program-proposals.component';
import { JoinRequestsCardComponent } from './join-requests-card/join-requests-card.component';
import { YoMateCardComponent } from '../yomate/yomate-card.component';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { ClientPickerComponent } from './client-picker/client-picker.component';
import { PickerAction } from './client-picker/client-picker.rules';
import { FirstStepsAction, FirstStepsComponent } from './first-steps/first-steps.component';
import { FoundingBadgeComponent } from '@shared/components/founding-badge/founding-badge.component';
import { FoundingWelcomeService } from '@shared/components/founding-welcome/founding-welcome.component';
import { ALERT_ICONS, localeOf, shortDate } from './shared/dashboard-format';
import { SparkPoint, SparklineComponent } from './shared/sparkline.component';
import { ClientPaymentsService, PaymentAccount } from '../../service/client-payments.service';
import { PaymentFormat } from '../payments/payment-format';
import { ALERT_FEATURES, alertTileShown } from './shared/dashboard-features';
import { CoachSubscriptionStateService, FEATURE, featureLocked } from '../../service/coach-subscription-state.service';
import { CoachSubscriptionState } from '../../models/coach-subscription-state.model';

/** Data older than this is read again when the coach comes back to the tab. */
const STALE_AFTER_MS = 60_000;

@Component({
  selector: 'app-coach-dashboard',
  standalone: true,
  imports: [
    IfFeatureOnDirective,
    AiProgramProposalsComponent,
    JoinRequestsCardComponent,
    YoMateCardComponent,
    CommonModule,
    RouterLink,
    TranslateModule,
    FeatherModule,
    WriteActionDirective,
    AddClientModalComponent,
    ChoosePlanTypeModalComponent,
    WidgetStateComponent,
    AlertDrawerComponent,
    CheckinsWidgetComponent,
    MessagesWidgetComponent,
    PaymentsWidgetComponent,
    RecentActivitiesComponent,
    PostCreateAssignComponent,
    ClientPickerComponent,
    FirstStepsComponent,
    FoundingBadgeComponent,
    SparklineComponent,
  ],
  templateUrl: './coach-dashboard.component.html',
  styleUrl: './coach-dashboard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachDashboardComponent implements OnInit {
  /** Team of coaches (TEAM-10). */
  readonly teamSpace = inject(TeamSpaceService);
  readonly featureSwitches = inject(FeatureSwitchService);
  /** 2026-12-18: the small Founding Coach tag under « Hello » (never in a head coach's team space). */
  readonly founding = inject(FoundingWelcomeService).isFoundingCoach;
  /** The « Personnaliser » switches; no « Paiements » in a team space (audit équipe 2026-12-28: never shown there). */
  readonly widgets = this.teamSpace.isTeamSpace() ? DASHBOARD_WIDGETS.filter((widget) => widget !== 'PAYMENTS') : DASHBOARD_WIDGETS;
  /**
   * The « À traiter » tiles. Équipe 2026-12-29: no « Assiduité faible » for an assistant without « Entraînement »
   * (see showAdherence).
   */
  get alertTypes(): DashboardAlertType[] {
    return TODO_ALERT_TYPES.filter((type) => (type !== 'LOW_ADHERENCE' || this.showAdherence)
      && (type !== 'JOIN_REQUESTS' || !this.joinRequestsCardShown));
  }

  /**
   * 2027-01-01: the account owner answers the join requests in their own card, first on the Accueil and never hidden
   * (no more « Demandes d'inscription » tile in « À traiter » nor switch in « Personnaliser »). An assistant keeps the
   * tile, as before.
   */
  get joinRequestsCardShown(): boolean {
    return !this.teamSpace.isTeamSpace();
  }

  /** People waiting for the owner's answer (the card shows them). */
  get joinRequestsWaiting(): number {
    return this.joinRequestsCardShown ? this.alertCount('JOIN_REQUESTS') : 0;
  }
  readonly alertIcons = ALERT_ICONS;

  summary: DashboardSummary | null = null;
  summaryStatus: WidgetStatus = 'loading';
  /** Re-read the self-loading widgets when it changes. */
  refreshKey = 0;
  @ViewChild(FirstStepsComponent) firstSteps?: FirstStepsComponent;
  lang: string | undefined;

  hidden = new Set<string>();
  customizeOpen = false;
  quickActionsOpen = false;
  savingPreferences = false;
  preferencesError = false;

  drawerType: DashboardAlertType | null = null;

  /**
   * The small curves under the figures (Accueil lot A, 2026-12-28): the account owner only (they show money), null
   * while unknown (no curve, the figures stay).
   */
  trends: DashboardTrends | null = null;
  /** Stripe / PayPal of the coach, for « Encaissé ce mois » (null: unknown or not asked). */
  paymentAccount: PaymentAccount | null = null;
  private readonly money: PaymentFormat;

  showAddClientModal = false;
  showChoosePlanTypeModal = false;
  /** « Nouveau › Pour un client »: the client picker is open for this action. */
  pickerAction: PickerAction | null = null;
  /** The picker was opened by the « Premiers pas » guide: real clients only. */
  pickerRealOnly = false;

  private loadedAt = 0;
  private readonly summaryLoads = new Subject<void>();
  private readonly destroyRef = inject(DestroyRef);
  /** Plan features (padlocks on the tiles and in « Nouveau », like in the menu). */
  private readonly subscriptionStates = inject(CoachSubscriptionStateService);
  private readonly payments = inject(ClientPaymentsService);
  private subscriptionState: CoachSubscriptionState | null = null;

  constructor(
    private dashboard: CoachDashboardService,
    private coachSettings: CoachSettingsService,
    private chatUnread: ChatUnreadService,
    private translate: TranslateService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private checkinInbox: CheckinInboxService,
  ) {
    this.money = new PaymentFormat(this.translate);
  }

  ngOnInit(): void {
    this.subscriptionStates.states$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((state) => {
      this.subscriptionState = state;
      this.cdr.markForCheck();
    });
    this.lang = this.translate.currentLang;
    this.translate.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      this.lang = event.lang;
      this.cdr.markForCheck();
    });

    this.summaryLoads
      .pipe(
        switchMap(() =>
          this.dashboard.getSummary().pipe(
            map((summary) => ({ summary, failed: false })),
            catchError(() => of({ summary: null, failed: true })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ summary, failed }) => {
        if (failed || !summary) {
          this.summaryStatus = 'error';
        } else {
          this.summary = summary;
          this.summaryStatus = 'ready';
          if (!this.savingPreferences) this.hidden = new Set(summary.preferences?.hiddenWidgets || []);
          this.loadedAt = Date.now();
        }
        this.cdr.markForCheck();
      });

    // A client sent a check-in: the counts and the check-ins widget follow at once.
    this.checkinInbox.submitted$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.loadSummary();
      this.refreshKey++;
      this.cdr.markForCheck();
    });

    // Quick actions read the "assign after creating" options.
    this.coachSettings.loadConfig(true).subscribe({ error: () => undefined });
    this.loadSummary();
    this.loadTrends();
  }

  // ---- loading

  loadSummary(): void {
    this.summaryStatus = this.summary ? this.summaryStatus : 'loading';
    this.summaryLoads.next();
  }

  refresh(): void {
    this.loadSummary();
    this.loadTrends();
    this.refreshKey++;
    this.chatUnread.refresh();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'visible' && this.loadedAt && Date.now() - this.loadedAt > STALE_AFTER_MS) {
      this.refresh();
    }
  }

  // ---- header

  get todayLabel(): string {
    const label = new Date().toLocaleDateString(localeOf(this.lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  get firstName(): string {
    return this.summary?.coachFirstName || sessionStorage.getItem('firstName') || '';
  }

  // ---- KPIs and "To do"

  get checkInsPending(): number {
    return (this.summary?.checkIns.toReview || 0) + (this.summary?.checkIns.overdue || 0);
  }

  /**
   * Équipe 2026-12-29: adherence counts workouts (done / planned). In a head coach's space, an assistant whose
   * « Entraînement » is « Aucun » does not see it: no figure, no tile (the server sends empty numbers then).
   */
  get showAdherence(): boolean {
    return this.teamSpace.canRead('TRAINING');
  }

  /** Workouts done out of planned, last 7 days; null: nothing planned (never « 0 % » for nothing). */
  get adherenceRate(): number | null {
    const adherence = this.summary?.adherence;
    if (!adherence?.planned) return null;
    return adherence.rate ?? null;
  }

  /** Red under 50 %, orange under 75 %, green from 75 %. */
  get adherenceLevel(): 'low' | 'mid' | 'good' | null {
    const rate = this.adherenceRate;
    if (rate === null) return null;
    return rate < 50 ? 'low' : rate < 75 ? 'mid' : 'good';
  }

  /** Points gained or lost against the 7 days before (null: nothing to compare). */
  get adherenceTrend(): { key: string; points: number } | null {
    const adherence = this.summary?.adherence;
    if (this.adherenceRate === null || adherence?.rate == null || adherence.previousRate == null) return null;
    const points = adherence.rate - adherence.previousRate;
    if (points === 0) return { key: 'CDASH.KPI.TREND_SAME', points: 0 };
    return { key: points > 0 ? 'CDASH.KPI.TREND_UP' : 'CDASH.KPI.TREND_DOWN', points: Math.abs(points) };
  }

  /** Settings › Notifications (2026-12-09): after how many days a client is « inactif » (7 unless chosen). */
  get inactiveDays(): number {
    return this.coachSettings.getInactiveDays();
  }

  /** The texts of « Clients inactifs » name the coach's number of days. */
  alertText(type: DashboardAlertType, part: 'SHORT' | 'HINT'): string {
    return alertTextKey(type, part);
  }

  /** "N clients", "N check-ins", "N requests" or "N prospects" under a "To do" category. */
  countKey(type: DashboardAlertType): string {
    switch (type) {
      case 'CHECK_INS_TO_REVIEW':
        return 'CDASH.N_CHECK_INS';
      case 'JOIN_REQUESTS':
        return 'CDASH.N_REQUESTS';
      case 'NEW_LEADS':
        return 'CDASH.N_LEADS';
      default:
        return 'CDASH.N_CLIENTS';
    }
  }

  alertCount(type: DashboardAlertType): number {
    return this.summary?.alerts?.[type] ?? 0;
  }

  /**
   * The « To do » tiles on screen: not hidden in « Personnaliser », and (2026-12-09) the requests and prospects tiles
   * only when someone is waiting.
   */
  get visibleAlertTypes(): DashboardAlertType[] {
    const shown = this.alertTypes.filter((type) => !this.hidden.has(alertWidgetKey(type)) && alertTileShown(type, this.alertCount(type)));
    // 2026-12-28: the tiles with someone in them first (the usual order otherwise): « À traiter » reads top down.
    return [...shown.filter((type) => this.alertCount(type) > 0), ...shown.filter((type) => this.alertCount(type) === 0)];
  }

  /** Padlock of a tile whose feature the plan does not include (same rule as the menu). */
  alertLocked(type: DashboardAlertType): boolean {
    const feature = ALERT_FEATURES[type];
    return !!feature && featureLocked(this.subscriptionState, feature);
  }

  /** Check-ins are not in the plan: padlock on « Envoyer un check-in » and « Modèle de check-in ». */
  get checkInsLocked(): boolean {
    return featureLocked(this.subscriptionState, FEATURE.CHECKINS);
  }

  get allClear(): boolean {
    return this.summaryStatus === 'ready' && this.joinRequestsWaiting === 0
      && this.visibleAlertTypes.every((type) => this.alertCount(type) === 0);
  }

  isVisible(widget: DashboardWidgetKey): boolean {
    return !this.hidden.has(widget);
  }

  openDrawer(type: DashboardAlertType): void {
    // Requests and prospects are accepted / handled on their own page.
    const page = ALERT_PAGES[type];
    if (page) {
      void this.router.navigate([page.path], { queryParams: page.queryParams });
      return;
    }
    this.drawerType = type;
  }

  closeDrawer(): void {
    this.drawerType = null;
  }

  // ---- third figure and curves (Accueil lot A, 2026-12-28)

  /**
   * The curves and the Stripe / PayPal of the coach, read once with the figures. Never in a head coach's team space (the
   * server refuses: they show money).
   */
  loadTrends(): void {
    if (this.teamSpace.isTeamSpace()) return;
    forkJoin({
      trends: this.dashboard.getTrends().pipe(catchError(() => of(null))),
      account: this.featureSwitches.isOn('feature.client_payments')
        ? this.payments.account().pipe(catchError(() => of(null)))
        : of(null),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ trends, account }) => {
        this.trends = trends;
        this.paymentAccount = account;
        this.cdr.markForCheck();
      });
  }

  /**
   * Third figure: « Encaissé ce mois » when the client payments are on and set up (Stripe or PayPal linked, or money
   * already received); never in a team space.
   */
  get showReceived(): boolean {
    if (this.teamSpace.isTeamSpace() || !this.featureSwitches.isOn('feature.client_payments') || !this.trends) return false;
    const linked = !!this.paymentAccount && (this.paymentAccount.stripeConnected || this.paymentAccount.paypalConnected);
    return linked || this.trends.received.length > 0;
  }

  /** Otherwise « Questionnaires à relire », unless the plan does not include the check-ins. */
  get showToReview(): boolean {
    return !this.showReceived && !this.checkInsLocked;
  }

  /** « 2026-12 » of today (the server's date of the summary, the browser's otherwise). */
  private get currentMonth(): string {
    const today = this.summary?.today;
    if (today) return today.slice(0, 7);
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }

  private previousMonthOf(month: string): string {
    const [year, m] = month.split('-').map(Number);
    const date = new Date(year, m - 2, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  /** The currency of the curve: the one with the most money over the 6 months. */
  get mainCurrency(): string | null {
    const totals = new Map<string, number>();
    for (const row of this.trends?.received || []) totals.set(row.currency, (totals.get(row.currency) || 0) + row.amountMinor);
    let best: string | null = null;
    totals.forEach((total, currency) => {
      if (best === null || total > (totals.get(best) || 0)) best = currency;
    });
    return best;
  }

  /** "450,00 € · 120,00 $" received this month (one amount per currency), '' when nothing yet. */
  get receivedThisMonth(): string {
    const month = this.currentMonth;
    return (this.trends?.received || [])
      .filter((row) => row.month === month)
      .map((row) => this.money.money(row.amount, row.currency))
      .join(' · ');
  }

  /** Last month in the main currency, for the line under the figure ('' when nothing). */
  get receivedLastMonth(): string {
    const currency = this.mainCurrency;
    const month = this.previousMonthOf(this.currentMonth);
    const row = (this.trends?.received || []).find((r) => r.month === month && r.currency === currency);
    return row ? this.money.money(row.amount, row.currency) : '';
  }

  /** 6 months of the main currency, a month without payment at 0. */
  get receivedPoints(): SparkPoint[] {
    const currency = this.mainCurrency;
    if (!currency) return [];
    const months: string[] = [];
    let month = this.currentMonth;
    for (let i = 0; i < 6; i++) {
      months.unshift(month);
      month = this.previousMonthOf(month);
    }
    return months.map((m) => {
      const row = this.trends!.received.find((r) => r.month === m && r.currency === currency);
      const [year, mm] = m.split('-').map(Number);
      const label = new Date(year, mm - 1, 1).toLocaleDateString(localeOf(this.lang), { month: 'long', year: 'numeric' });
      return {
        value: row ? row.amountMinor : 0,
        title: this.translate.instant('CDASH.TREND.MONEY_POINT', {
          month: label,
          amount: this.money.money(row ? row.amount : '0', currency),
        }),
      };
    });
  }

  /** Adherence week by week (8 weeks, the last one ends today). */
  get adherencePoints(): SparkPoint[] {
    return (this.trends?.adherence || []).map((week) => ({
      value: week.rate,
      title: week.rate === null
        ? this.translate.instant('CDASH.TREND.ADHERENCE_NONE', { from: shortDate(week.from, this.lang), to: shortDate(week.to, this.lang) })
        : this.translate.instant('CDASH.TREND.ADHERENCE_POINT', {
            from: shortDate(week.from, this.lang),
            to: shortDate(week.to, this.lang),
            rate: week.rate,
            done: week.done,
            planned: week.planned,
          }),
    }));
  }

  /** Active clients, the weeks recorded so far (12 at most). */
  get clientPoints(): SparkPoint[] {
    return (this.trends?.activeClients || []).map((week) => ({
      value: week.count,
      title: this.translate.instant('CDASH.TREND.CLIENTS_POINT', { date: shortDate(week.weekStart, this.lang), count: week.count }),
    }));
  }

  /** Under « Questionnaires à relire »: how many are late, or that all is read. */
  get toReviewDetail(): { key: string; count: number } {
    const checkIns = this.summary?.checkIns;
    if (checkIns?.overdue) return { key: 'CDASH.KPI.LATE', count: checkIns.overdue };
    return checkIns?.toReview ? { key: 'CDASH.KPI.TO_REVIEW_WAITING', count: checkIns.toReview } : { key: 'CDASH.KPI.TO_REVIEW_NONE', count: 0 };
  }

  openCheckIns(): void {
    const checkIns = this.summary?.checkIns;
    this.openDrawer(checkIns && !checkIns.toReview && checkIns.overdue ? 'CHECK_INS_OVERDUE' : 'CHECK_INS_TO_REVIEW');
  }

  // ---- customize

  toggleCustomize(event: Event): void {
    event.stopPropagation();
    this.customizeOpen = !this.customizeOpen;
    this.quickActionsOpen = false;
    this.preferencesError = false;
  }

  toggleQuickActions(event: Event): void {
    event.stopPropagation();
    this.quickActionsOpen = !this.quickActionsOpen;
    this.customizeOpen = false;
  }

  /** ↑ / ↓ move between the entries of the « Nouveau » menu (Tab still works). */
  onMenuKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const menu = event.currentTarget as HTMLElement;
    const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next = current < 0 ? 0 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }

  @HostListener('document:click')
  closeMenus(): void {
    if (this.customizeOpen || this.quickActionsOpen) {
      this.customizeOpen = false;
      this.quickActionsOpen = false;
      this.cdr.markForCheck();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeMenus();
  }

  toggleWidget(key: string): void {
    const previous = new Set(this.hidden);
    const next = new Set(this.hidden);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.hidden = next;
    this.savingPreferences = true;
    this.preferencesError = false;
    this.dashboard.savePreferences({ hiddenWidgets: [...next] }).subscribe({
      next: () => {
        this.savingPreferences = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.hidden = previous;
        this.savingPreferences = false;
        this.preferencesError = true;
        this.cdr.markForCheck();
      },
    });
  }

  // ---- « Nouveau » menu

  /** « Envoyer un check-in à… », « Assigner un programme à… », … : the client first, then the profile's own window. */
  pickClientFor(action: PickerAction, realOnly = false): void {
    this.quickActionsOpen = false;
    this.pickerRealOnly = realOnly;
    this.pickerAction = action;
  }

  /** « Premiers pas » (2026-12-20): the same windows as « Nouveau », the example client left out of the picker. */
  onFirstStep(action: FirstStepsAction): void {
    switch (action) {
      case 'nutrition-plan': this.addNutritionPlan(); break;
      case 'assign-workout': this.pickClientFor('workout', true); break;
      case 'assign-nutrition': this.pickClientFor('nutrition', true); break;
      case 'checkin': this.pickClientFor('checkin', true); break;
    }
  }

  addClient(): void {
    this.quickActionsOpen = false;
    this.showAddClientModal = true;
  }

  addWorkoutPlan(): void {
    void this.router.navigate(['/workout/create-workout'], {
      queryParams: { returnUrl: '/coach-dashboard', assignAfterCreate: this.coachSettings.getConfig().quickActions.assignAfterWorkout },
    });
  }

  addNutritionPlan(): void {
    this.quickActionsOpen = false;
    this.showChoosePlanTypeModal = true;
  }

  /** « Importer un fichier » of the nutrition chooser: the import window of the « Plans nutrition » page. */
  importNutritionFile(): void {
    this.showChoosePlanTypeModal = false;
    void this.router.navigate(['/nutrition/plans'], { queryParams: { import: '1' } });
  }

  get assignAfterNutrition(): boolean {
    return this.coachSettings.getConfig().quickActions.assignAfterNutrition;
  }

  addCheckIn(): void {
    void this.router.navigate(['/forms/create-form'], {
      queryParams: { returnTo: 'dashboard', assignAfterCreate: this.coachSettings.getConfig().quickActions.assignAfterCheckIn },
    });
  }
}
