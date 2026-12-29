import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { FoundingBadgeComponent } from '@shared/components/founding-badge/founding-badge.component';
import { ToastService } from 'app/service/toast.service';
import {
  LaunchEndMode,
  LaunchException,
  LaunchInvitedCoach,
  LaunchPlanRequest,
  LaunchView,
  PlatformLaunchService,
  launchTarget,
} from 'app/service/platform-launch.service';
import { goBackInApp } from '../../../service/back-navigation.service';

/** The choice of one coach: follow the rule, keep his own date, or another last day. */
type CoachChoice = { mode: 'RULE' | 'KEEP' | 'DATE'; lastDay: string };

/** Days between two yyyy-MM-dd dates. */
function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/**
 * Admin › Lancement officiel (2026-12-29): the day YoCoach is officially launched. The admin chooses the day, what
 * happens to the invited coaches' offered access (the same last day for all, or each his own, with exceptions coach by
 * coach) and whether the sign-up and the showcase site open. The server does it all on that day; each coach then sees
 * the celebration window once, which the admin can look at here first.
 */
@Component({
  selector: 'app-admin-launch',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule, RouterLink, FoundingBadgeComponent],
  templateUrl: './admin-launch.component.html',
  styleUrl: './admin-launch.component.scss',
})
export class AdminLaunchComponent implements OnInit {
  private api = inject(PlatformLaunchService);
  private confirm = inject(ConfirmDialogService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);

  view: LaunchView | null = null;
  loading = true;
  error = false;
  saving = false;
  formError = '';

