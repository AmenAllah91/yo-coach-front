import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CoachJoinRequest, JoinRequestService } from '../../../service/join-request.service';
import { ToastService } from '../../../service/toast.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { DisplayNamePipe } from '../../../pipes/display-name.pipe';
import { avatarTone, initials, relativeTime } from '../shared/dashboard-format';

const MAX_ROWS = 3;

/**
 * 2027-01-01: the people who signed up with the coach's link (or wait for a place), first on the Accueil, answered
 * right there (« Accepter » / « Refuser »), never hidden: a request nobody sees closes after 30 days. Shown only while
 * somebody waits; the full list stays in Clients › En attente › Demandes d'inscription.
 */
@Component({
  selector: 'app-join-requests-card',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslateModule, FeatherModule, DisplayNamePipe],
  templateUrl: './join-requests-card.component.html',
  styleUrls: ['../shared/widget-card.scss', './join-requests-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JoinRequestsCardComponent implements OnChanges {
  @Input() lang: string | undefined;
  /** Changes when the Accueil is read again: the list follows. */
  @Input() refreshKey = 0;
  /** A request was answered: the Accueil reads its figures again. */
  @Output() changed = new EventEmitter<void>();

  requests: CoachJoinRequest[] = [];
  busyId: string | null = null;

  private readonly joinRequests = inject(JoinRequestService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  ngOnChanges(): void {
    this.load();
  }

  get shown(): CoachJoinRequest[] {
    return this.requests.slice(0, MAX_ROWS);
  }

  load(): void {
    this.joinRequests.getRequests().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.requests = result?.requests ?? [];
        this.cdr.markForCheck();
      },
      error: () => undefined, // the « À traiter » figures stay; nothing to show here
    });
  }

  accept(request: CoachJoinRequest): void {
    if (this.busyId) return;
    this.busyId = request.id;
    this.cdr.markForCheck();
    this.joinRequests.accept(request.id).subscribe({
      next: () => {
        this.busyId = null;
        this.requests = this.requests.filter((r) => r.id !== request.id);
        this.toast.success(this.translate.instant('JOIN.ACCEPTED_TOAST', { name: request.clientName }));
        this.cdr.markForCheck();
        this.changed.emit();
      },
      error: (error) => {
        this.busyId = null;
        this.showError(error?.error?.code);
        this.load();
        this.changed.emit();
      },
    });
  }

  async decline(request: CoachJoinRequest): Promise<void> {
    if (this.busyId) return;
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.DECLINE_REQUEST_TITLE',
      text: 'CONFIRM_ACTION.DECLINE_REQUEST_TEXT',
      params: { name: request.clientName },
      confirm: 'JOIN.DECLINE',
      icon: 'user-x',
    });
    if (!confirmed || this.busyId) return;
    this.busyId = request.id;
    this.cdr.markForCheck();
    this.joinRequests.decline(request.id).subscribe({
      next: () => {
        this.busyId = null;
        this.requests = this.requests.filter((r) => r.id !== request.id);
        this.toast.success(this.translate.instant('JOIN.DECLINED_TOAST'));
        this.cdr.markForCheck();
        this.changed.emit();
      },
      error: (error) => {
        this.busyId = null;
        this.showError(error?.error?.code);
        this.load();
        this.changed.emit();
      },
    });
  }

  /** Same messages as Clients › En attente (CLIENT_LIMIT_REACHED: the upgrade notice comes from the interceptor). */
  private showError(code: string | undefined): void {
    if (code === 'CLIENT_LIMIT_REACHED') return;
    const key = code === 'JOIN_REQUEST_CLIENT_HAS_COACH' ? 'JOIN.ERROR_CLIENT_HAS_COACH'
      : code === 'JOIN_REQUEST_CONFIRMATION_NEEDED' ? 'JOIN.ERROR_CLIENT_MUST_CONFIRM'
      : code === 'JOIN_REQUEST_NOT_FOUND' ? 'JOIN.ERROR_REQUEST_GONE' : 'UNEXPECTED_ERROR_RETRY';
    this.toast.error(this.translate.instant(key));
  }

  when(request: CoachJoinRequest): string {
    return relativeTime(request.createdAt, this.lang);
  }

  initialsOf(name: string): string {
    return initials(name);
  }

  tone(request: CoachJoinRequest): number {
    return avatarTone(request.clientId);
  }

  trackById(_: number, request: CoachJoinRequest): string {
    return request.id;
  }
}
