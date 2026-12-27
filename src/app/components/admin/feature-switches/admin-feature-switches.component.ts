import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';

import {
  AdminFeatureSwitch,
  FeatureSwitchCode,
  FeatureSwitchService,
} from 'app/service/feature-switch.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { ToastService } from 'app/service/toast.service';
import { TranslateService } from '@ngx-translate/core';
import { AiBudgetCardComponent } from './ai-budget-card.component';
import { FenkoCostCardComponent } from './fenko-cost-card.component';

/** i18n key of a switch's name and of what disappears when it is off. */
export function switchKey(code: FeatureSwitchCode): string {
  return 'FEATURE_SWITCH_' + code.replace('feature.', '').replace('.', '_').toUpperCase();
}

/**
 * Admin screen (2026-12-11): turn a feature off for every coach at once (a problem with an AI model, the referral to
 * stop...), then on again. What is off disappears from the coach's pages and apps; the server refuses it.
 */
@Component({
  selector: 'app-admin-feature-switches',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule, AiBudgetCardComponent, FenkoCostCardComponent],
  templateUrl: './admin-feature-switches.component.html',
  styleUrl: './admin-feature-switches.component.scss',
})
export class AdminFeatureSwitchesComponent implements OnInit {
  items: AdminFeatureSwitch[] = [];
  loading = true;
  error = false;
  /** The code being saved (its button waits). */
  saving: FeatureSwitchCode | null = null;

  readonly key = switchKey;

  constructor(
    private api: FeatureSwitchService,
    private confirm: ConfirmDialogService,
    private toast: ToastService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = false;
    this.api.adminList().subscribe({
      next: (list) => {
        this.items = list ?? [];
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.error = true;
      },
    });
  }

  /** The name of the switch above, for « Coupé avec … ». */
  parentName(item: AdminFeatureSwitch): string {
    return item.parent ? this.translate.instant(switchKey(item.parent)) : '';
  }

  async toggle(item: AdminFeatureSwitch): Promise<void> {
    const turnOff = !item.off;
    const name = this.translate.instant(switchKey(item.code));
    const ok = await this.confirm.ask(
      turnOff
        ? {
            title: 'FEATURE_SWITCH_OFF_TITLE',
            text: 'FEATURE_SWITCH_OFF_TEXT',
            params: { name },
            confirm: 'FEATURE_SWITCH_OFF',
            icon: 'power',
          }
        : {
            title: 'FEATURE_SWITCH_ON_TITLE',
            text: 'FEATURE_SWITCH_ON_TEXT',
            params: { name },
            confirm: 'FEATURE_SWITCH_ON',
            icon: 'power',
            tone: 'primary',
          },
    );
    if (!ok) return;
    this.saving = item.code;
    this.api.adminSet(item.code, turnOff).subscribe({
      next: (list) => {
        this.items = list ?? this.items;
        this.saving = null;
        this.api.refresh(); // the admin's own pages follow at once
        this.toast.success(this.translate.instant(turnOff ? 'FEATURE_SWITCH_DONE_OFF' : 'FEATURE_SWITCH_DONE_ON', { name }));
      },
      error: () => {
        this.saving = null;
        this.toast.error(this.translate.instant('FEATURE_SWITCH_SAVE_ERROR'));
      },
    });
  }
}
