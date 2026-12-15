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
      { userRoleKey: 'COACH', isHidden: () => false, isLocked: () => false, ...ctx });

  it('is shown to the coach, hidden like the menu entry and when the plan locks the referral', () => {
    expect(shown()).toBeTrue();
    expect(shown({ userRoleKey: 'CLIENT' })).toBeFalse();
    expect(shown({ isHidden: () => true })).toBeFalse();  // program off in YoSales
    expect(shown({ isLocked: () => true })).toBeFalse();  // not in the plan
  });
});

describe('SidebarComponent trial days (SUB-21)', () => {
  const keyOf = (trialDaysLeft: number | null): string =>
    Object.getOwnPropertyDescriptor(SidebarComponent.prototype, 'trialDaysLeftKey')!.get!.call({ trialDaysLeft });

  it('YoSales counts today: 1 is the last day, 0 the end of the trial', () => {
    expect(keyOf(5)).toBe('TRIAL_DAYS_LEFT');
    expect(keyOf(2)).toBe('TRIAL_DAYS_LEFT');
    expect(keyOf(1)).toBe('TRIAL_LAST_DAY');
    expect(keyOf(0)).toBe('COACH_TRIAL_ENDED');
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
