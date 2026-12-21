import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';

/** The two status changes asked here: archive (nothing is erased) or reactivate (counts again in the plan). */
export type ClientStatusChoice = 'ARCHIVED' | 'ACTIVE';

/**
 * « Archiver le client ? » / « Réactiver le client ? » (2026-12-09): the one confirmation of the client list and of
 * the client's file, so both say the same reassuring words (data and history kept, reactivation later).
 */
@Component({
  selector: 'app-client-status-modal',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule],
  templateUrl: './client-status-modal.component.html',
  styleUrls: ['./client-status-modal.component.scss'],
})
export class ClientStatusModalComponent {
  @Input() status: ClientStatusChoice | null = null;
  /** First and last name, already shown as the coach reads them. */
  @Input() clientName = '';
  /** The change is being saved: buttons disabled, the window stays. */
  @Input() busy = false;

  @Output() closed = new EventEmitter<void>();
  @Output() confirmed = new EventEmitter<ClientStatusChoice>();

  get archiving(): boolean {
    return this.status === 'ARCHIVED';
  }

  get titleKey(): string {
    return this.archiving ? 'ARCHIVE_CLIENT_QUESTION' : 'REACTIVATE_CLIENT_QUESTION';
  }

  get descriptionKey(): string {
    return this.archiving ? 'ARCHIVED_CLIENT_DESCRIPTION' : 'REACTIVATE_CLIENT_DESCRIPTION';
  }

  get confirmKey(): string {
    return this.archiving ? 'ARCHIVE' : 'REACTIVATE';
  }

  get noteKey(): string {
    return this.archiving ? 'ARCHIVE_CLIENT_ALTERNATIVE' : 'ACTIVE_CLIENTS_PLAN_NOTE';
  }

  @HostListener('document:keydown.escape')
  close(): void {
    if (this.busy) return;
    this.closed.emit();
  }

  confirm(): void {
    if (this.busy || !this.status) return;
    this.confirmed.emit(this.status);
  }
}