  launchDate = '';
  endMode: LaunchEndMode = 'SAME_DATE';
  invitedLastDay = '';
  openSignup = true;
  openSite = true;
  choices: Record<string, CoachChoice> = {};

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = false;
    this.api.view().subscribe({
      next: (view) => this.show(view),
      error: () => {
        this.loading = false;
        this.error = true;
      },
    });
  }

  private show(view: LaunchView): void {
    this.view = view;
    this.loading = false;
    const plan = view.plan;
    const today = view.today;
    this.launchDate = plan?.launchDate ?? addDays(today, 7);
    this.endMode = plan?.endMode ?? 'SAME_DATE';
    // 15 days with the offered access after the launch, the launch day included.
    this.invitedLastDay = plan?.invitedLastDay ?? addDays(this.launchDate, 14);
    this.openSignup = plan ? plan.openSignup : true;
    this.openSite = plan ? plan.openSite : true;
    this.choices = {};
    for (const row of view.invited) {
      const e = plan?.exceptions?.find((x) => x.userId === row.userId);
      this.choices[row.userId] = e
        ? { mode: e.mode, lastDay: e.lastDay ?? this.invitedLastDay }
        : { mode: 'RULE', lastDay: this.invitedLastDay };
    }
  }

  back(): void {
    goBackInApp('/');
  }

  get status(): 'NONE' | 'PLANNED' | 'RUNNING' | 'DONE' {
    return this.view?.plan?.status ?? 'NONE';
  }

  get editable(): boolean {
    return this.status === 'NONE' || this.status === 'PLANNED';
  }

  get invited(): LaunchInvitedCoach[] {
    return this.view?.invited ?? [];
  }

  get freeMax(): number | null {
    return this.view?.freeMax ?? null;
  }

  onLaunchDateChange(): void {
    if (this.launchDate && (!this.invitedLastDay || this.invitedLastDay < this.launchDate)) {
      this.invitedLastDay = addDays(this.launchDate, 14);
    }
  }

  private exceptions(): LaunchException[] {
    return Object.entries(this.choices)
      .filter(([, c]) => c.mode !== 'RULE')
      .map(([userId, c]) => ({ userId, mode: c.mode as 'KEEP' | 'DATE', lastDay: c.mode === 'DATE' ? c.lastDay : null }));
  }

  private request(): LaunchPlanRequest {
    return {
      launchDate: this.launchDate,
      endMode: this.endMode,
      invitedLastDay: this.invitedLastDay,
      exceptions: this.exceptions(),
      openSignup: this.openSignup,
      openSite: this.openSite,
    };
  }

  /** His offered access ends before the launch day: the launch does not touch it (it is over by then). */
  endsBefore(row: LaunchInvitedCoach): boolean {
    return this.editable && !!row.currentLastDay && !!this.launchDate && row.currentLastDay < this.launchDate;
  }

  /** The last day of a coach after the launch (null: no end). Done: as it is now. */
  after(row: LaunchInvitedCoach): string | null {
    if (!this.editable || this.endsBefore(row)) return row.currentLastDay ?? null;
    return launchTarget(this.request(), row.userId, row.currentLastDay);
  }

  /** After the end of his offered access he will have more active clients than the free plan allows. */
  limited(row: LaunchInvitedCoach): boolean {
    return !this.endsBefore(row) && this.after(row) != null && this.freeMax != null && row.activeClients > this.freeMax;
  }

  get limitedCount(): number {
    return this.invited.filter((row) => this.limited(row)).length;
  }

  get changedCount(): number {
    return this.invited.filter((row) => !this.endsBefore(row) && (this.after(row) ?? null) !== (row.currentLastDay ?? null)).length;
  }

  /** « 15 mars 2027 » in the language of the site. */
  longDate(day: string | null | undefined): string {
    if (!day) return '';
    const [y, m, d] = day.split('-').map(Number);
    const lang = this.translate.currentLang || 'fr';
    try {
      return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(Date.UTC(y, m - 1, d)));
    } catch {
      return day;
    }
  }

  private check(): string {
    const today = this.view?.today ?? '';
    if (!this.launchDate || !this.invitedLastDay) return 'LAUNCH_ERR_DATES';
    if (this.launchDate < today) return 'LAUNCH_ERR_PAST';
    if (this.invitedLastDay < this.launchDate) return 'LAUNCH_ERR_END_BEFORE';
    for (const c of Object.values(this.choices)) {
      if (c.mode === 'DATE' && (!c.lastDay || c.lastDay < this.launchDate)) return 'LAUNCH_ERR_EXCEPTION';
    }
    return '';
  }

  save(): void {
    this.formError = this.check();
    if (this.formError) return;
    this.saving = true;
    this.api.save(this.request()).subscribe({
      next: (view) => {
        this.saving = false;
        this.show(view);
        this.toast.show({
          type: 'success',
          title: this.translate.instant('LAUNCH_SAVED', { date: this.longDate(view.plan?.launchDate) }),
        });
      },
      error: (e) => {
        this.saving = false;
        const code = String(e?.error?.message ?? e?.error?.detail ?? '');
        const known = ['LAUNCH_DATE_PAST', 'LAUNCH_END_BEFORE_LAUNCH', 'LAUNCH_EXCEPTION_DATE', 'LAUNCH_ALREADY_DONE'].find((k) => code.includes(k));
        this.formError = known ? `${known}_TEXT` : 'LAUNCH_ERR_SAVE';
      },
    });
  }

  async cancelLaunch(): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'LAUNCH_CANCEL_TITLE',
      text: 'LAUNCH_CANCEL_TEXT',
      params: { date: this.longDate(this.view?.plan?.launchDate) },
      confirm: 'LAUNCH_CANCEL',
      icon: 'x-circle',
    });
    if (!ok) return;
    this.api.cancel().subscribe({
      next: () => this.load(),
      error: () => this.toast.show({ type: 'error', title: this.translate.instant('LAUNCH_ERR_SAVE') }),
    });
  }

  /** The celebration window, as an invited coach (or another coach) will see it. */
  preview(invited: boolean): void {
    const first = this.invited.find((row) => this.after(row));
    this.api.preview({
      launchDate: this.launchDate || this.view?.today,
      firstName: first ? first.name.split(' ')[0] : this.translate.instant('LAUNCH_SAMPLE_NAME'),
      invited,
      lastDay: invited ? (first ? this.after(first) : this.invitedLastDay) : null,
      freeMax: this.freeMax,
    });
  }
}
