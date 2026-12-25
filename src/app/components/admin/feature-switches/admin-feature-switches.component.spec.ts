import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Power } from 'angular-feather/icons';

import { AdminFeatureSwitchesComponent, switchKey } from './admin-feature-switches.component';
import { AdminFeatureSwitch, FeatureSwitchService } from 'app/service/feature-switch.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { ToastService } from 'app/service/toast.service';

const line = (code: AdminFeatureSwitch['code'], over: Partial<AdminFeatureSwitch> = {}): AdminFeatureSwitch => ({
  code,
  parent: code.startsWith('ai.') || code === 'feature.ai_connect' ? 'ai' : null,
  off: false,
  offByParent: false,
  updatedBy: null,
  updatedAt: null,
  ...over,
});

describe('AdminFeatureSwitchesComponent (2026-12-11)', () => {
  let api: jasmine.SpyObj<FeatureSwitchService>;
  let confirm: jasmine.SpyObj<ConfirmDialogService>;

  beforeEach(() => {
    api = jasmine.createSpyObj<FeatureSwitchService>('FeatureSwitchService', ['adminList', 'adminSet', 'refresh']);
    confirm = jasmine.createSpyObj<ConfirmDialogService>('ConfirmDialogService', ['ask']);
    api.adminList.and.returnValue(of([line('ai', { off: true }), line('ai.workout', { offByParent: true }), line('feature.referral')]));
    TestBed.configureTestingModule({
      imports: [AdminFeatureSwitchesComponent, TranslateModule.forRoot(), FeatherModule.pick({ Power })],
      providers: [
        { provide: FeatureSwitchService, useValue: api },
        { provide: ConfirmDialogService, useValue: confirm },
        provideHttpClient(), provideHttpClientTesting(),
        { provide: ToastService, useValue: jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']) },
      ],
    });
  });

  it('names each switch with its own key', () => {
    expect(switchKey('ai')).toBe('FEATURE_SWITCH_AI');
    expect(switchKey('ai.workout')).toBe('FEATURE_SWITCH_AI_WORKOUT');
    expect(switchKey('feature.ai_connect')).toBe('FEATURE_SWITCH_AI_CONNECT');
    expect(switchKey('feature.referral')).toBe('FEATURE_SWITCH_REFERRAL');
    expect(switchKey('feature.video_call')).toBe('FEATURE_SWITCH_VIDEO_CALL');
  });

  it('shows off, off with the switch above, and on', () => {
    const fixture = TestBed.createComponent(AdminFeatureSwitchesComponent);
    fixture.detectChanges();
    const states = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.state')).map((e) => e.className);
    expect(states[0]).toContain('state-off');
    expect(states[1]).toContain('state-parent');
    expect(states[2]).toContain('state-on');
  });

  it('turns a feature off only after the question, then reads the switches again', async () => {
    const fixture = TestBed.createComponent(AdminFeatureSwitchesComponent);
    fixture.detectChanges();
    const referral = fixture.componentInstance.items[2];

    confirm.ask.and.resolveTo(false);
    await fixture.componentInstance.toggle(referral);
    expect(api.adminSet).not.toHaveBeenCalled();

    confirm.ask.and.resolveTo(true);
    api.adminSet.and.returnValue(of([line('feature.referral', { off: true })]));
    await fixture.componentInstance.toggle(referral);
    expect(api.adminSet).toHaveBeenCalledWith('feature.referral', true);
    expect(api.refresh).toHaveBeenCalled();
    expect(fixture.componentInstance.items[0].off).toBeTrue();
  });
});
