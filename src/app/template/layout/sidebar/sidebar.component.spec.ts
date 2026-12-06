import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { SidebarComponent } from './sidebar.component';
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
