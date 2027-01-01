import { CommonModule } from '@angular/common';
import { Component, DestroyRef, ElementRef, EventEmitter, Input, OnInit, Output, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { AdminCoachesService, CoachFeatureGifts, FeatureGiftAdmin, OfferableFeature } from '../../../service/admin-coaches.service';

/** The statuses of a gift that still runs (the others: ENDED, REVOKED). */
const RUNNING = ['ACTIVE', 'IN_PLAN', 'WAITING'];

/**
 * Last day of a gift from its end (the first instant without it, midnight in the coach's zone): 12 hours before, so
 * the day stays right for any zone within 12 hours of the reader.
 */
export function giftLastDay(endsAt: string | null | undefined): Date | null {
  const t = endsAt ? Date.parse(endsAt) : NaN;
  return Number.isNaN(t) ? null : new Date(t - 12 * 3600 * 1000);
}

/**
 * Admin, a coach's page, « Abonnement » (2027-01-02, the user: « donner le site à un coach qui a payé l'offre à 10
 * clients »): « Fonctions offertes en plus ». One yes / no feature is added to the coach's plan, for a time or without
 * end; the coach keeps their plan and its price. It only works while the coach has a paid plan, a trial or an offered
 * period (YoSales decides).
 */
@Component({
  selector: 'app-coach-feature-gifts',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule],
  template: `
    <section class="gifts-card" aria-labelledby="feature-gifts-title">
      <div class="gifts-head">
        <h2 id="feature-gifts-title"><i-feather name="gift"></i-feather>{{ 'FEATURE_GIFT.TITLE' | translate }}</h2>
        <button *ngIf="canManage && data && !data.noCustomer && canOffer" type="button" class="gift-btn confirm"
                (click)="open()" [disabled]="busy">{{ 'FEATURE_GIFT.OFFER' | translate }}</button>
      </div>
      <p class="hint">{{ 'FEATURE_GIFT.HINT' | translate }}</p>
      <p *ngIf="loading" role="status">{{ 'ADMIN_LOADING' | translate }}</p>
      <p *ngIf="loadError" class="error" role="alert">{{ 'FEATURE_GIFT.LOAD_ERROR' | translate }}
        <button type="button" class="link" (click)="load()">{{ 'COACH_RETRY' | translate }}</button></p>
      <ng-container *ngIf="data as d">
        <p *ngIf="d.noCustomer" class="hint">{{ 'FEATURE_GIFT.NO_CUSTOMER' | translate }}</p>
        <ul class="gift-list" *ngIf="running.length; else none">
          <li *ngFor="let g of running" class="gift-row">
            <div class="gift-main">
              <strong>{{ label(g) }}</strong>
              <span class="pill" [attr.data-status]="g.status">{{ ('FEATURE_GIFT.STATUS_' + g.status) | translate }}</span>
            </div>
            <p class="gift-when">{{ g.endsAt ? ('FEATURE_GIFT.UNTIL' | translate: { date: (lastDay(g) | date: 'mediumDate') }) : ('FEATURE_GIFT.NO_END' | translate) }}</p>
            <small>{{ ('HEALTH_REASON_' + g.reason) | translate }}<ng-container *ngIf="g.note"> · {{ g.note }}</ng-container>
              · {{ g.startsAt | date: 'mediumDate' }}<ng-container *ngIf="g.actor"> · {{ 'COACH_ACTION_BY' | translate }}: {{ g.actor }}</ng-container></small>
            <div class="gift-actions" *ngIf="canManage">
              <ng-container *ngIf="confirmingId !== g.id; else confirmRemove">
                <button type="button" class="gift-btn" (click)="confirmingId = g.id; actionError = ''" [disabled]="busy">{{ 'FEATURE_GIFT.REMOVE' | translate }}</button>
              </ng-container>
              <ng-template #confirmRemove>
                <span class="confirm-text">{{ 'FEATURE_GIFT.REMOVE_CONFIRM' | translate: { feature: label(g) } }}</span>
                <button type="button" class="gift-btn danger" (click)="remove(g)" [disabled]="busy">{{ 'FEATURE_GIFT.REMOVE_YES' | translate }}</button>
                <button type="button" class="gift-btn" (click)="confirmingId = null" [disabled]="busy">{{ 'CANCEL' | translate }}</button>
              </ng-template>
            </div>
          </li>
        </ul>
        <ng-template #none><p *ngIf="!d.noCustomer" class="hint">{{ 'FEATURE_GIFT.NONE' | translate }}</p></ng-template>
        <p *ngIf="actionError && !dialogOpen" class="error" role="alert">{{ actionError | translate }}</p>
        <details *ngIf="past.length" class="past">
          <summary>{{ 'FEATURE_GIFT.PAST' | translate: { count: past.length } }}</summary>
          <ul>
            <li *ngFor="let g of past">
              <strong>{{ label(g) }}</strong> · {{ ('FEATURE_GIFT.STATUS_' + g.status) | translate }}
              · {{ g.startsAt | date: 'mediumDate' }} → {{ (g.revokedAt || g.endsAt) | date: 'mediumDate' }}
              <ng-container *ngIf="g.revokedBy"> · {{ 'COACH_ACTION_BY' | translate }}: {{ g.revokedBy }}</ng-container>
            </li>
          </ul>
        </details>
      </ng-container>
    </section>

    <dialog #dialog class="gift-dialog" aria-labelledby="feature-gift-dialog-title" (cancel)="$event.preventDefault(); close()">
      <h2 id="feature-gift-dialog-title">{{ 'FEATURE_GIFT.OFFER' | translate }}</h2>
      <p class="hint">{{ 'FEATURE_GIFT.DIALOG_HINT' | translate }}</p>
      <label for="feature-gift-code">{{ 'FEATURE_GIFT.FEATURE' | translate }}</label>
      <select id="feature-gift-code" [(ngModel)]="code" [disabled]="busy">
        <option value="">{{ 'FEATURE_GIFT.CHOOSE' | translate }}</option>
        <option *ngFor="let f of offerable" [value]="f.code" [disabled]="f.allowedNow">
          {{ label(f) }}{{ f.allowedNow ? ' · ' + ('FEATURE_GIFT.ALREADY_IN_PLAN' | translate) : '' }}
        </option>
      </select>
      <label for="feature-gift-duration">{{ 'HEALTH_DURATION' | translate }}</label>
      <select id="feature-gift-duration" [(ngModel)]="duration" [disabled]="busy">
        <option *ngFor="let v of durations" [value]="v">{{ ('HEALTH_DURATION_' + v) | translate }}</option>
      </select>
      <ng-container *ngIf="duration === 'DAYS' || duration === 'MONTHS'">
        <label for="feature-gift-amount">{{ ('HEALTH_DURATION_' + duration) | translate }}</label>
        <input id="feature-gift-amount" type="number" min="1" max="36500" step="1" [(ngModel)]="amount" [disabled]="busy">
      </ng-container>
      <ng-container *ngIf="duration === 'DATE'">
        <label for="feature-gift-end">{{ 'HEALTH_END_INCLUSIVE' | translate }}</label>
        <input id="feature-gift-end" type="date" [(ngModel)]="endDate" [disabled]="busy">
      </ng-container>
      <label for="feature-gift-reason">{{ 'COACH_BILLING_REASON' | translate }}</label>
      <select id="feature-gift-reason" [(ngModel)]="reason" [disabled]="busy">
        <option *ngFor="let r of reasons" [value]="r">{{ ('HEALTH_REASON_' + r) | translate }}</option>
      </select>
      <label for="feature-gift-note">{{ 'HEALTH_INTERNAL_NOTE' | translate }}</label>
      <textarea id="feature-gift-note" rows="3" maxlength="1000" [(ngModel)]="note" [disabled]="busy"></textarea>
      <p *ngIf="actionError && dialogOpen" class="error" role="alert">{{ actionError | translate }}</p>
      <div class="actions">
        <button type="button" class="gift-btn" (click)="close()" [disabled]="busy">{{ 'CANCEL' | translate }}</button>
        <button type="button" class="gift-btn confirm" (click)="offer()" [disabled]="!valid">
          {{ (busy ? 'COACH_ACTION_SAVING' : 'FEATURE_GIFT.OFFER_CONFIRM') | translate }}
        </button>
      </div>
    </dialog>
  `,
  styles: [`
    :host { display: block; margin-top: 16px; }
    .gifts-card { padding: 24px; background: light-dark(white, #121e32); border: 1px solid light-dark(#e2e8f0, #24344c); border-radius: 12px; min-width: 0; }
    .gifts-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; }
    .gifts-head h2 { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 600; margin: 0; }
    .gifts-head h2 i-feather { width: 18px; height: 18px; color: light-dark(#109ac5, #40b7e3); }
    .gifts-head .gift-btn { margin-inline-start: auto; }
    .hint { font-size: 13px; color: light-dark(#64748b, #a5abb4); margin: 0 0 12px; }
    .gift-list { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 10px; }
    .gift-row { padding: 14px; border: 1px solid light-dark(#e2e8f0, #24344c); border-radius: 10px; display: grid; gap: 6px; }
    .gift-main { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .gift-when { margin: 0; font-size: 14px; }
    small { color: light-dark(#64748b, #a5abb4); font-size: 12px; overflow-wrap: anywhere; }
    .pill { display: inline-block; border-radius: 5px; padding: 4px 8px; font-size: 11px; background: light-dark(#f1f5f9, #0c1526); color: light-dark(#64748b, #a5abb4); }
    .pill[data-status='ACTIVE'] { background: light-dark(#ecfdf5, #173429); color: light-dark(#047857, #69c6a1); }
    .pill[data-status='WAITING'] { background: light-dark(#fff8e6, #372c0c); color: light-dark(#876219, #d1a965); }
    .gift-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .confirm-text { font-size: 13px; }
    .gift-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 36px; padding: 8px 12px;
      border: 1px solid light-dark(#d9e2ec, #233759); border-radius: 6px; background: light-dark(white, #121e32);
      color: light-dark(#334155, #d1d7e0); font-size: 12px; white-space: nowrap; cursor: pointer; }
    .gift-btn:hover:not(:disabled) { background: light-dark(#f1f5f9, #0c1526); }
    .gift-btn:disabled { opacity: .45; cursor: default; }
    .gift-btn.confirm { background: #18aae8; border-color: #18aae8; color: #fff; font-weight: 600; }
    .gift-btn.confirm:hover:not(:disabled) { background: #0f97d1; }
    .gift-btn.danger { border-color: light-dark(#f3c7c2, #5a2f2b); color: light-dark(#a6352c, #ff8b7d); }
    .link { background: none; border: 0; padding: 0; color: #109ac5; cursor: pointer; font: inherit; text-decoration: underline; }
    .error { color: #c2410c; font-size: 13px; }
    .past { margin-top: 14px; font-size: 13px; }
    .past summary { cursor: pointer; color: light-dark(#64748b, #a5abb4); }
    .past ul { margin: 8px 0 0; padding-inline-start: 18px; display: grid; gap: 6px; }
    .gift-dialog { width: min(520px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow-y: auto; box-sizing: border-box;
      padding: 26px; border: 1px solid light-dark(#e2e8f0, #24344c); border-radius: 14px; color: light-dark(#020c20, #e9eff9);
      background: light-dark(#fff, #0c1526); box-shadow: 0 20px 60px #0f172a26; }
    .gift-dialog::backdrop { background: #0f172a66; }
    .gift-dialog h2 { font-size: 20px; margin: 0 0 10px; }
    label { display: block; font-size: 12px; color: light-dark(#64748b, #a5abb4); margin: 14px 0 6px; }
    select, input, textarea { width: 100%; box-sizing: border-box; border: 1px solid light-dark(#dce5ef, #333a42); border-radius: 8px;
      background: light-dark(white, #121e32); padding: 10px 12px; font-size: 14px; color: inherit; font-family: inherit; }
    .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; flex-wrap: wrap; }
    @media (max-width: 640px) { .gifts-card { padding: 18px; } }
  `],
})
export class CoachFeatureGiftsComponent implements OnInit {
  @Input({ required: true }) coachId = '';
  /** Admin and super admin: offer and remove. Support and finance only read. */
  @Input() canManage = false;
  /** A gift was offered or removed: the coach's page reads the coach again. */
  @Output() changed = new EventEmitter<void>();
  @ViewChild('dialog', { static: true }) dialog!: ElementRef<HTMLDialogElement>;

