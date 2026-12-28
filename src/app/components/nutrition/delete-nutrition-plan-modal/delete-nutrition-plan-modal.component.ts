import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';

@Component({
  selector: 'app-delete-nutrition-plan-modal',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule, DeleteDialogComponent],
  templateUrl: './delete-nutrition-plan-modal.component.html'
  // The site's one delete window (app-delete-dialog, 2026-12-28).
})
export class DeleteNutritionPlanModalComponent {
  @Input() isVisible = false;
  @Input() planName = '';

  @Output() onClose = new EventEmitter<void>();
  @Output() onConfirm = new EventEmitter<void>();

  closeModal() {
    this.onClose.emit();
  }

  confirmDelete() {
    this.onConfirm.emit();
  }
}
