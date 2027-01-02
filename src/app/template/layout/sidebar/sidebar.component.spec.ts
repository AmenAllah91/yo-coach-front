import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { SidebarComponent } from './sidebar.component';
import { ROUTES } from './sidebar-items';
describe('SidebarComponent', () => {
  let component: SidebarComponent;
  let fixture: ComponentFixture<SidebarComponent>;
  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
    imports: [SidebarComponent]
}).compileComponents();
  }));
  beforeEach(() => {
    fixture = TestBed.createComponent(SidebarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });
  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('SidebarComponent referral menu (2026-11-11)', () => {
  const hidden = (path: string, referralProgramAvailable: boolean | null | undefined, noState = false): boolean =>
    SidebarComponent.prototype.isHidden.call(
      { subscriptionState: noState ? null : { referralProgramAvailable } },
      { path } as any);

  it('hides "Referral" only when YoSales says the program is off', () => {
    expect(hidden('/referral', false)).toBeTrue();
    expect(hidden('/referral', true)).toBeFalse();
    expect(hidden('/referral', null)).toBeFalse();      // unknown: shown
    expect(hidden('/referral', undefined, true)).toBeFalse(); // no state yet: shown
    expect(hidden('/clients', false)).toBeFalse();      // the other entries never
  });

  it('hides "Referral" for an account without YoSales customer (404, 2026-12-20)', () => {
    const call = (noSubscription: boolean) => SidebarComponent.prototype.isHidden.call(
      { subscriptionState: null, featureSwitches: { isOff: () => false }, subscriptionStateService: { noSubscription } },
      { path: '/referral' } as any);
    expect(call(true)).toBeTrue();
    expect(call(false)).toBeFalse();
  });

  it('hides "Referral" while the admin turned it off for every coach (2026-12-11)', () => {
    const call = (off: boolean, path = '/referral') => SidebarComponent.prototype.isHidden.call(
      { subscriptionState: { referralProgramAvailable: true }, featureSwitches: { isOff: () => off } }, { path } as any);
    expect(call(true)).toBeTrue();
    expect(call(false)).toBeFalse();
    expect(call(true, '/clients')).toBeFalse();
  });
});

describe('SidebarComponent empty « Business » (2026-12-15)', () => {
  const business = {
    path: '',
    submenu: [{ path: '/grow/contact-form' }, { path: '/websites/create' }, { path: '/websites/leads' }, { path: '/theme' }],
  } as any;
  const hidden = (offCodes: string[], item: any = business): boolean => {
    const ctx: any = { subscriptionState: null, featureSwitches: { isOff: (code: string) => offCodes.includes(code) } };
    ctx.isHidden = SidebarComponent.prototype.isHidden.bind(ctx);
    return ctx.isHidden(item);
  };
  const all = ['feature.website', 'feature.branding', 'feature.contact_form'];

  it('hides the group once the site, the branding and the contact form are off', () => {
    expect(hidden(all)).toBeTrue();
    expect(hidden([])).toBeFalse();
    expect(hidden(['feature.website', 'feature.contact_form'])).toBeFalse(); // branding still on
  });

  it('hides the leads only when the site and the contact form are both off', () => {
    const leads = { path: '/websites/leads' };
    expect(hidden(['feature.website'], leads)).toBeFalse();
    expect(hidden(['feature.contact_form'], leads)).toBeFalse();
    expect(hidden(['feature.website', 'feature.contact_form'], leads)).toBeTrue();
  });
});

describe('SidebarComponent "Refer a coach" card (2026-11-30)', () => {
  const shown = (ctx: Record<string, unknown> = {}): boolean =>
    Object.getOwnPropertyDescriptor(SidebarComponent.prototype, 'showReferralCard')!.get!.call(
      { userRoleKey: 'COACH', trialDaysLeft: null, isHidden: () => false, isLocked: () => false,
        subscriptionStateLoaded: true, featureSwitches: { loaded: () => true }, ...ctx });

  it('is shown to the coach, hidden like the menu entry and when the plan locks the referral', () => {
    expect(shown()).toBeTrue();
    expect(shown({ userRoleKey: 'CLIENT' })).toBeFalse();
    expect(shown({ isHidden: () => true })).toBeFalse();  // program off in YoSales
    expect(shown({ isLocked: () => true })).toBeFalse();  // not in the plan
    expect(shown({ trialDaysLeft: 5 })).toBeFalse();     // during the trial (2026-12-09)
  });

  it('waits for the subscription and the switches before showing (no 1–2 s flash, 2026-12-20)', () => {
    expect(shown({ subscriptionStateLoaded: false })).toBeFalse();
    expect(shown({ featureSwitches: { loaded: () => false } })).toBeFalse();
  });
});

describe('SidebarComponent upgrade card (SUB-21, 2026-12-19)', () => {
  type Usage = { count: number; max: number | null } | null;
  const read = (name: string, trialDaysLeft: number | null, freePlanUsage: Usage = null): any =>
    Object.getOwnPropertyDescriptor(SidebarComponent.prototype, name)!.get!.call({ trialDaysLeft, freePlanUsage });

  it('YoSales counts today: 1 is the last day, 0 the end of the trial', () => {
    expect(read('upgradeValueKey', 5)).toBe('SIDEBAR_TRIAL_DAYS_LEFT');
    expect(read('upgradeValueKey', 2)).toBe('SIDEBAR_TRIAL_DAYS_LEFT');
    expect(read('upgradeValueKey', 1)).toBe('SIDEBAR_TRIAL_LAST_DAY');
    expect(read('upgradeValueKey', 0)).toBe('COACH_TRIAL_ENDED');
    expect(read('upgradeLabelKey', 5)).toBe('FREE_TRIAL');
  });

  it('free plan: « 2 / 3 clients » and a bar; « Abonnement gratuit » alone without a limit', () => {
    expect(read('upgradeLabelKey', null, { count: 2, max: 3 })).toBe('FREE_PLAN_LABEL');
    expect(read('upgradeValueKey', null, { count: 2, max: 3 })).toBe('SIDEBAR_FREE_CLIENTS');
    expect(read('upgradeMeter', null, { count: 2, max: 3 })).toBe(67);
    expect(read('upgradeMeter', null, { count: 5, max: 3 })).toBe(100);
    expect(read('upgradeValueKey', null, { count: 2, max: null })).toBeNull();
    expect(read('upgradeMeter', null, { count: 2, max: null })).toBeNull();
    expect(read('upgradeMeter', 12)).toBeNull(); // no bar during a trial
  });

  it('turns amber at 3 days of trial or less, or with every free client used', () => {
    expect(read('upgradeUrgent', 12)).toBeFalse();
    expect(read('upgradeUrgent', 3)).toBeTrue();
    expect(read('upgradeUrgent', 0)).toBeTrue();
    expect(read('upgradeUrgent', null, { count: 2, max: 3 })).toBeFalse();
    expect(read('upgradeUrgent', null, { count: 3, max: 3 })).toBeTrue();
    expect(read('upgradeUrgent', null, { count: 9, max: null })).toBeFalse();
  });

  it('official launch (2026-12-29): an invited coach counts the days of his offered access', () => {
    const offered = (name: string, offeredDaysLeft: number | null): any =>
      Object.getOwnPropertyDescriptor(SidebarComponent.prototype, name)!.get!.call({ trialDaysLeft: null, freePlanUsage: null, offeredDaysLeft });
    expect(offered('upgradeLabelKey', 12)).toBe('SIDEBAR_OFFERED_ACCESS');
    expect(offered('upgradeValueKey', 12)).toBe('SIDEBAR_TRIAL_DAYS_LEFT');
    expect(offered('upgradeValueKey', 1)).toBe('SIDEBAR_TRIAL_LAST_DAY');
    expect(offered('upgradeValueKey', 0)).toBe('SIDEBAR_OFFERED_ENDED');
    expect(offered('upgradeDaysLeft', 12)).toBe(12);
    expect(offered('upgradeUrgent', 2)).toBeTrue();
    expect(offered('upgradeMeter', 12)).toBeNull();
    expect(offered('upgradeDaysLeft', null)).toBeNull(); // before the launch, or no end: no card
  });
});

describe('SidebarComponent in a team space (TEAM-10)', () => {
  // Granted by the head coach: training, tracking (read), chat and notes; not nutrition.
  const levels: Record<string, string> = { TRAINING: 'EDIT', NUTRITION: 'NONE', TRACKING: 'READ', CHAT: 'EDIT', NOTES: 'EDIT' };
  const open = (item: any): boolean => (SidebarComponent.prototype as any).openInTeam.call(
    { teamSpace: { canRead: (module: string) => levels[module] !== 'NONE' } }, item);
  const coachMenu = () => ROUTES
    .filter((item) => item.roles?.includes('ROLE_COACH'))
    .map((item) => ({ ...item, submenu: item.submenu?.map((sub) => ({ ...sub })) ?? [] }));

  it('offers the granted modules only, and none of the head coach\'s own pages', () => {
    const titles = coachMenu().filter(open).map((item) => item.title);
    expect(titles).toContain('CLIENTS');
    expect(titles).toContain('CHAT');
    expect(titles).toContain('WORKOUT');
    expect(titles).toContain('SIDEBAR_CHECK_INS');
    expect(titles).not.toContain('NUTRITION');
    expect(titles).not.toContain('SIDEBAR_BUSINESS');
    expect(titles).not.toContain('COACH_TEAM_MENU');
  });

  it('keeps a group with the pages that open', () => {
    const workout = coachMenu().find((item) => item.title === 'WORKOUT')!;
    expect(open(workout)).toBeTrue();
    expect(workout.submenu.length).toBeGreaterThan(0);
  });
});

describe('SidebarComponent for an admin account that is also a client (2027-01-01)', () => {
  const menuTitles = (roles: string[]): string[] => {
    const routes = ROUTES.map((item) => ({ ...item, submenu: item.submenu?.map((sub) => ({ ...sub })) ?? [] }));
    return SidebarComponent.prototype.filterSidebarItemsByRoles
      .call(SidebarComponent.prototype, routes, SidebarComponent.menuRoles(roles))
      .map((item: any) => item.title);
  };

  it('drops the client entries for an administrator or a coach, keeps them for a client', () => {
    expect(SidebarComponent.menuRoles(['ROLE_ADMIN', 'ROLE_CLIENT'])).toEqual(['ROLE_ADMIN']);
    expect(SidebarComponent.menuRoles(['ROLE_SUPER_ADMIN', 'ROLE_CLIENT'])).toEqual(['ROLE_SUPER_ADMIN']);
    expect(SidebarComponent.menuRoles(['ROLE_COACH', 'ROLE_CLIENT'])).toEqual(['ROLE_COACH']);
    expect(SidebarComponent.menuRoles(['ROLE_CLIENT'])).toEqual(['ROLE_CLIENT']);
  });

  it('shows the admin menu without « Mon plan », « Séances », « Tâches », « Progrès »', () => {
    const titles = menuTitles(['ROLE_ADMIN', 'ROLE_CLIENT', 'offline_access']);
    expect(titles).toContain('ADMIN_DASHBOARD');
    for (const clientOnly of ['SIDEBAR_GROUP_MY_PLAN', 'SIDEBAR_TODAY', 'WORKOUTS', 'TASKS',
      'SIDEBAR_GROUP_MY_TRACKING', 'SIDEBAR_CLIENT_CHECK_INS', 'SIDEBAR_PROGRESS']) {
      expect(titles).not.toContain(clientOnly);
    }
    expect(menuTitles(['ROLE_CLIENT'])).toContain('SIDEBAR_TODAY');
  });
});

describe('SidebarComponent admin menu in sections (2027-01-02)', () => {
  const menu = (roles: string[]): string[] => {
    const routes = ROUTES.map((item) => ({ ...item, submenu: item.submenu?.map((sub) => ({ ...sub })) ?? [] }));
    const filtered = SidebarComponent.prototype.filterSidebarItemsByRoles
      .call(SidebarComponent.prototype, routes, SidebarComponent.menuRoles(roles));
    // Like initializeSidebar: « Settings » is in the account menu, not in the side menu.
    return SidebarComponent.withoutEmptySections(filtered.filter((item: any) => item.path !== '/configuration'))
      .map((item: any) => item.title);
  };

  it('shows the home first, then the sections, every page once and no drawer', () => {
    expect(menu(['ROLE_ADMIN'])).toEqual([
      'ADMIN_DASHBOARD',
      'ADMIN_MENU_COACHES', 'COACH_MANAGEMENT', 'ADMIN_COACH_INVITES', 'USERS_MANAGEMENT',
      'ADMIN_MENU_TO_HANDLE', 'ADMIN_SUPPORT.MENU', 'ADMIN_CHAT_REPORTS', 'ADMIN_APP_FEEDBACK', 'ADMIN_MENU_EMAILS',
      'ADMIN_MENU_MONEY', 'SUBSCRIPTIONS', 'ADMIN_PAYMENTS', 'BILLING_PLANS',
      'ADMIN_MENU_COMMUNICATE', 'ADMIN_MENU_ANNOUNCEMENTS', 'ADMIN_LAUNCH',
      'ADMIN_MENU_CONTENT', 'SIDEBAR_PROGRAMS', 'SIDEBAR_EXERCISES', 'SIDEBAR_MEAL_PLANS', 'SIDEBAR_FOODS', 'ADMIN_SHOW_ME',
      'ADMIN_MENU_SETTINGS', 'ADMIN_MENU_FEATURES', 'ADMIN_MENU_HISTORY',
    ]);
  });

  it('gives Support and Finance only their pages, under their sections', () => {
    expect(menu(['ROLE_SUPPORT'])).toEqual([
      'ADMIN_MENU_COACHES', 'COACH_MANAGEMENT', 'ADMIN_COACH_INVITES',
      'ADMIN_MENU_TO_HANDLE', 'ADMIN_SUPPORT.MENU', 'ADMIN_CHAT_REPORTS', 'ADMIN_APP_FEEDBACK',
    ]);
    expect(menu(['ROLE_FINANCE'])).toEqual([
      'ADMIN_MENU_COACHES', 'COACH_MANAGEMENT',
      'ADMIN_MENU_MONEY', 'SUBSCRIPTIONS', 'ADMIN_PAYMENTS',
    ]);
  });

  it('keeps the coach menu as it was', () => {
    const titles = menu(['ROLE_COACH']);
    expect(titles.slice(0, 4)).toEqual(['OVERVIEW', 'CLIENTS', 'CALENDAR_CLIENT_MENU', 'CHAT']);
    expect(titles).toContain('WORKOUT');
    expect(titles.filter((title) => title.startsWith('ADMIN'))).toEqual([]);
  });

  it('does not show the library twice to a coach who is also an administrator', () => {
    const titles = menu(['ROLE_COACH', 'ROLE_ADMIN']);
    expect(titles.filter((title) => title === 'SIDEBAR_PROGRAMS')).toEqual([]);
    expect(titles).toContain('WORKOUT');
    expect(titles).toContain('ADMIN_SHOW_ME');
  });

  it('drops a section title with nothing under it', () => {
    const entry = (title: string, groupTitle = false) => ({ title, groupTitle } as any);
    const kept = SidebarComponent.withoutEmptySections(
      [entry('A', true), entry('B', true), entry('b'), entry('C', true)]).map((item) => item.title);
    expect(kept).toEqual(['B', 'b']);
  });
});

describe('SidebarComponent role under the name (2027-01-02)', () => {
  it('says « Support » / « Finance » for those accounts instead of « Client »', () => {
    expect(SidebarComponent.roleLabelKey(['ROLE_SUPPORT', 'offline_access'], false)).toBe('STAFF_SUPPORT');
    expect(SidebarComponent.roleLabelKey(['ROLE_FINANCE'], false)).toBe('STAFF_FINANCE');
  });

  it('keeps the other accounts as they were', () => {
    expect(SidebarComponent.roleLabelKey(['ROLE_COACH', 'ROLE_SUPPORT'], false)).toBe('COACH');
    expect(SidebarComponent.roleLabelKey(['ROLE_ADMIN', 'ROLE_CLIENT'], false)).toBe('ADMIN');
    expect(SidebarComponent.roleLabelKey(['ROLE_CLIENT', 'ROLE_FINANCE'], false)).toBe('CLIENT');
    expect(SidebarComponent.roleLabelKey(['ROLE_CLIENT'], false)).toBe('CLIENT');
    expect(SidebarComponent.roleLabelKey(['ROLE_COACH'], true)).toBe('COACH_TEAM_ROLE_ASSISTANT');
    expect(SidebarComponent.roleLabelKey([], false)).toBe('CLIENT');
  });
});
