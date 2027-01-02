import { Component, OnInit, OnDestroy, Inject, Output, EventEmitter, HostListener, effect, inject, untracked } from '@angular/core';
import { FoundingWelcomeService } from '@shared/components/founding-welcome/founding-welcome.component';
import { CommonModule, DOCUMENT } from '@angular/common';
import { Router, RouterModule, NavigationEnd } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { NgScrollbar } from 'ngx-scrollbar';
import { AuthService } from '@config/auth.service';
import { RouteInfo } from './sidebar.metadata';
import { ROUTES } from './sidebar-items';
import { TeamModule, TeamSpaceService } from '../../../service/team-space.service';
import { teamPageOpen } from '@config/guard/team-space.guard';
import { filter } from 'rxjs/operators';
import { Subject, interval, takeUntil } from 'rxjs';
import { AdminSupportService } from 'app/service/admin-support.service';
import { UsersService } from 'app/service/users.service';
import { ChatService } from 'app/service/chat.service';
import { DocumentService } from 'app/service/document.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { CoachSubscriptionStateService, FEATURE, featureLocked } from 'app/service/coach-subscription-state.service';
import { CoachSubscriptionState, invitedAfterLaunch, isInvitedCoach, offeredDaysLeft } from 'app/models/coach-subscription-state.model';
import { CheckinInboxService } from 'app/service/checkin-inbox.service';
import { NutritionChoiceSettings, pageHiddenBySettings } from 'app/components/nutrition/choose-plan-type-modal/plan-type-choices';
import { SupportService } from 'app/service/support.service';
import { AppFeedbackService } from 'app/service/app-feedback.service';
import { FeatureSwitchCode, FeatureSwitchService } from 'app/service/feature-switch.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';

const DESKTOP_BREAKPOINT = 1024;
const PINNED_STORAGE_KEY = 'sidebarPinned';
const HOVER_OPEN_DELAY_MS = 80;
/** Payment screen (SUB-22). */
export const CHECKOUT_PATH = '/subscription/checkout';
/** Screen showing one invoice and its amount, paid after a confirmation (SUB-36): /billing/pay?invoiceId=... */
export const PAY_INVOICE_PATH = '/billing/pay';
/** Paid branding pages (SUB-27): a lock is shown on them during the trial (decision SUB-03). */
const WEBSITE_PATH = '/websites/create';
/** The coach's check-in templates (menu « Check-ins › Templates »). */
const CHECKINS_PATH = '/forms';
const SUPPORT_DESK_PATH = '/admin/support';

/** The coach's check-in answers (menu « Check-ins › Client answers »): its badge counts the answers to read. */
const CHECKIN_ANSWERS_PATH = '/forms/manage-checkins';
const BRANDING_PATHS = ['/theme', WEBSITE_PATH];
/** Referral page, opened by the card above the account (2026-11-30: no longer in the Business menu). */
const REFERRAL_PATH = '/referral';
/** Plan features (2026-11-11): the menu entries a plan can lock, and their code. */
const PATH_FEATURES: Record<string, string> = {
  [WEBSITE_PATH]: FEATURE.WEBSITE,
  '/theme': FEATURE.BRANDING,
  [CHECKINS_PATH]: FEATURE.CHECKINS,
  [CHECKIN_ANSWERS_PATH]: FEATURE.CHECKINS,
  '/tasks': FEATURE.TASKS,
  '/grow/contact-form': FEATURE.CONTACT_FORM,
  [REFERRAL_PATH]: FEATURE.REFERRAL,
};
/** The leads of the website and of the contact form. */
const LEADS_PATH = '/websites/leads';
/** Feature switches (2026-12-15): the menu entries hidden while the admin turned their feature off. */
const SWITCHED_PATHS: Record<string, FeatureSwitchCode> = {
  [WEBSITE_PATH]: 'feature.website',
  '/theme': 'feature.branding',
  '/grow/contact-form': 'feature.contact_form',
};
/** The administrators: their menu is the « Admin » one, never a client's (2027-01-01). */
const ADMIN_ROLES = ['ROLE_ADMIN', 'ROLE_SUPER_ADMIN'];

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    NgScrollbar,
    FeatherModule,
    TranslateModule,
  ],
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.scss'],
})
export class SidebarComponent implements OnInit, OnDestroy {
  // Desktop: pinned open (true) or collapsed to icons (false).
  // Mobile: off-canvas drawer open (true) or hidden (false).
  isExpanded = true;
  isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT;
  isHovered = false;
  private hoverTimer?: ReturnType<typeof setTimeout>;
  sidebarItems: RouteInfo[] = [];
  listMaxHeight = '100%';
  activeItem: any = null;
  activeSubItem: any = null;
  roles: string[] = [];
  accountMenuOpen = false;
  userPhotoUrl = '';
  userFullName = sessionStorage.getItem('username') || '';
  /** Founding Coach badge under the name (2026-12-18). */
  foundingCoach = false;

