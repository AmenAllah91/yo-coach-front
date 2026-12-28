import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';

@Component({
  selector: 'app-delete-modal',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule, DeleteDialogComponent],
  templateUrl: './delete-modal.component.html',
  styleUrls: ['./delete-modal.component.scss']
})
export class DeleteModalComponent {
  @Input() show = false;
  @Input() programToDelete: any = null;
  /**
   * A library program: the clients it was given to keep their own copy (checked on the server, 2026-12-09: the delete
   * removes this program only). Not said for a public template nor a file.
   */
  @Input() clientsKeepCopy = false;
  @Output() close = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<void>();

  closeModal() {
    this.close.emit();
  }

  confirmDelete() {
    this.confirm.emit();
  }
}
