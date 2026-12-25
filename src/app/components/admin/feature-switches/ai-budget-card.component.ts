import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { environment } from '@env/environment';
import { ToastService } from 'app/service/toast.service';

export interface AiBudget {
  /** The ceiling in force, in dollars. */
  monthlyBudgetUsd: number;
  /** The ceiling of the server's configuration (used until the admin sets one). */
  defaultUsd: number;
  /** What the AI cost this month (estimated), in dollars. */
  spentUsd: number;
}

/**
 * Admin (2026-12-25): the monthly ceiling of all the AI spending of YoCoach (YoMate included). When this month's
 * spending reaches it, the AI pauses until the 1st of next month; the coaches see a gentle « petite pause ».
 */
@Component({
  selector: 'app-ai-budget-card',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  template: `
    <section class="budget-card">
      <div class="budget-text">
        <strong>{{ 'AI_BUDGET_TITLE' | translate }}</strong>
        <span class="muted">{{ 'AI_BUDGET_HINT' | translate }}</span>
        <span class="budget-spent" *ngIf="budget">
          {{ 'AI_BUDGET_SPENT' | translate: { spent: budget.spentUsd | number: '1.2-2', ceiling: budget.monthlyBudgetUsd | number: '1.0-2' } }}
        </span>
        <div class="budget-bar" *ngIf="budget">
          <span [style.width.%]="percent" [class.budget-bar--high]="percent >= 80"></span>
        </div>
      </div>
      <form class="budget-form" (ngSubmit)="save()" *ngIf="budget">
        <label for="ai-budget">{{ 'AI_BUDGET_LABEL' | translate }}</label>
        <div class="budget-input">
          <input id="ai-budget" type="number" min="0" max="100000" step="1" name="budget" [(ngModel)]="value" required />
          <span>$</span>
        </div>
        <button type="submit" class="btn btn-primary btn-sm" [disabled]="saving || value === null || value < 0 || value === budget.monthlyBudgetUsd">
          {{ 'SAVE' | translate }}
        </button>
      </form>
      <p class="muted" *ngIf="loadError">{{ 'AI_BUDGET_LOAD_ERROR' | translate }}</p>
    </section>
  `,
  styles: [`
    .budget-card { display: flex; flex-wrap: wrap; gap: 16px 24px; align-items: flex-end; justify-content: space-between;
      padding: 16px; margin-bottom: 16px; border: 1px solid #e5e7eb; border-radius: 8px; background: #fff; }
    .budget-text { display: flex; flex-direction: column; gap: 4px; flex: 1 1 320px; }
    .muted { color: #6b7280; }
    .budget-spent { font-size: 13px; font-weight: 600; margin-top: 4px; }
    .budget-bar { height: 6px; border-radius: 999px; background: #eef1f5; overflow: hidden; max-width: 360px; }
    .budget-bar span { display: block; height: 100%; background: #18aae8; border-radius: 999px; }
    .budget-bar span.budget-bar--high { background: #e0892b; }
    .budget-form { display: flex; align-items: flex-end; gap: 8px; }
    .budget-form label { display: block; font-size: 12px; color: #6b7280; margin-bottom: 4px; width: 100%; }
    .budget-form { flex-wrap: wrap; max-width: 260px; }
    .budget-input { display: inline-flex; align-items: center; gap: 4px; }
    .budget-input input { width: 110px; padding: 5px 8px; border: 1px solid #d1d5db; border-radius: 6px; }
  `],
})
export class AiBudgetCardComponent implements OnInit {
  private http = inject(HttpClient);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);
  private readonly url = `${environment.baseApiUrl}/api/admin/ai-budget`;

  budget: AiBudget | null = null;
  value: number | null = null;
  saving = false;
  loadError = false;

  get percent(): number {
    if (!this.budget || this.budget.monthlyBudgetUsd <= 0) return 100;
    return Math.min(100, Math.round((this.budget.spentUsd / this.budget.monthlyBudgetUsd) * 100));
  }

  ngOnInit(): void {
    this.http.get<AiBudget>(this.url).subscribe({
      next: (b) => this.show(b),
      error: () => (this.loadError = true),
    });
  }

  save(): void {
    if (this.value === null || this.value < 0) return;
    this.saving = true;
    this.http.put<AiBudget>(this.url, { monthlyBudgetUsd: this.value }).subscribe({
      next: (b) => {
        this.saving = false;
        this.show(b);
        this.toast.success(this.translate.instant('AI_BUDGET_SAVED', { ceiling: b.monthlyBudgetUsd }));
      },
      error: () => {
        this.saving = false;
        this.toast.error(this.translate.instant('AI_BUDGET_SAVE_ERROR'));
      },
    });
  }

  private show(b: AiBudget): void {
    this.budget = b;
    this.value = b.monthlyBudgetUsd;
    this.loadError = false;
  }
}
