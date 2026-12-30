import { Component, ElementRef, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Client, ClientService, clientStatusErrorKey } from 'app/service/client.service';
import { ToastService } from 'app/service/toast.service';
import { Observable } from 'rxjs';
import { CoachGuideService } from 'app/service/coach-guide.service';
import { displayFullName, displayName } from '@shared/models/display-name';
import { ClientStatusChoice, ClientStatusModalComponent } from '../../client-status-modal/client-status-modal.component';
import { DeleteClientModalComponent } from '../../delete-client-modal/delete-client-modal.component';

/**
 * « ⋮ » of the client file (2026-12-09): archive, reactivate or remove the client, as from the client list, with the
 * same confirmations (nothing is erased). Since 2026-12-30 « Profil » is its first line (the header button took too
 * much room); in a team space it is the only one, since an assistant does not archive or remove clients. The file reads the client again after a change, or goes back to the list
 * after a removal.
 */
@Component({
  selector: 'app-client-file-actions',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule, ClientStatusModalComponent, DeleteClientModalComponent],
  template: `
    <div class="cfa">
      <button data-guide="client.more" type="button" class="hero-btn hero-btn--icon cfa__trigger" aria-haspopup="menu" [attr.aria-expanded]="menuOpen"
              [title]="'CLIENT_FILE_MORE_ACTIONS' | translate" [attr.aria-label]="'CLIENT_FILE_MORE_ACTIONS' | translate"
              (click)="toggleMenu($event)">
        <i-feather name="more-vertical"></i-feather>
      </button>
      <div class="cfa__menu" role="menu" *ngIf="menuOpen" (click)="$event.stopPropagation()">
        <button type="button" role="menuitem" data-test="cfa-profile" (click)="showProfile()">
          <i-feather name="user"></i-feather>{{ 'PROFILE' | translate }}
        </button>
        <ng-container *ngIf="manage">
        <i class="cfa__sep" aria-hidden="true"></i>
        <button type="button" role="menuitem" *ngIf="canReactivate" (click)="ask('ACTIVE')">
          <i-feather name="rotate-ccw"></i-feather>{{ 'REACTIVATE_CLIENT' | translate }}
        </button>
        <button data-guide="client.archive" type="button" role="menuitem" *ngIf="!archived" (click)="ask('ARCHIVED')">
          <i-feather name="archive"></i-feather>{{ 'ARCHIVE_CLIENT' | translate }}
        </button>
        <button type="button" role="menuitem" class="cfa__danger" (click)="askRemove()">
          <i-feather name="user-minus"></i-feather>{{ (client?.demo ? 'COACH_GUIDE.REMOVE_EXAMPLE' : 'DELETE_CLIENT') | translate }}
        </button>
        </ng-container>
      </div>
    </div>

    <app-client-status-modal
      *ngIf="pendingStatus"
      [status]="pendingStatus"
      [clientName]="fullName"
      [busy]="busy"
      (closed)="pendingStatus = null"
      (confirmed)="changeStatus($event)">
    </app-client-status-modal>

    <app-delete-client-modal
      [isVisible]="removeOpen"
      [clientName]="firstName"
      [example]="!!client?.demo"
      [busy]="busy"
      (onClose)="closeRemove()"
      (onConfirm)="remove()">
    </app-delete-client-modal>
  `,
  styles: [`
    :host { display: contents; }
    .cfa { position: relative; display: inline-flex; }
    .cfa__menu {
      position: absolute; top: calc(100% + 6px); inset-inline-end: 0; z-index: 60; min-width: 210px; padding: 6px;
      display: flex; flex-direction: column; gap: 2px; border: 1px solid light-dark(#e2e8f0, #24344c); border-radius: 12px;
      background: light-dark(#fff, #121e32); box-shadow: 0 16px 40px rgba(15, 23, 42, .16);
    }
    .cfa__menu button {
      display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border: 0; border-radius: 8px;
      background: transparent; color: light-dark(#334155, #d1d7e0); font-size: 13.5px; font-weight: 600; text-align: start;
      cursor: pointer;
    }
    .cfa__menu button:hover { background: light-dark(#f1f5f9, #10192a); }
    .cfa__menu i-feather { width: 16px; height: 16px; flex: 0 0 auto; }
    .cfa__menu .cfa__danger { color: light-dark(#b91c1c, #ff8275); }
    .cfa__sep { display: block; height: 1px; margin: 4px 6px; background: light-dark(#e2e8f0, #24344c); }
    .hero-btn {
      height: 40px; width: 40px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
      border: 1px solid light-dark(#dfe7ef, #223556); border-radius: 11px; background: light-dark(#fff, #121e32);
      color: light-dark(#07152f, #e8edf7); cursor: pointer; transition: border-color .15s, background .15s;
    }
    .hero-btn:hover { border-color: light-dark(#b9dcf0, #2d4c5d); background: light-dark(#f5fbff, #10192a); }
    .hero-btn i-feather { width: 16px; height: 16px; }
    @media (max-width: 900px) { .hero-btn { width: 42px; height: 42px; } }
  `],
})
export class ClientFileActionsComponent {
  @Input() client: Client | null = null;
  @Input() clientId = '';
  /** Archive, reactivate and remove are offered (not in a team space). « Profil » always is. */
  @Input() manage = true;

