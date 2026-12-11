import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { IfFeatureOnDirective } from './if-feature-on.directive';

@Component({
  standalone: true,
  imports: [IfFeatureOnDirective],
  template: `<button *ifFeatureOn="'ai.workout'" class="ai">✨ IA</button><span class="other">Programme</span>`,
})
class HostComponent {}

describe('IfFeatureOnDirective (2026-12-11)', () => {
  it('hides its content while the feature is off, and brings it back', () => {
    const fixture = TestBed.createComponent(HostComponent);
    const switches = TestBed.inject(FeatureSwitchService);
    const el: HTMLElement = fixture.nativeElement;

    fixture.detectChanges();
    expect(el.querySelector('.ai')).not.toBeNull();

    switches.apply(['ai', 'ai.workout']);
    fixture.detectChanges();
    expect(el.querySelector('.ai')).toBeNull();
    expect(el.querySelector('.other')).not.toBeNull();

    switches.apply([]);
    fixture.detectChanges();
    expect(el.querySelector('.ai')).not.toBeNull();
  });
});
