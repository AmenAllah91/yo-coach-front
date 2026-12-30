import { CommonModule, Location } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';

import {
  CoachInvite,
  CoachInvitesService,
  EndingAccess,
  InviteDuration,
  inviteLink,
} from 'app/service/coach-invites.service';
import { AdminBillingService, SalesPlan } from 'app/service/admin-billing.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { ToastService } from 'app/service/toast.service';
import { FoundingBadgeComponent } from '@shared/components/founding-badge/founding-badge.component';
import { InviteCardComponent } from './invite-card/invite-card.component';
import { goBackInApp } from '../../../service/back-navigation.service';

export interface InviteForm {
  name: string;
  email: string;
  note: string;
  planId: string;
  duration: InviteDuration;
  amount: number;
  endDate: string;
  foundingCoach: boolean;
  testAccount: boolean;
  /** 2026-12-28: Fenko credits offered at the sign-up (0: none). */
  fenkoCredits: number | null;
}

/**
 * Admin screen (2026-12-13): one personal invitation code per tester. The coach who signs up with it gets the free
 * period on the chosen plan at once. Unused codes can be cancelled; the sign-up can be closed to people without a code
 * (« Inscription libre » in Fonctions : marche / arrêt).
 */
@Component({
  selector: 'app-admin-coach-invites',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule, RouterLink, FoundingBadgeComponent, InviteCardComponent],
  templateUrl: './admin-coach-invites.component.html',
  styleUrl: './admin-coach-invites.component.scss',
})
export class AdminCoachInvitesComponent implements OnInit {
  /** Audit 2026-12-29 (G5): Support never offers a period without end (the server refuses it too). */
  get durations(): InviteDuration[] {
    return this.isAdmin ? ['DATE', 'MONTHS', 'DAYS', 'INDEFINITE'] : ['DATE', 'MONTHS', 'DAYS'];
  }
  /** 2026-12-28: quick choices of Fenko credits (same limit as « Offrir des crédits Fenko » on a coach's page). */
  readonly creditChoices = [0, 50, 100, 200, 500];
  readonly maxCredits = 10000;

  items: CoachInvite[] = [];
  plans: SalesPlan[] = [];
  loading = true;
  error = false;
  saving = false;
  formOpen = false;
  formError = '';
  form: InviteForm = AdminCoachInvitesComponent.emptyForm();
  /** The code just made: shown with its link to copy. */
  lastCreated: CoachInvite | null = null;
  /** 2026-12-24: the invitation whose card (story image) is open. */
  cardInvite: CoachInvite | null = null;

  constructor(
    private api: CoachInvitesService,
    private billing: AdminBillingService,
    readonly switches: FeatureSwitchService,
    private confirm: ConfirmDialogService,
    private toast: ToastService,
    private translate: TranslateService,
    private location: Location,
  ) {}

  static emptyForm(): InviteForm {
    return { name: '', email: '', note: '', planId: '', duration: 'DATE', amount: 3, endDate: '', foundingCoach: false, testAccount: false, fenkoCredits: 0 };
  }

  ngOnInit(): void {
    this.refresh();
    this.billing.plans().subscribe({
      next: (plans) => {
        this.plans = (plans ?? []).filter((p) => p.active !== false && !p.archived);
        // The biggest plan first: testers get everything.
        this.plans.sort((a, b) => (b.toUnits ?? 0) - (a.toUnits ?? 0));
      },
      error: () => (this.plans = []),
    });
  }

  /** Audit 2026-12-29 (G4): the offered periods that end in the next 30 days. */
  ending: EndingAccess[] = [];
  endingError = false;

  refresh(): void {
    this.loadEnding();
    this.loading = true;
    this.error = false;
    this.api.list().subscribe({
      next: (items) => {
        this.items = items ?? [];
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.error = true;
      },
    });
  }

  loadEnding(): void {
    this.endingError = false;
    this.api.ending(30).subscribe({
      next: (rows) => (this.ending = rows ?? []),
      error: () => {
        this.ending = [];
        this.endingError = true;
      },
    });
  }

  /** The reminder e-mail {@code kind} was sent for this period. */
  emailSent(row: EndingAccess, kind: 'ENDS_IN_7_DAYS' | 'ENDS_IN_1_DAY'): boolean {
    return (row.emailsSent ?? []).includes(kind);
  }

  back(): void {
    goBackInApp('/');
  }

  /** Sign-up open to everyone (switch « signup.open » on). */
  get signupOpen(): boolean {
    return this.switches.isOn('signup.open');
  }

  /** 2026-12-28: Fenko credits cost YoCoach money: administrators only, not the Support role (the server checks it too). */
  get canGiveCredits(): boolean {
    return this.isAdmin;
  }

  /**
   * Audit 2026-12-29 (G5): administrator (not the Support role). Support offers 3 months at most, without the Founding
   * badge nor a test account, and sees in full only its own codes; the server checks it too.
   */
  get isAdmin(): boolean {
    try {
      return JSON.parse(sessionStorage.getItem('roles') || '[]').some((r: string) => ['ROLE_ADMIN', 'ROLE_SUPER_ADMIN'].includes(r));
    } catch {
      return false;
    }
  }
  /** Audit 2026-12-29 (G5): a code made by someone else, masked for the Support role: nothing to copy. */
  masked(invite: { code?: string | null }): boolean {
    return !!invite.code && invite.code.includes('•');
  }


