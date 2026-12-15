import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../config/auth.service';
import { CoachInvitesService, InviteCheck } from '../../../service/coach-invites.service';
import { INSTAGRAM_HANDLE, InviteGateComponent, formatInviteBody, inviteCodeBody } from './invite-gate.component';

describe('invite code typing', () => {
  it('keeps the 8 letters and figures, with or without « YO » and dashes', () => {
    expect(inviteCodeBody('yo-7kd3-qf2m')).toBe('7KD3QF2M');
    expect(inviteCodeBody('YO7KD3QF2M')).toBe('7KD3QF2M');
    expect(inviteCodeBody('7kd3 qf2m')).toBe('7KD3QF2M');
    expect(inviteCodeBody('7KD3QF2MXX')).toBe('7KD3QF2M');
    expect(inviteCodeBody(null)).toBe('');
  });

  it('shows XXXX-XXXX', () => {
    expect(formatInviteBody('7KD')).toBe('7KD');
    expect(formatInviteBody('7KD3Q')).toBe('7KD3-Q');
    expect(formatInviteBody('7KD3QF2M')).toBe('7KD3-QF2M');
  });
});

describe('InviteGateComponent (closed door, 2026-12-13)', () => {
  let fixture: ComponentFixture<InviteGateComponent>;
  let component: InviteGateComponent;
  let invites: jasmine.SpyObj<CoachInvitesService>;
  let navigate: jasmine.Spy;

  function create(): HTMLElement {
    fixture = TestBed.createComponent(InviteGateComponent);
    component = fixture.componentInstance;
    component.welcomeDelayMs = 0;
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function type(page: HTMLElement, value: string): void {
    const input = page.querySelector<HTMLInputElement>('#ig-code')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    invites = jasmine.createSpyObj<CoachInvitesService>('CoachInvitesService', ['check']);
    invites.check.and.returnValue(of({ inviteOnly: true, status: 'UNKNOWN' } as InviteCheck));
    await TestBed.configureTestingModule({
      imports: [InviteGateComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: CoachInvitesService, useValue: invites },
        { provide: AuthService, useValue: jasmine.createSpyObj<AuthService>('AuthService', { login: Promise.resolve() }) }
      ]
    }).compileComponents();
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  it('stays closed while YoCoach is on invitation', () => {
    const page = create();
    expect(navigate).not.toHaveBeenCalled();
    expect(page.querySelector('#ig-code')).not.toBeNull();
  });

  it('goes back to the plans when the sign-up is open again', () => {
    invites.check.and.returnValue(of({ inviteOnly: false, status: 'UNKNOWN' } as InviteCheck));
    create();
    expect(navigate).toHaveBeenCalledWith(['/plans-landing'], { replaceUrl: true });
  });

  it('formats the code while typing', () => {
    const page = create();
    type(page, 'yo-7kd3qf2m');
    expect(component.code).toBe('YO-7KD3-QF2M');
    expect(page.querySelector<HTMLInputElement>('#ig-code')!.value).toBe('7KD3-QF2M');
  });

  it('asks for the whole code before checking it', () => {
    const page = create();
    type(page, '7KD3');
    component.submit();
    expect(component.status).toBe('incomplete');
    expect(invites.check).toHaveBeenCalledTimes(1);
  });

  it('opens the sign-up with a valid code', fakeAsync(() => {
    const page = create();
    invites.check.and.returnValue(of({
      inviteOnly: true, status: 'VALID', code: 'YO-7KD3-QF2M', planName: 'Illimité', duration: 'MONTHS', amount: 3
    } as InviteCheck));
    type(page, '7KD3QF2M');
    component.submit();
    fixture.detectChanges();

    expect(invites.check).toHaveBeenCalledWith('YO-7KD3-QF2M', true);
    expect(page.querySelector('.ig-welcome')).not.toBeNull();
    tick(0);
    expect(navigate).toHaveBeenCalledWith(['/register'], { queryParams: { invite: 'YO-7KD3-QF2M' } });
    discardPeriodicTasks();
  }));

  it('moves the hand one notch every second (tick-tock), and stops once the code is valid', fakeAsync(() => {
    const page = create();
    const seal = page.querySelector<HTMLElement>('.ig-seal')!;
    tick(3000);
    expect(seal.style.getPropertyValue('--ig-angle')).toBe('18deg');
    component.status = 'valid';
    tick(2000);
    expect(seal.style.getPropertyValue('--ig-angle')).toBe('18deg');
    fixture.destroy();
  }));

  it('says why a code is refused', () => {
    const page = create();
    type(page, '7KD3QF2M');
    invites.check.and.returnValue(of({ inviteOnly: true, status: 'USED' } as InviteCheck));
    component.submit();
    expect(component.status).toBe('used');

    invites.check.and.returnValue(of({ inviteOnly: true, status: 'CANCELLED' } as InviteCheck));
    component.submit();
    expect(component.status).toBe('cancelled');

    invites.check.and.returnValue(throwError(() => new Error('down')));
    component.submit();
    expect(component.status).toBe('error');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends a coach without a code to Instagram (follow, then « WAVE » in a direct message)', () => {
    fixture = TestBed.createComponent(InviteGateComponent);
    component = fixture.componentInstance;
    component.instagramAccount = 'yocoach.app';
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const link = page.querySelector<HTMLAnchorElement>('.ig-apply__link')!;
    expect(link.getAttribute('href')).toBe('https://ig.me/m/yocoach.app');
    expect(link.target).toBe('_blank');
    expect(page.querySelector('.ig-apply__how')).not.toBeNull();
    fixture.destroy();
  });

  it('hides the « No code? » bar while there is no Instagram account', () => {
    const page = create();
    expect(INSTAGRAM_HANDLE).toBe('');
    expect(page.querySelector('.ig-apply')).toBeNull();
  });

  it('says « 1 month » or « 3 months », never « month(s) »', () => {
    create();
    component.invite = { inviteOnly: true, status: 'VALID', duration: 'MONTHS', amount: 1 } as InviteCheck;
    expect(component.period).toBe('INVITE_GATE_PERIOD_MONTH');
    component.invite = { inviteOnly: true, status: 'VALID', duration: 'MONTHS', amount: 3 } as InviteCheck;
    expect(component.period).toBe('INVITE_GATE_PERIOD_MONTHS');
    component.invite = { inviteOnly: true, status: 'VALID', duration: 'DAYS', amount: 1 } as InviteCheck;
    expect(component.period).toBe('INVITE_GATE_PERIOD_DAY');
    component.invite = { inviteOnly: true, status: 'VALID', duration: 'INDEFINITE' } as InviteCheck;
    expect(component.period).toBe('INVITE_GATE_PERIOD_INDEFINITE');
  });

  it('shows the code on the pass while typing', () => {
    const page = create();
    type(page, '7KD');
    expect(component.passCode).toBe('YO-7KD•-••••');
  });
});
