import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { environment } from '@env/environment';

/** One answer of Fenko: the credits it took and what Claude really cost (dollars). */
export interface FenkoCostRow {
  id: string;
  at: string;
  coachId: string;
  coachName: string | null;
  /** Its biggest action (MESSAGE when Fenko only talked). */
  main: string;
  /** What the coach paid for: MESSAGE, FILE, WEBSITE_CREATE, BRANDING… */
  items: string[];
  success: boolean;
  credits: number;
  costUsd: number;
  calls: number;
  /** What its credits bring at the cheapest credit, less what Claude cost (negative: lost). */
  earnedUsd: number;
}

/** The answers of one action, added up. */
export interface FenkoCostGroup {
  action: string;
  answers: number;
  failed: number;
  avgCredits: number;
  avgCostUsd: number;
  maxCostUsd: number;
  costPerCreditUsd: number;
  earnedUsd: number;
  losses: number;
}

export interface FenkoCosts {
  days: number;
  /** What one credit brings at least (the cheapest credit sold). */
  creditValueUsd: number;
  answers: number;
  credits: number;
  costUsd: number;
  earnedUsd: number;
  byAction: FenkoCostGroup[];
  rows: FenkoCostRow[];
}

/**
 * Admin (2026-12-27, the user: « je veux savoir ce dernier branding combien a coûté ») : what each answer of Fenko
 * really cost beside the credits the coach paid, and the same by action, to set the prices on real numbers.
 */