  /** The number of Fenko credits typed, 0 when the box is empty. */
  get credits(): number {
    const n = Number(this.form.fenkoCredits ?? 0);
    return Number.isFinite(n) ? n : NaN;
  }

  /** Empty, or a whole number between 0 and {@link maxCredits}. */
  get creditsOk(): boolean {
    return Number.isInteger(this.credits) && this.credits >= 0 && this.credits <= this.maxCredits;
  }

  /** The codes give the Founding Coach badge (switch « founding.coach » on). */
  get foundingOpen(): boolean {
    return this.switches.isOn('founding.coach');
  }

  get counts(): { pending: number; used: number } {
    return {
      pending: this.items.filter((i) => i.status === 'PENDING' || i.status === 'RESERVED').length,
      used: this.items.filter((i) => i.status === 'USED').length,
    };
  }

  openNew(): void {
    this.form = AdminCoachInvitesComponent.emptyForm();
    const biggest = this.plans[0];
    if (biggest?.id != null) this.form.planId = String(biggest.id);
    this.formError = '';
    this.formOpen = true;
  }

  cancelForm(): void {
    this.formOpen = false;
  }

  get valid(): boolean {
    const f = this.form;
    return !!f.name.trim() && !!f.planId
      && (f.duration === 'INDEFINITE'
        || (f.duration === 'DATE' && !!f.endDate)
        || (['DAYS', 'MONTHS'].includes(f.duration) && Number.isInteger(f.amount) && f.amount > 0 && f.amount <= 36500))
      && this.creditsOk;
  }

  save(): void {
    if (!this.valid || this.saving) {
      this.formError = this.translate.instant('INVITE_ERR_FORM');
      return;
    }
    const f = this.form;
    this.saving = true;
    this.formError = '';
    this.api.create({
      name: f.name.trim(),
      email: f.email.trim() || null,
      note: f.note.trim() || null,
      planId: Number(f.planId),
      duration: f.duration,
      amount: ['DAYS', 'MONTHS'].includes(f.duration) ? f.amount : null,
      endDate: f.duration === 'DATE' ? f.endDate : null,
      foundingCoach: f.foundingCoach,
      testAccount: f.testAccount,
      fenkoCredits: this.canGiveCredits && this.credits > 0 ? this.credits : null,
    }).subscribe({
      next: (invite) => {
        this.saving = false;
        this.formOpen = false;
        this.lastCreated = invite;
        this.items = [invite, ...this.items];
      },
      error: (err) => {
        this.saving = false;
        const code = err?.error?.code;
        this.formError = this.translate.instant(code === 'INVITATION_TOO_LONG' ? 'INVITE_SUPPORT_MAX'
          : code === 'INVITATION_ADMIN_ONLY' ? 'INVITE_SUPPORT_ADMIN_ONLY' : 'INVITE_ERR_SAVE');
      },
    });
  }

  link(invite: CoachInvite): string {
    return inviteLink(invite.code);
  }

  /** The message to send to the tester: the link and the code (2026-12-24: with the first name and the card). */
  message(invite: CoachInvite): string {
    const firstName = (invite.name ?? '').split(/[,\s]+/).filter(Boolean)[0] ?? '';
    return this.translate.instant('INVITE_MESSAGE', { name: firstName, link: this.link(invite), code: invite.code }).replace(/\s+([!,])/, '$1');
  }

  openCard(invite: CoachInvite): void {
    this.cardInvite = invite;
  }

  async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.show({ type: 'success', title: this.translate.instant('INVITE_COPIED') });
    } catch {
      this.toast.show({ type: 'error', title: this.translate.instant('INVITE_COPY_ERROR') });
    }
  }

  async cancelInvite(invite: CoachInvite): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'INVITE_CANCEL_TITLE',
      text: 'INVITE_CANCEL_TEXT',
      params: { name: invite.name, code: invite.code },
      confirm: 'INVITE_CANCEL',
      icon: 'x-circle',
    });
    if (!ok) return;
    this.api.cancel(invite.id).subscribe({
      next: (cancelled) => {
        this.items = this.items.map((i) => (i.id === cancelled.id ? cancelled : i));
        if (this.lastCreated?.id === cancelled.id) this.lastCreated = null;
      },
      error: () => this.toast.show({ type: 'error', title: this.translate.instant('INVITE_ERR_SAVE') }),
    });
  }

  /** « 3 mois », « jusqu'au 31/03/2027 », « sans fin ». */
  period(invite: Pick<CoachInvite, 'duration' | 'amount' | 'endDate'>): string {
    return this.translate.instant('INVITE_PERIOD_' + invite.duration, {
      count: invite.amount ?? 0,
      date: invite.endDate ? invite.endDate.split('-').reverse().join('/') : '',
    });
  }
}