  userRoleKey = 'CLIENT';
  /** Days of free trial left, null when the coach is not in a trial (button hidden). */
  trialDaysLeft: number | null = null;
  /** 2026-12-29: days of offered access left for an invited coach after the official launch (null otherwise). */
  offeredDaysLeft: number | null = null;
  /** Free plan (2026-11-10): "2/3 clients" under the upgrade button; null when the coach is not on the free plan. */
  freePlanUsage: { count: number; max: number | null } | null = null;
  readonly checkoutPath = CHECKOUT_PATH;
  /** Client menu: the coach, shown at the bottom (a click opens the chat). Null until known / for the other roles. */
  coach: { name: string; avatar: string } | null = null;
  /**
   * 2026-12-27: a client's menu is in their coach's colors (white, the open page in the coach's color, like the bottom
   * bar of the app), with the coach's logo when there is one. YoCoach's night stays for the coach and the staff.
   */
  clientMenu = false;
  coachLogoUrl: string | null = null;
  brandingLocked = false;
  websiteLocked = false;
  private destroy$ = new Subject<void>();
  @Output() sidebarToggle = new EventEmitter<boolean>();

  private foundingWelcome = inject(FoundingWelcomeService);
  private clientTheme = inject(ClientThemeService);
  /**
   * Équipe 2026-12-29: in a team space, rights read again while the assistant works (TeamRightsWatchService) change the
   * menu at once, and a name changed in « Mon compte » shows at the bottom of the menu without reloading.
   */
  private readonly teamWatch = effect(() => {
    this.teamSpace.me();
    const name = this.teamSpace.accountName();
    untracked(() => {
      if (name) this.userFullName = name;
      if (this.roles.length && this.teamSpace.isTeamSpace()) void this.initializeSidebar();
    });
  });

  constructor(
    @Inject(DOCUMENT) private document: Document,
    private authService: AuthService,
    private router: Router,
    private usersService: UsersService,
    private documentService: DocumentService,
    private coachSettingsService: CoachSettingsService,
    private subscriptionStateService: CoachSubscriptionStateService,
    private chatService: ChatService,
    private checkinInbox: CheckinInboxService,
    private teamSpace: TeamSpaceService,
  ) {}