@Component({
  selector: 'app-fenko-cost-card',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <section class="cost-card">
      <header class="cost-head">
        <div>
          <strong>{{ 'FENKO_COST.TITLE' | translate }}</strong>
          <span class="muted">{{ 'FENKO_COST.HINT' | translate }}</span>
        </div>
        <div class="cost-days" role="group" [attr.aria-label]="'FENKO_COST.PERIOD' | translate">
          <button type="button" *ngFor="let d of periods" [class.active]="days === d" (click)="load(d)">
            {{ 'FENKO_COST.DAYS' | translate: { days: d } }}
          </button>
        </div>
      </header>

      <p class="muted" *ngIf="loading">{{ 'LOADING' | translate }}</p>
      <p class="muted" *ngIf="loadError">{{ 'FENKO_COST.LOAD_ERROR' | translate }}</p>

      <ng-container *ngIf="data && !loading">
        <p class="muted" *ngIf="!data.answers">{{ 'FENKO_COST.EMPTY' | translate }}</p>

        <ng-container *ngIf="data.answers">
          <div class="cost-total">
            <span>{{ 'FENKO_COST.TOTAL' | translate: { answers: data.answers, credits: data.credits, cost: (data.costUsd | number: '1.2-2') } }}</span>
            <span class="earned" [class.lost]="data.earnedUsd < 0">
              {{ (data.earnedUsd < 0 ? 'FENKO_COST.LOST' : 'FENKO_COST.EARNED') | translate: { usd: (abs(data.earnedUsd) | number: '1.2-2') } }}
            </span>
          </div>
          <p class="muted small">{{ 'FENKO_COST.CREDIT_VALUE' | translate: { usd: (data.creditValueUsd | number: '1.3-3') } }}</p>

          <h3>{{ 'FENKO_COST.BY_ACTION' | translate }}</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{{ 'FENKO_COST.ACTION' | translate }}</th>
                  <th class="num">{{ 'FENKO_COST.TIMES' | translate }}</th>
                  <th class="num">{{ 'FENKO_COST.AVG_CREDITS' | translate }}</th>
                  <th class="num">{{ 'FENKO_COST.AVG_COST' | translate }}</th>
                  <th class="num">{{ 'FENKO_COST.MAX_COST' | translate }}</th>
                  <th class="num">{{ 'FENKO_COST.RESULT' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let g of data.byAction" class="group-row">
                  <td>{{ actionLabel(g.action) | translate }}</td>
                  <td class="num">{{ g.answers }}</td>
                  <td class="num">{{ g.avgCredits | number: '1.0-1' }}</td>
                  <td class="num">{{ g.avgCostUsd | number: '1.2-3' }} $</td>
                  <td class="num">{{ g.maxCostUsd | number: '1.2-3' }} $</td>
                  <td class="num earned" [class.lost]="g.earnedUsd < 0">{{ signed(g.earnedUsd) }} $</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3>{{ 'FENKO_COST.LAST_ANSWERS' | translate }}</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{{ 'FENKO_COST.WHEN' | translate }}</th>
                  <th>{{ 'FENKO_COST.COACH' | translate }}</th>
                  <th>{{ 'FENKO_COST.WHAT' | translate }}</th>
                  <th class="num">{{ 'FENKO_COST.CREDITS' | translate }}</th>
                  <th class="num">{{ 'FENKO_COST.COST' | translate }}</th>
                  <th class="num">{{ 'FENKO_COST.RESULT' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let r of data.rows" class="answer-row" [class.failed]="!r.success">
                  <td>{{ r.at | date: 'dd/MM HH:mm' }}</td>
                  <td>{{ r.coachName || r.coachId }}</td>
                  <td>
                    {{ what(r) }}
                    <small *ngIf="!r.success" class="failed-note">{{ 'FENKO_COST.FAILED' | translate }}</small>
                  </td>
                  <td class="num">{{ r.credits }}</td>
                  <td class="num">{{ r.costUsd | number: '1.2-3' }} $</td>
                  <td class="num earned" [class.lost]="r.earnedUsd < 0">{{ signed(r.earnedUsd) }} $</td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>
      </ng-container>
    </section>
  `,
  styles: [`
    .cost-card { padding: 16px; margin-bottom: 16px; border: 1px solid #e5e7eb; border-radius: 8px; background: #fff; }
    .cost-head { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: flex-start; }
    .cost-head > div:first-child { display: flex; flex-direction: column; gap: 4px; flex: 1 1 320px; }
    .muted { color: #6b7280; }
    .small { font-size: 12px; margin: 2px 0 0; }
    .cost-days { display: inline-flex; border: 1px solid #d1d5db; border-radius: 8px; overflow: hidden; }
    .cost-days button { border: 0; background: #fff; padding: 5px 12px; font-size: 13px; color: #374151; }
    .cost-days button + button { border-left: 1px solid #d1d5db; }
    .cost-days button.active { background: #18aae8; color: #fff; font-weight: 600; }
    .cost-total { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 14px; font-weight: 600; }
    .earned { color: #15803d; font-weight: 600; }
    .earned.lost { color: #c2410c; }
    h3 { font-size: 14px; margin: 18px 0 8px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; font-weight: 600; color: #6b7280; padding: 6px 8px; border-bottom: 1px solid #e5e7eb; white-space: nowrap; }
    td { padding: 6px 8px; border-bottom: 1px solid #f1f3f5; }
    .num { text-align: right; white-space: nowrap; }
    tr.failed td { color: #9ca3af; }
    .failed-note { display: block; color: #c2410c; }
  `],
})
export class FenkoCostCardComponent implements OnInit {
  private http = inject(HttpClient);
  private translateService = inject(TranslateService);
  private readonly url = `${environment.baseApiUrl}/api/admin/yomate-costs`;

  readonly periods = [7, 30, 90];
  days = 30;
  data: FenkoCosts | null = null;
  loading = false;
  loadError = false;

  /** Labels of the actions, in the words of the price list. */
  static readonly LABELS: Record<string, string> = {
    MESSAGE: 'FENKO_COST.A_MESSAGE',
    FILE: 'FENKO_COST.A_FILE',
    WEBSITE_CREATE: 'FENKO_COST.A_WEBSITE_CREATE',
    WEBSITE_CHANGE: 'FENKO_COST.A_WEBSITE_CHANGE',
    WEBSITE_PART: 'FENKO_COST.A_WEBSITE_PART',
    PHOTOS: 'FENKO_COST.A_PHOTOS',
    PROGRAM: 'FENKO_COST.A_PROGRAM',
    CHECK_IN: 'FENKO_COST.A_CHECK_IN',
    CLIENT_CHANGE: 'FENKO_COST.A_CLIENT_CHANGE',
    POSTER: 'FENKO_COST.A_POSTER',
    BRANDING: 'FENKO_COST.A_BRANDING',
    CONTACT_FORM: 'FENKO_COST.A_CONTACT_FORM',
  };

  ngOnInit(): void {
    this.load(this.days);
  }

  load(days: number): void {
    this.days = days;
    this.loading = true;
    this.loadError = false;
    this.http.get<FenkoCosts>(this.url, { params: new HttpParams().set('days', days) }).subscribe({
      next: (d) => {
        this.data = d;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.loadError = true;
      },
    });
  }

  actionLabel(action: string): string {
    return FenkoCostCardComponent.LABELS[action] ?? action;
  }

  /** What Fenko did in one answer: its actions, then the files sent with the message. */
  what(row: FenkoCostRow): string {
    const t = (key: string, params?: object) => this.translateService.instant(key, params);
    const items = row.items ?? [];
    const files = items.filter((i) => i === 'FILE').length;
    const actions = [...new Set(items.filter((i) => i !== 'MESSAGE' && i !== 'FILE'))].map((i) => t(this.actionLabel(i)));
    const parts = actions.length ? actions : [t('FENKO_COST.A_MESSAGE')];
    if (files) parts.push(t(files > 1 ? 'FENKO_COST.FILES' : 'FENKO_COST.ONE_FILE', { count: files }));
    return parts.join(' + ');
  }

  signed(usd: number): string {
    const value = Math.abs(usd).toFixed(2);
    return usd < 0 ? `−${value}` : `+${value}`;
  }

  abs(usd: number): number {
    return Math.abs(usd);
  }
}
