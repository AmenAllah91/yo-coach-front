import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';

/** Delete confirmation: the site's one delete window (app-delete-dialog). */
@Component({
  selector: 'app-delete-confirm-modal',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule, DeleteDialogComponent],
  // The site's one delete window (app-delete-dialog, 2026-12-28).
  template: `
    <app-delete-dialog
      *ngIf="isVisible"
      [title]="title | translate"
      [text]="message | translate: { name: name }"
      (confirmed)="confirm.emit()"
      (cancelled)="cancel.emit()"
    ></app-delete-dialog>
  `,
})
export class DeleteConfirmModalComponent {
  @Input() isVisible = false;
  @Input() title = '';
  @Input() message = '';
  @Input() name = '';
  @Output() confirm = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();
}