  readonly durations = ['DAYS', 'MONTHS', 'DATE', 'INDEFINITE'];
  readonly reasons = ['COLLABORATION', 'COMMERCIAL_GESTURE', 'COMPENSATION', 'AMBASSADOR', 'OTHER'];
  data: CoachFeatureGifts | null = null;
  loading = false;
  loadError = false;
  busy = false;
  actionError = '';
  dialogOpen = false;
  confirmingId: number | null = null;
  code = '';
  duration = 'MONTHS';
  amount = 1;
  endDate = '';
  reason = 'COMMERCIAL_GESTURE';
  note = '';

  private api = inject(AdminCoachesService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.loadError = false;
    this.api.featureGifts(this.coachId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => { this.data = d; this.loading = false; },
      error: () => { this.loadError = true; this.loading = false; },
    });
  }

  get running(): FeatureGiftAdmin[] {
    return (this.data?.gifts ?? []).filter((g) => RUNNING.includes(g.status ?? ''));
  }

  get past(): FeatureGiftAdmin[] {
    return (this.data?.gifts ?? []).filter((g) => !RUNNING.includes(g.status ?? ''));
  }

  /** The features that may be offered: those without a running gift. */
  get offerable(): OfferableFeature[] {
    const given = new Set(this.running.map((g) => g.code));
    return (this.data?.features ?? []).filter((f) => !given.has(f.code));
  }

  /** At least one feature may be chosen (the ones the plan already gives are shown, but not choosable). */
  get canOffer(): boolean {
    return this.offerable.some((f) => !f.allowedNow);
  }

  label(f: { code: string; labelFr?: string | null; labelEn?: string | null; labelAr?: string | null }): string {
    const lang = this.translate.currentLang || this.translate.defaultLang || 'fr';
    const byLang = lang === 'en' ? f.labelEn : lang === 'ar' ? f.labelAr : null;
    return byLang || f.labelFr || f.code;
  }

  lastDay(g: FeatureGiftAdmin): Date | null {
    return giftLastDay(g.endsAt);
  }

  get valid(): boolean {
    if (this.busy || !this.code || this.note.length > 1000 || this.reason === 'OTHER' && !this.note.trim()) return false;
    if (this.duration === 'DATE') return !!this.endDate;
    if (this.duration === 'DAYS' || this.duration === 'MONTHS') {
      return Number.isInteger(this.amount) && this.amount >= 1 && this.amount <= 36500;
    }
    return this.duration === 'INDEFINITE';
  }

  open(): void {
    if (this.busy) return;
    this.code = this.offerable.find((f) => !f.allowedNow)?.code ?? '';
    this.duration = 'MONTHS';
    this.amount = 1;
    this.endDate = '';
    this.reason = 'COMMERCIAL_GESTURE';
    this.note = '';
    this.actionError = '';
    this.dialogOpen = true;
    this.dialog.nativeElement.showModal?.();
  }

  close(): void {
    if (this.busy) return;
    this.dialogOpen = false;
    this.dialog.nativeElement.close?.();
  }

  offer(): void {
    if (!this.valid) return;
    this.busy = true;
    this.actionError = '';
    this.api.offerFeature(this.coachId, {
      code: this.code,
      duration: this.duration,
      amount: this.duration === 'DAYS' || this.duration === 'MONTHS' ? this.amount : null,
      endDate: this.duration === 'DATE' ? this.endDate : null,
      reason: this.reason,
      note: this.note.trim() || null,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy = false; this.close(); this.load(); this.changed.emit(); },
      error: (e) => { this.busy = false; this.actionError = e?.status === 409 ? 'FEATURE_GIFT.ALREADY_OFFERED' : 'FEATURE_GIFT.SAVE_ERROR'; },
    });
  }

  remove(g: FeatureGiftAdmin): void {
    if (this.busy) return;
    this.busy = true;
    this.actionError = '';
    this.api.revokeFeature(this.coachId, g.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy = false; this.confirmingId = null; this.load(); this.changed.emit(); },
      error: () => { this.busy = false; this.confirmingId = null; this.actionError = 'FEATURE_GIFT.SAVE_ERROR'; this.load(); },
    });
  }
}
