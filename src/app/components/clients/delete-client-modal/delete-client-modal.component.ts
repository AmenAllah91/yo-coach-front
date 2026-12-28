import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';

@Component({
  selector: 'app-delete-client-modal',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule, DeleteDialogComponent],
  templateUrl: './delete-client-modal.component.html',
})
export class DeleteClientModalComponent {
  @Input() isVisible = false;
  @Input() clientName = '';
  /** The removal is being saved: buttons disabled, a second click does nothing. */
  @Input() busy = false;
  /** The example client (2026-12-20): it and its sample data are deleted, so the window says so. */
  @Input() example = false;

  @Output() onClose = new EventEmitter<void>();
  @Output() onConfirm = new EventEmitter<void>();

  closeModal() {
    if (this.busy) return;
    this.onClose.emit();
  }

  confirmDelete() {
    if (this.busy) return;
    this.onConfirm.emit();
  }
}
