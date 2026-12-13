import { Directive, DoCheck, EmbeddedViewRef, Input, TemplateRef, ViewContainerRef, inject } from '@angular/core';

import { FeatureSwitchCode, FeatureSwitchService } from 'app/service/feature-switch.service';

/**
 * Feature switches (2026-12-11): shows its content only while the admin has not turned the feature off for every
 * coach. `<ng-container *ifFeatureOn="'ai.workout'">…</ng-container>` (one code is enough: « ai » off turns its
 * codes off too). Checked on each refresh of the page, so a change shows without reloading.
 */
@Directive({ selector: '[ifFeatureOn]', standalone: true })
export class IfFeatureOnDirective implements DoCheck {
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);
  private readonly switches = inject(FeatureSwitchService);
  private code: FeatureSwitchCode | null = null;
  private view: EmbeddedViewRef<unknown> | null = null;

  @Input({ required: true }) set ifFeatureOn(code: FeatureSwitchCode) {
    this.code = code;
    this.update();
  }

  ngDoCheck(): void {
    this.update();
  }

  private update(): void {
    const on = !this.code || this.switches.isOn(this.code);
    if (on && !this.view) {
      this.view = this.container.createEmbeddedView(this.template);
    } else if (!on && this.view) {
      this.container.clear();
      this.view = null;
    }
  }
}