  async ngOnInit() {
    this.setExpanded(this.isDesktop && this.readPinnedPreference());
    this.roles = await this.authService.extractRoles();
    this.userRoleKey = SidebarComponent.roleLabelKey(this.roles, this.teamSpace.isTeamSpace());

    this.initializeSidebar();
    if (this.roles.includes('ROLE_COACH')) {
      this.coachSettingsService.configChanges$
        .pipe(takeUntil(this.destroy$))
        .subscribe((config) => (this.nutritionSettings = config?.nutrition ?? null));
      this.loadSubscriptionState();
      if (!this.inTeamSpace || this.teamSpace.canRead('TRACKING')) this.followCheckinBadge();
      if (!this.inTeamSpace) this.coachSettingsService.configChanges$
        .pipe(takeUntil(this.destroy$))
        .subscribe((config) => {
          if (config.publicProfile?.photoUrl) {
            this.setStoredPhoto(config.publicProfile.photoUrl);
          }
        });
    }
    if (['ROLE_ADMIN', 'ROLE_SUPER_ADMIN', 'ROLE_SUPPORT'].some((role) => this.roles.includes(role))) this.followSupportBadge();
    if (this.userRoleKey === 'CLIENT') this.loadCoach();
    this.clientMenu = SidebarComponent.menuRoles(this.roles).includes('ROLE_CLIENT') && !this.inTeamSpace;
    if (this.clientMenu) {
      this.clientTheme.ensureLoaded();
      this.clientTheme.theme$
        .pipe(takeUntil(this.destroy$))
        .subscribe((theme) => (this.coachLogoUrl = theme?.mobileLogoUrl?.trim() || null));
    }
    await this.loadAccountSummary();

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntil(this.destroy$),
      )
      .subscribe(() => {
        this.syncActiveState();
        if (this.roles.includes('ROLE_COACH')) this.checkinInbox.refresh();
      });
  }

  /**
   * « Client answers 4 »: the answers waiting for the coach, kept in step with the check-ins page. The « Check-ins »
   * group shows the same number while it is closed.
   */
  private followCheckinBadge(): void {
    this.checkinInbox.counts$.pipe(takeUntil(this.destroy$)).subscribe((counts) => {
      const group = this.sidebarItems.find((item) => item.submenu?.some((s) => s.path === CHECKIN_ANSWERS_PATH));
      const entry = group?.submenu.find((s) => s.path === CHECKIN_ANSWERS_PATH);
      if (!group || !entry) return;
      const n = counts?.toReview ?? 0;
      entry.badge = n > 0 ? (n > 99 ? '99+' : String(n)) : '';
      group.badge = entry.badge;
    });
    this.checkinInbox.refresh(true);
  }

  /**
   * Admin › Support (2027-01-02): the requests nobody took yet. Read every minute (the Support page itself follows
   * them live); the page's own changes come at once through the same counts.
   */
  private readonly adminSupport = inject(AdminSupportService);

  private followSupportBadge(): void {
    this.adminSupport.counts$.pipe(takeUntil(this.destroy$)).subscribe((counts) => {
      const entry = this.sidebarItems.find((item) => item.path === SUPPORT_DESK_PATH);
      if (!entry) return;
      const n = counts?.waiting ?? 0;
      entry.badge = n > 0 ? (n > 99 ? '99+' : String(n)) : '';
    });
    this.adminSupport.refreshCounts();
    interval(60_000).pipe(takeUntil(this.destroy$)).subscribe(() => this.adminSupport.refreshCounts());
  }

  /** The client's coach: the one-to-one conversation of the chat (a client has a single coach). */
  private loadCoach(): void {
    this.chatService.getConversations(0, 10)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (page) => {
          const conversation = (page?.content || []).find((conv) => !conv.isGroup);
          const name = conversation?.name?.trim();
          const avatar = String(conversation?.avatar || '').trim();
          this.coach = name ? { name, avatar: /^https?:\/\//.test(avatar) ? avatar : '' } : null;
        },
        error: () => (this.coach = null),
      });
  }

  get coachInitials(): string {
    const parts = (this.coach?.name || '').split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('') || 'C';
  }

  onCoachPhotoError(): void {
    if (this.coach) this.coach = { ...this.coach, avatar: '' };
  }

  openCoachChat(): void {
    void this.router.navigate(['/chat']);
    if (window.innerWidth < DESKTOP_BREAKPOINT) this.closeSidebar();
  }

  private loadSubscriptionState(): void {
    // Follows every refresh (after a payment the button and the locks go away at once).
    this.subscriptionStateService.getState().subscribe();
    this.subscriptionStateService
      .states$
      .pipe(takeUntil(this.destroy$))
      .subscribe((state) => {
        // 2026-12-20: an invited coach never sees the upgrade card (no plan, no price while the invitation runs).
        const invited = isInvitedCoach(state);
        this.trialDaysLeft =
          !invited && state?.status === 'TRIAL' && state.trialDaysLeft != null ? Math.max(0, state.trialDaysLeft) : null;
        // After the official launch the invited coach sees, like a trial, the days of offered access left.
        this.offeredDaysLeft = invitedAfterLaunch(state) ? offeredDaysLeft(state) : null;
        this.freePlanUsage = !invited && state?.freePlan
          ? { count: state.activeClients ?? 0, max: state.maxActiveClients ?? null }
          : null;
        this.brandingLocked = featureLocked(state, 'theme');
        this.websiteLocked = featureLocked(state, 'website');
        this.subscriptionState = state;
        this.subscriptionStateLoaded = true;
      });
  }

  /** IA-23: the site and the app colors are locked separately (yes / no of the plan). */
  isBrandingLocked(item: RouteInfo): boolean {
    if (!BRANDING_PATHS.includes(item.path)) return false;
    return item.path === WEBSITE_PATH ? this.websiteLocked : this.brandingLocked;
  }

  /**
   * Pro preview (2026-12-20): the website and the branding say the plan that puts them online (« Pro ») instead of a
   * padlock; the coach opens them, builds and sees the result.
   */
  isProBadge(item: RouteInfo): boolean {
    return this.isBrandingLocked(item);
  }

  /** Last subscription state read (plan features of the menu). */
  private subscriptionState: CoachSubscriptionState | null = null;
  /** 2026-12-20: the referral card waits for the first answer (it showed 1–2 s, then left during a trial). */
  private subscriptionStateLoaded = false;

  /** Plan features (2026-11-11): padlock on a menu entry whose feature the plan does not include. */
  isLocked(item: RouteInfo): boolean {
    if (BRANDING_PATHS.includes(item.path)) return this.isBrandingLocked(item);
    const code = PATH_FEATURES[item.path];
    return !!code && featureLocked(this.subscriptionState, code);
  }

  /**
   * 2026-11-11: the "Referral" entry is hidden while the referral program is off in YoSales (false). Unknown (no state,
   * older server) = shown; the referral page then says when the program is unavailable.
   */
  isHidden(item: RouteInfo): boolean {
    // 2026-12-15: a group whose entries are all hidden goes too (« Business » once the site, the branding and the
    // contact form are turned off).
    if (!item.path && item.submenu?.length) return item.submenu.every((sub) => this.isHidden(sub));
    // The leads come from the website and the contact form: hidden once both are turned off.
    if (item.path === LEADS_PATH) {
      return this.featureSwitches?.isOff('feature.website') === true
        && this.featureSwitches?.isOff('feature.contact_form') === true;
    }
    if (pageHiddenBySettings(item.path, this.nutritionSettings)) return true;
    // Feature switches (2026-12-15): the website, the branding and the contact form the admin turned off.
    const switchCode = item.path ? SWITCHED_PATHS[item.path] : undefined;
    if (switchCode && this.featureSwitches?.isOff(switchCode) === true) return true;
    // Feature switches (2026-12-11): also hidden while the admin turned the referral off for every coach.
    // 2026-12-20: also hidden for an account without YoSales customer (404): its referral page cannot load.
    return item.path === REFERRAL_PATH
      && (this.subscriptionState?.referralProgramAvailable === false || this.featureSwitches?.isOff('feature.referral') === true
        || this.subscriptionStateService?.noSubscription === true);
  }

  private readonly featureSwitches = inject(FeatureSwitchService);

  /** The coach's nutrition settings: « Repas » and « Remplacements » leave the menu when « Plan complet » is off. */
  private nutritionSettings: NutritionChoiceSettings | null = null;

  readonly referralPath = REFERRAL_PATH;

  /**
   * 2026-11-30: "Refer a coach" card above the account, for the coach only. Hidden like the menu entry (program off)
   * and when the plan does not include the referral. Trial prompts (2026-12-09): hidden during the free trial, where
   * the « Passer à un abonnement payant » card is enough.
   */
  get showReferralCard(): boolean {
    const item = { path: REFERRAL_PATH } as RouteInfo;
    return this.userRoleKey === 'COACH' && this.subscriptionStateLoaded && this.featureSwitches.loaded()
      && this.trialDaysLeft === null && !this.isHidden(item) && !this.isLocked(item);
  }

  /**
   * « Montre-moi » (2026-12-28): a group of the menu carries the markers of its pages, so a guide frames the group while
   * it is folded, then the page once it is open.
   */
  menuGroupGuide(item: RouteInfo): string {
    return (item.submenu ?? []).filter((sub) => sub.path).map((sub) => `menu-group:${sub.path}`).join(' ');
  }

  /** Tooltip of the padlock: "paid feature" for the branding, "not in your plan" for the others. */
  lockLabel(item: RouteInfo): string {
    return BRANDING_PATHS.includes(item.path) ? 'BRANDING_PAID_FEATURE' : 'PLAN_FEATURE_LOCKED';
  }

  /** Upgrade card (2026-12-19): the small line, « Essai gratuit » or « Abonnement gratuit ». */
  get upgradeLabelKey(): string {
    if (this.trialDaysLeft == null && this.offeredDaysLeft != null) return 'SIDEBAR_OFFERED_ACCESS';
    return this.trialDaysLeft !== null ? 'FREE_TRIAL' : 'FREE_PLAN_LABEL';
  }

  /** The days counted by the card: the trial, or the offered access after the launch. */
  get upgradeDaysLeft(): number | null {
    return SidebarComponent.daysLeft(this);
  }

  private static daysLeft(card: { trialDaysLeft?: number | null; offeredDaysLeft?: number | null }): number | null {
    return card.trialDaysLeft ?? card.offeredDaysLeft ?? null;
  }

  /**
   * Upgrade card: the big line. YoSales counts today: 1 = today is the last day, 0 = the trial is over. Free plan:
   * « 2 / 3 clients »; null without a limit (the card then shows « Abonnement gratuit » alone).
   */
  get upgradeValueKey(): string | null {
    const days = SidebarComponent.daysLeft(this);
    if (days !== null) {
      if (days === 0) return this.trialDaysLeft != null ? 'COACH_TRIAL_ENDED' : 'SIDEBAR_OFFERED_ENDED';
      return days === 1 ? 'SIDEBAR_TRIAL_LAST_DAY' : 'SIDEBAR_TRIAL_DAYS_LEFT';
    }
    return this.freePlanUsage?.max != null ? 'SIDEBAR_FREE_CLIENTS' : null;
  }

  /** Upgrade card: share of the free plan's clients used (0–100), null during a trial or without a limit. */
  get upgradeMeter(): number | null {
    const usage = SidebarComponent.daysLeft(this) === null ? this.freePlanUsage : null;
    if (!usage || usage.max == null || usage.max <= 0) return null;
    return Math.min(100, Math.round((usage.count / usage.max) * 100));
  }

  /** Upgrade card in amber: 3 days of trial or less, or every client of the free plan used. */
  get upgradeUrgent(): boolean {
    const days = SidebarComponent.daysLeft(this);
    if (days !== null) return days <= 3;
    const usage = this.freePlanUsage;
    return !!usage && usage.max != null && usage.count >= usage.max;
  }

  onUpgradeClick(): void {
    // The mobile drawer closes like after any menu link.
    if (!this.isDesktop) this.setExpanded(false);
  }

  ngOnDestroy(): void {
    clearTimeout(this.hoverTimer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  private syncActiveState(): void {
    const currentUrl = this.router.url.split('?')[0].split('#')[0];

    const normalizePath = (path: string): string =>
      path.startsWith('/') ? path : '/' + path;

    let matchedItem: RouteInfo | null = null;
    let matchedSub: RouteInfo | null = null;

    for (const item of this.sidebarItems) {
      if (item.submenu?.length) {
        // The most precise link wins: /forms/manage-checkins is not the /forms templates page.
        const sub = item.submenu
          .filter((s) => {
            if (!s.path) return false;
            return [s.path, ...(s.activeOn || [])]
              .map(normalizePath)
              .some((normalized) => currentUrl === normalized || currentUrl.startsWith(normalized + '/'));
          })
          .sort((a, b) => normalizePath(b.path).length - normalizePath(a.path).length)[0];
        if (sub) {
          matchedItem = item;
          matchedSub = sub;
          break;
        }
      } else {
        if (!item.path) continue;
        const paths = [item.path, ...(item.activeOn || [])].map(normalizePath);
        if (paths.some((normalized) => currentUrl === normalized || currentUrl.startsWith(normalized + '/'))) {
          matchedItem = item;
          break;
        }
      }
    }

    for (const item of this.sidebarItems) {
      item.isActive = item === matchedItem && !matchedSub;
      if (item.submenu?.length) {
        const subActive = matchedSub && item === matchedItem;
        item.isExpanded = !!subActive;
        item.submenu.forEach((s) => (s.isActive = subActive && s === matchedSub));
      }
    }

    this.activeItem = matchedItem;
    this.activeSubItem = matchedSub;
  }

  /**
   * The role under the account's name. Team of coaches (TEAM-10): in a head coach's space the account works as his
   * assistant. 2027-01-02: a Support or Finance account (no coach, admin nor client role) read « Client » and loaded a
   * coach it does not have; it reads « Support » / « Finance » now.
   */
  static roleLabelKey(roles: string[], teamSpace: boolean): string {
    if (teamSpace) return 'COACH_TEAM_ROLE_ASSISTANT';
    if (roles.includes('ROLE_COACH')) return 'COACH';
    if (roles.some((role) => ADMIN_ROLES.includes(role))) return 'ADMIN';
    if (roles.includes('ROLE_CLIENT')) return 'CLIENT';
    if (roles.includes('ROLE_SUPPORT')) return 'STAFF_SUPPORT';
    if (roles.includes('ROLE_FINANCE')) return 'STAFF_FINANCE';
    return 'CLIENT';
  }

  /**
   * Some coach and admin accounts also carry ROLE_CLIENT. A coach, or an administrator (2027-01-01: the admin saw
   * « Mon plan », « Séances », « Tâches »… and the client's white menu), takes precedence, like the home page does.
   */
  static menuRoles(roles: string[]): string[] {
    const ownMenu = roles.includes('ROLE_COACH') || roles.some((role) => ADMIN_ROLES.includes(role));
    return ownMenu ? roles.filter((role) => role !== 'ROLE_CLIENT') : roles;
  }

  async initializeSidebar() {
    const effectiveRoles = SidebarComponent.menuRoles(this.roles);

    // Work on fresh objects because role filtering also filters submenus.
    // Mutating the shared ROUTES constant can leak one user's menu into a
    // later session in the same browser.
    const routes = ROUTES.map((item) => ({
      ...item,
      submenu: item.submenu?.map((subItem) => ({ ...subItem })) || [],
    }));

    // Team of coaches (TEAM-10): in a head coach's space, his own pages and the closed modules are not offered.
    const teamSpace = this.teamSpace.isTeamSpace();
    this.sidebarItems = SidebarComponent.withoutEmptySections(this.filterSidebarItemsByRoles(routes, effectiveRoles)
      .filter((item) => item.path !== '/configuration')
      .filter((item) => !teamSpace || this.openInTeam(item)));
    this.syncActiveState();
  }

  /**
   * A section title with no entry under it goes too (2027-01-02: a section of the admin menu whose pages are all closed
   * to this account).
   */
  static withoutEmptySections(items: RouteInfo[]): RouteInfo[] {
    return items.filter((item, index) => {
      if (!item.groupTitle) return true;
      const next = items[index + 1];
      return !!next && !next.groupTitle;
    });
  }

  /** Team space: the page opens (same rules as the page guard); a group keeps its open pages, or goes. */
  private openInTeam(item: RouteInfo): boolean {
    const canRead = (module: TeamModule) => this.teamSpace.canRead(module);
    if (item.ownerOnly || (item.module && !canRead(item.module))) return false;
    if (item.submenu?.length) {
      item.submenu = item.submenu.filter((sub) => !sub.path || teamPageOpen(sub.path, canRead));
      return item.submenu.length > 0;
    }
    return !item.path || teamPageOpen(item.path, canRead);
  }

  get inTeamSpace(): boolean {
    return this.teamSpace.isTeamSpace();
  }

  filterSidebarItemsByRoles(
    items: RouteInfo[],
    userRoles: string[]
  ): RouteInfo[] {
    return items.filter((item) => {
      if (item.hideForRoles?.some((role) => userRoles.includes(role))) return false;
      if (!item.roles || item.roles.some((role) => userRoles.includes(role))) {
        if (item.submenu?.length) {
          item.submenu = this.filterSidebarItemsByRoles(
            item.submenu,
            userRoles
          );
        }
        return true;
      }
      return false;
    });
  }

  get isCollapsed(): boolean {
    return this.isDesktop && !this.isExpanded;
  }

  get isHoverOpen(): boolean {
    return this.isCollapsed && this.isHovered;
  }

  toggleSidebar() {
    this.setExpanded(!this.isExpanded);
    if (this.isDesktop) {
      this.writePinnedPreference(this.isExpanded);
      // After a manual collapse, stay compact until the pointer leaves and re-enters.
      this.clearHover();
    }
  }

  onSidebarMouseEnter(): void {
    if (!this.isCollapsed) return;
    clearTimeout(this.hoverTimer);
    this.hoverTimer = setTimeout(() => (this.isHovered = true), HOVER_OPEN_DELAY_MS);
  }

  onSidebarMouseLeave(): void {
    this.clearHover();
    if (this.isCollapsed) this.accountMenuOpen = false;
  }

  hasActiveChild(item: RouteInfo): boolean {
    return !!item.submenu?.some((subItem) => subItem.isActive);
  }

  private clearHover(): void {
    clearTimeout(this.hoverTimer);
    this.isHovered = false;
  }

  private readPinnedPreference(): boolean {
    try {
      return localStorage.getItem(PINNED_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  }

  private writePinnedPreference(pinned: boolean): void {
    try {
      localStorage.setItem(PINNED_STORAGE_KEY, String(pinned));
    } catch {}
  }

  closeSidebar() {
    this.setExpanded(false);
  }

  private setExpanded(isExpanded: boolean, emit = true) {
    this.isExpanded = isExpanded;
    if (emit) {
      this.sidebarToggle.emit(this.isExpanded);
    }
  }

  toggleSubmenu(event: Event, item: any): void {
    event.preventDefault();
    if (this.activeItem && this.activeItem !== item) {
      this.activeItem.isActive = false;
      if (window.innerWidth < 1024) this.activeItem.isExpanded = false;
      if (this.activeSubItem) this.activeSubItem.isActive = false;
    }
    if (!item.submenu?.length && window.innerWidth < 1024) this.toggleSidebar();
    item.isActive = true;
    item.isExpanded = !item.isExpanded;
    this.activeItem = item;
  }
  activateSubmenu(parentItem: any, subItem: any) {
    if (window.innerWidth < 1024) this.toggleSidebar();
    if (this.activeSubItem && this.activeSubItem !== subItem) {
      this.activeSubItem.isActive = false;
    }
    subItem.isActive = true;
    this.activeSubItem = subItem;
    this.activeItem.isActive = false;
    parentItem.isActive = false;
  }

  trackByItem(index: number, item: RouteInfo) {
    // Group titles and parent menus have no path: their title keeps them apart.
    return item.path || item.title;
  }

  toggleAccountMenu(event: Event): void {
    event.stopPropagation();
    this.accountMenuOpen = !this.accountMenuOpen;
  }

  /** « Contacter le support » (2026-12-09): the same e-mail as the phone app's settings. Coaches only. */
  private readonly support = inject(SupportService);

  private readonly appFeedback = inject(AppFeedbackService);

  openFeedback(): void {
    this.accountMenuOpen = false;
    this.appFeedback.open();
  }

  openSupport(): void {
    this.accountMenuOpen = false;
    this.support.open();
  }

  get showSupport(): boolean {
    return this.roles.includes('ROLE_COACH');
  }

  /** « Team » (2026-12-11, moved from the side menu): any coach account, never in a head coach's space. */
  get showTeam(): boolean {
    return this.roles.includes('ROLE_COACH') && !this.inTeamSpace;
  }

  /** « Payments » (2026-12-15, moved from « Business »): the coach's own payment accounts, never in a team space. */
  get showPayments(): boolean {
    return this.showTeam && this.featureSwitches.isOn('feature.client_payments'); // admin switch (2026-12-24)
  }

  openPayments(): void {
    this.accountMenuOpen = false;
    void this.router.navigate(['/payments']);
    if (window.innerWidth < 1024) this.closeSidebar();
  }

  openTeam(): void {
    this.accountMenuOpen = false;
    void this.router.navigate(['/team']);
    if (window.innerWidth < 1024) this.closeSidebar();
  }

  openSettings(): void {
    this.accountMenuOpen = false;
    void this.router.navigate(['/configuration']);
    if (window.innerWidth < 1024) this.closeSidebar();
  }

  /** « Mon compte » of an assistant in a head coach's space (audit équipe 2026-12-28). */
  openMyAccount(): void {
    this.accountMenuOpen = false;
    void this.router.navigate(['/my-account']);
    if (window.innerWidth < 1024) this.closeSidebar();
  }

  logout(): void {
    this.accountMenuOpen = false;
    this.authService.logout();
  }

  get userInitials(): string {
    const parts = this.userFullName.trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('') || 'U';
  }

  onUserPhotoError(): void {
    this.userPhotoUrl = '';
  }

  private async loadAccountSummary(): Promise<void> {
    const details = await this.authService.getCurrentUserDetails();
    const userId = details?.id || sessionStorage.getItem('userId');

    this.userFullName = [details?.firstName, details?.lastName]
      .filter(Boolean)
      .join(' ') || details?.username || this.userFullName || 'User';

    // Team of coaches (TEAM-10): the names come from the account's token; the profile and photo read here would be
    // the head coach's (his settings) or refused (the account is not one of his clients).
    if (this.inTeamSpace) return;

    if (!userId) return;

    this.usersService.getUserById(userId, true)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (user) => {
          this.userFullName = [user.firstName, user.lastName]
            .filter(Boolean)
            .join(' ') || user.login || this.userFullName;
          this.foundingCoach = !!user.foundingCoach && this.roles.includes('ROLE_COACH');
          this.foundingWelcome.isFoundingCoach.set(this.foundingCoach);
          // 2026-12-18: « Welcome, Founding Coach », once (after the sign-up, or when an admin gave the badge).
          if (this.foundingCoach) this.foundingWelcome.showIfPending(user);

          this.loadCorrectProfilePhoto(userId);
        },
        error: () => this.loadCorrectProfilePhoto(userId),
      });
  }

  private loadCorrectProfilePhoto(userId: string): void {
    if (this.roles.includes('ROLE_COACH')) {
      this.coachSettingsService.loadConfig(true)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (config) => this.setStoredPhoto(config.publicProfile?.photoUrl),
          error: () => this.userPhotoUrl = '',
        });
      return;
    }

    this.documentService.getPhoto(userId, 'user-profile-photos', true)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (url: string) => {
          const photo = String(url || '').trim();
          this.userPhotoUrl = photo && photo.toLowerCase() !== 'not found' ? photo : '';
        },
        error: () => this.userPhotoUrl = '',
      });
  }

  private setStoredPhoto(storedUrl: string | null | undefined): void {
    const photo = String(storedUrl || '').trim();
    if (!photo || photo.toLowerCase() === 'not found') {
      this.userPhotoUrl = '';
      return;
    }

    this.documentService.refreshStoredFileUrl(photo)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (url) => this.userPhotoUrl = url,
        error: () => this.userPhotoUrl = photo,
      });
  }

  @HostListener('document:click')
  closeAccountMenu(): void {
    this.accountMenuOpen = false;
  }

  @HostListener('window:resize')
  onWindowResize() {
    const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT;
    if (isDesktop === this.isDesktop) return;

    // Only reset when crossing the breakpoint so a manual desktop collapse survives resizes.
    this.isDesktop = isDesktop;
    this.clearHover();
    this.setExpanded(isDesktop && this.readPinnedPreference());
  }
}
