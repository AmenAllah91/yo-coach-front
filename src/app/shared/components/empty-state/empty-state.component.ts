import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';
import { WriteActionDirective } from 'app/shared/subscription/write-action.directive';
import { ShowMeHintComponent } from 'app/components/show-me/show-me-hint.component';

/**
 * Empty list for a new coach (2026-11-18): instead of « Aucun … trouvé », one sentence that says what the page is
 * for and the button that starts it (« Créez votre premier programme »).
 */
@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule, WriteActionDirective, ShowMeHintComponent],
  template: `
    <div class="empty-state-box">
      <span class="empty-state-icon" aria-hidden="true"><i-feather [name]="icon"></i-feather></span>
      <h3>{{ title | translate }}</h3>
      <p *ngIf="text">{{ text | translate }}</p>
      <button *ngIf="actionLabel" type="button" class="empty-state-action" appWriteAction (click)="action.emit()">
        <i-feather name="plus"></i-feather>
        {{ actionLabel | translate }}
      </button>
      <app-show-me-hint *ngIf="guide" [guide]="guide"></app-show-me-hint>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .empty-state-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      max-width: 26rem;
      margin: 0 auto;
      padding: 2.5rem 1rem;
      text-align: center;
    }
    .empty-state-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 3rem;
      height: 3rem;
      margin-bottom: 0.25rem;
      border-radius: 50%;
      background: light-dark(#f1f4f8, #1a2842);
      color: light-dark(#4b5563, #c3c9d2);
    }
    .empty-state-icon i-feather { width: 1.375rem; height: 1.375rem; }
    h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      color: light-dark(#111827, #f3f4f6);
    }
    p {
      margin: 0;
      font-size: 0.875rem;
      line-height: 1.5;
      color: light-dark(#6b7280, #9aa3af);
    }
    .empty-state-action {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      margin-top: 0.75rem;
      min-height: 2.25rem;
      padding: 0.5rem 1rem;
      border: 0;
      border-radius: 0.5rem;
      /* « Nuit lumineuse » (2026-12-25), the same as the main button of the page: --yc-btn-night* in styles.scss. */
      background: var(--yc-btn-night);
      box-shadow: var(--yc-btn-night-shadow);
      color: #fff;
      font-size: 0.8125rem;
      font-weight: 600;
      cursor: pointer;
    }
    .empty-state-action:hover:not(:disabled),
    .empty-state-action:focus-visible {
      background: var(--yc-btn-night-hover);
      box-shadow: var(--yc-btn-night-shadow-hover);
    }
    .empty-state-action:focus-visible { outline: 2px solid #5cc6ff; outline-offset: 2px; }
    .empty-state-action:active:not(:disabled) { box-shadow: var(--yc-btn-night-shadow-active); }
    .empty-state-action:disabled { opacity: 0.55; box-shadow: none; cursor: not-allowed; }
    .empty-state-action i-feather { width: 0.875rem; height: 0.875rem; }
  `],
})
export class EmptyStateComponent {
  @Input() icon = 'inbox';
  @Input({ required: true }) title = '';
  @Input() text = '';
  @Input() actionLabel = '';
  /** « Montre-moi comment » (2026-12-29): the guide of what the page is for (show-me.guides.ts), shown under the button. */
  @Input() guide = '';
  @Output() action = new EventEmitter<void>();
}