  /** « Profil »: the file opens the « Profil du client » panel. */
  @Output() openProfile = new EventEmitter<void>();
  /** The client was archived or reactivated: the file reads it again. */
  @Output() statusChanged = new EventEmitter<Client>();
  /** The client left the list: the file goes back to the client list. */
  @Output() removed = new EventEmitter<void>();

  menuOpen = false;
  pendingStatus: ClientStatusChoice | null = null;
  removeOpen = false;
  busy = false;

  constructor(
    private clientService: ClientService,
    private toast: ToastService,
    private translate: TranslateService,
    private host: ElementRef<HTMLElement>,
    private guide: CoachGuideService,
  ) {}

  get archived(): boolean {
    return !!this.client?.clientStatus && this.client.clientStatus !== 'ACTIVE';
  }

  /** As in the list: a former client (left, or joined another coach) cannot be reactivated by this coach. */
  get canReactivate(): boolean {
    return this.archived && !this.client?.formerClient;
  }

  get fullName(): string {
    return displayFullName(this.client?.firstName, this.client?.lastName) || this.client?.email || '';
  }

  get firstName(): string {
    return displayName((this.client?.firstName || this.client?.lastName || '').trim());
  }

  toggleMenu(event: Event): void {
    event.stopPropagation();
    this.menuOpen = !this.menuOpen;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (this.menuOpen && !this.host.nativeElement.contains(event.target as Node)) this.menuOpen = false;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.menuOpen = false;
  }

  showProfile(): void {
    this.menuOpen = false;
    this.openProfile.emit();
  }

  /** Also used by the « Réactiver » of the archived notice, so it asks the same question. */
  ask(status: ClientStatusChoice): void {
    this.menuOpen = false;
    if (status === 'ACTIVE' && !this.canReactivate) return;
    this.pendingStatus = status;
  }

  askRemove(): void {
    this.menuOpen = false;
    this.removeOpen = true;
  }

  closeRemove(): void {
    if (this.busy) return;
    this.removeOpen = false;
  }

  changeStatus(status: ClientStatusChoice): void {
    if (!this.clientId || this.busy) return;
    this.busy = true;
    const name = this.firstName;
    this.clientService.updateClientStatus(this.clientId, status).subscribe({
      next: (client) => {
        this.busy = false;
        this.pendingStatus = null;
        this.toast.success(this.translate.instant(status === 'ARCHIVED' ? 'CLIENT_ARCHIVED_TOAST' : 'CLIENT_REACTIVATED_TOAST', { name }));
        this.statusChanged.emit(client);
      },
      error: (error) => {
        this.busy = false;
        this.pendingStatus = null;
        // A readable message; a full plan opens the plan notice of the interceptor.
        const key = clientStatusErrorKey(error);
        if (key) this.toast.error(this.translate.instant(key));
      },
    });
  }

  /**
   * The client leaves the coach's lists; their account and history are not erased. The example client (2026-12-20) is
   * deleted with its sample data, as from « Premiers pas », which a coach may have hidden for good.
   */
  remove(): void {
    if (!this.clientId || this.busy) return;
    this.busy = true;
    const name = this.firstName;
    const done: Observable<unknown> = this.client?.demo ? this.guide.start('SCRATCH') : this.clientService.deleteClient(this.clientId);
    done.subscribe({
      next: () => {
        this.busy = false;
        this.removeOpen = false;
        this.toast.success(this.translate.instant(this.client?.demo ? 'COACH_GUIDE.EXAMPLE_REMOVED_TOAST' : 'CLIENT_REMOVED_TOAST', { name }));
        this.removed.emit();
      },
      error: () => {
        this.busy = false;
        this.toast.error(this.translate.instant('UNEXPECTED_ERROR_RETRY'));
      },
    });
  }
}
