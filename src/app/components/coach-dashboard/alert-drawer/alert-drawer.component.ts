import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, switchMap, catchError, of, map } from 'rxjs';
import { CoachDashboardService } from '../../../service/coach-dashboard.service';
import {
  DashboardAlertItem,
  DashboardAlertType,
  GROUP_MESSAGE_ALERT_TYPES,
  SNOOZABLE_ALERT_TYPES,
  WidgetStatus,
  alertTextKey,
} from '../../../models/coach-dashboard.model';
import { ChatBroadcastResult, ChatService, newRequestId } from '../../../service/chat.service';
import { DEFAULT_INACTIVE_DAYS } from '@shared/models/coach-defaults';
import { WidgetStateComponent } from '../shared/widget-state.component';
import { ALERT_ICONS, avatarTone, initials, relativeTime, shortDate } from '../shared/dashboard-format';

import { DisplayNamePipe } from 'app/pipes/display-name.pipe';
const PAGE_SIZE = 20;
/** « Écrire à ces clients » reads the whole list, 50 rows at a time (the server's page limit), 1 000 rows at most. */
const RECIPIENT_PAGE_SIZE = 50;
const RECIPIENT_MAX_PAGES = 20;
/** Same limit as a message of the Messages page. */
export const GROUP_MESSAGE_MAX_LENGTH = 5_000;

/** « ✓ Fait » of a row: being saved, done (out of the list for 3 days), or being cancelled. */
export type RowDone = 'saving' | 'done' | 'undoing';

/** « Écrire à ces clients »: reading who, writing, sending, sent, or failed. */
export type GroupState = 'loading' | 'ready' | 'sending' | 'sent' | 'error';

/** Common right drawer of the "To do" categories: loaded on demand, 20 rows at a time. */
@Component({
  selector: 'app-alert-drawer',
  standalone: true,
  imports: [DisplayNamePipe, CommonModule, FormsModule, TranslateModule, FeatherModule, WidgetStateComponent],
  templateUrl: './alert-drawer.component.html',
  styleUrl: './alert-drawer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertDrawerComponent implements OnChanges {
  @Input() type: DashboardAlertType | null = null;
  @Input() lang: string | undefined;
  /** The coach's « inactif » limit (Settings › Notifications, 2026-12-09), named in that category's text. */
  @Input() inactiveDays = DEFAULT_INACTIVE_DAYS;
  /**
   * 2026-12-28: « ✓ Fait » and « Écrire à ces clients », for the account owner only (never in a head coach's team space:
   * the server refuses them).
   */
  @Input() ownerActions = false;
  @Output() closed = new EventEmitter<void>();
  /** A client left or came back to the list (« Fait », « Annuler »): the dashboard reads its counts again. */
  @Output() changed = new EventEmitter<void>();

  get hintKey(): string {
    return this.type ? alertTextKey(this.type, 'HINT') : '';
  }

  @ViewChild('panel') panel?: ElementRef<HTMLElement>;

  status: WidgetStatus = 'loading';
  items: DashboardAlertItem[] = [];
  total = 0;
  loadingMore = false;
  loadMoreFailed = false;
  readonly brokenAvatars = new Set<string>();

  /** « ✓ Fait » (2026-12-28), by client. */
  readonly done = new Map<string, RowDone>();
  /** The rows whose « Fait » or « Annuler » failed (a short line under them). */
  readonly doneFailed = new Set<string>();

  /** « Écrire à ces clients » (2026-12-28): the composer under the header, null while closed. */
  group: GroupState | null = null;
  groupText = '';
  groupRecipients: string[] = [];
  groupResult: ChatBroadcastResult | null = null;
  groupErrorKey = '';
  readonly groupMaxLength = GROUP_MESSAGE_MAX_LENGTH;
  /** One sending = one requestId: « Envoyer » again after a network failure never sends twice. */
  private groupRequestId = '';
  private groupRequestKey = '';
  private groupLoad = 0;

  private page = 0;
  private readonly requests = new Subject<{ type: DashboardAlertType; page: number }>();
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private dashboard: CoachDashboardService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private chat: ChatService,
  ) {
    // switchMap: changing category cancels the previous request.
    this.requests
      .pipe(
        switchMap(({ type, page }) =>
          this.dashboard.getAlerts(type, page, PAGE_SIZE).pipe(
            map((result) => ({ result, page, failed: false })),
            catchError(() => of({ result: null, page, failed: true })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ result, page, failed }) => {
        this.loadingMore = false;
        if (failed || !result) {
          if (page === 0) this.status = 'error';
          else this.loadMoreFailed = true;
        } else {
          this.items = page === 0 ? result.items : [...this.items, ...result.items];
          this.total = result.total;
          this.page = page;
          this.status = 'ready';
        }
        this.cdr.markForCheck();
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['type'] && this.type) {
      this.reload();
      setTimeout(() => this.panel?.nativeElement.focus());
    }
  }

  get open(): boolean {
    return !!this.type;
  }

  get icon(): string {
    return this.type ? ALERT_ICONS[this.type] : 'list';
  }

  get hasMore(): boolean {
    return this.items.length < this.total;
  }

  reload(): void {
    if (!this.type) return;
    this.status = 'loading';
    this.items = [];
    this.total = 0;
    this.loadMoreFailed = false;
    this.done.clear();
    this.doneFailed.clear();
    this.resetGroup();
    this.requests.next({ type: this.type, page: 0 });
  }

  loadMore(): void {
    if (!this.type || this.loadingMore || !this.hasMore) return;
    this.loadingMore = true;
    this.loadMoreFailed = false;
    this.requests.next({ type: this.type, page: this.page + 1 });
  }

  close(): void {
    // A group message being sent: the drawer stays until its result shows.
    if (this.group === 'sending') return;
    this.resetGroup();
    this.closed.emit();
  }

  // ---- « ✓ Fait » (2026-12-28)

  get canMarkDone(): boolean {
    return this.ownerActions && !!this.type && SNOOZABLE_ALERT_TYPES.includes(this.type);
  }

  /** The number in the header: the clients still in the list (those marked « Fait » left it). */
  get remaining(): number {
    let out = 0;
    this.done.forEach((state) => {
      if (state !== 'saving') out++;
    });
    return Math.max(0, this.total - out);
  }

  doneState(item: DashboardAlertItem): RowDone | undefined {
    return this.done.get(item.clientId);
  }

  /** The client leaves this list for 3 days (they come back after, if the reason is still there). */
  markDone(item: DashboardAlertItem): void {
    const type = this.type;
    if (!type || !this.canMarkDone || this.done.has(item.clientId)) return;
    this.done.set(item.clientId, 'saving');
    this.doneFailed.delete(item.clientId);
    this.dashboard.snooze(type, item.clientId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (this.type !== type) return;
        this.done.set(item.clientId, 'done');
        this.changed.emit();
        this.cdr.markForCheck();
      },
      error: () => {
        if (this.type !== type) return;
        this.done.delete(item.clientId);
        this.doneFailed.add(item.clientId);
        this.cdr.markForCheck();
      },
    });
  }

  /** « Annuler »: the client is back in the list at once. */
  undoDone(item: DashboardAlertItem): void {
    const type = this.type;
    if (!type || this.done.get(item.clientId) !== 'done') return;
    this.done.set(item.clientId, 'undoing');
    this.doneFailed.delete(item.clientId);
    this.dashboard.unsnooze(type, item.clientId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (this.type !== type) return;
        this.done.delete(item.clientId);
        this.changed.emit();
        this.cdr.markForCheck();
      },
      error: () => {
        if (this.type !== type) return;
        this.done.set(item.clientId, 'done');
        this.doneFailed.add(item.clientId);
        this.cdr.markForCheck();
      },
    });
  }

  // ---- « Écrire à ces clients » (2026-12-28)

  get canWriteGroup(): boolean {
    return this.ownerActions && !!this.type && GROUP_MESSAGE_ALERT_TYPES.includes(this.type) && this.status === 'ready'
      && this.remaining > 0;
  }

  /** The number on the button: the clients still in the list (a late check-in may be twice the same client). */
  get groupCount(): number | null {
    if (!this.type) return null;
    if (this.type === 'CHECK_INS_OVERDUE') return this.hasMore ? null : this.recipientsOf(this.items).length;
    return this.remaining;
  }

  /** Opens the composer and reads the whole list (every page) to know who will receive it. */
  openGroup(): void {
    const type = this.type;
    if (!type || !this.canWriteGroup) return;
    this.group = 'loading';
    this.groupText = '';
    this.groupResult = null;
    this.groupErrorKey = '';
    this.groupRecipients = [];
    this.groupRequestId = '';
    this.groupRequestKey = '';
    if (!this.hasMore) {
      this.groupRecipients = this.recipientsOf(this.items);
      this.group = 'ready';
      return;
    }
    const load = ++this.groupLoad;
    const rows: DashboardAlertItem[] = [];
    const next = (page: number): void => {
      this.dashboard.getAlerts(type, page, RECIPIENT_PAGE_SIZE).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          if (load !== this.groupLoad || this.type !== type) return;
          rows.push(...result.items);
          const more = rows.length < result.total && result.items.length > 0 && page + 1 < RECIPIENT_MAX_PAGES;
          if (more) {
            next(page + 1);
            return;
          }
          this.groupRecipients = this.recipientsOf(rows);
          this.group = 'ready';
          this.cdr.markForCheck();
        },
        error: () => {
          if (load !== this.groupLoad) return;
          this.group = 'error';
          this.groupErrorKey = 'CDASH.GROUP.LOAD_ERROR';
          this.cdr.markForCheck();
        },
      });
    };
    next(0);
  }

  closeGroup(): void {
    if (this.group === 'sending') return;
    this.resetGroup();
  }

  private resetGroup(): void {
    this.groupLoad++;
    this.group = null;
    this.groupText = '';
    this.groupResult = null;
    this.groupErrorKey = '';
    this.groupRecipients = [];
  }

  get canSendGroup(): boolean {
    const text = this.groupText.trim();
    return (this.group === 'ready' || (this.group === 'error' && this.groupRecipients.length > 0))
      && !!text && this.groupText.length <= GROUP_MESSAGE_MAX_LENGTH && this.groupRecipients.length > 0;
  }

  /** Each client receives it in their own private conversation; {prénom} becomes their first name (server). */
  sendGroup(): void {
    if (!this.canSendGroup) return;
    const content = this.groupText.trim();
    const clientIds = [...this.groupRecipients];
    const key = JSON.stringify([content, clientIds]);
    if (key !== this.groupRequestKey || !this.groupRequestId) {
      this.groupRequestKey = key;
      this.groupRequestId = newRequestId();
    }
    this.group = 'sending';
    this.groupErrorKey = '';
    const load = this.groupLoad;
    this.chat.broadcastToClients({ content, clientIds, requestId: this.groupRequestId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (load !== this.groupLoad) return;
          this.groupResult = result;
          this.group = 'sent';
          this.cdr.markForCheck();
        },
        error: (err) => {
          if (load !== this.groupLoad) return;
          this.group = 'error';
          this.groupErrorKey = err?.status === 429 || err?.error?.code === 'CHAT_TOO_MANY_MESSAGES'
            ? 'CHAT_TOO_MANY_MESSAGES'
            : 'BROADCAST_ERROR';
          this.cdr.markForCheck();
        },
      });
  }

  /** Distinct clients of the rows, without those marked « Fait ». */
  private recipientsOf(rows: DashboardAlertItem[]): string[] {
    const ids = new Set<string>();
    for (const row of rows) {
      if (row.clientId && !this.done.has(row.clientId)) ids.add(row.clientId);
    }
    return [...ids];
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.open || this.group === 'sending') return;
    // Escape closes the composer first, then the drawer.
    if (this.group) {
      this.closeGroup();
      this.cdr.markForCheck();
      return;
    }
    this.close();
  }

  // ---- row content

  initialsOf = initials;

  tone(item: DashboardAlertItem): number {
    return avatarTone(item.clientId);
  }

  date(value?: string): string {
    return shortDate(value, this.lang);
  }

  ago(value?: string): string {
    return relativeTime(value, this.lang);
  }

  // ---- actions (existing pages and processes)

  /** Same assignment process as the client profile, client already selected. */
  assignProgram(item: DashboardAlertItem): void {
    this.go(['/clients/profil-client', item.clientId], { tab: 'workouts', openAssign: 'workout' });
  }

  assignNutrition(item: DashboardAlertItem): void {
    this.go(['/clients/profil-client', item.clientId], { tab: 'nutrition', openAssign: 'nutrition' });
  }

  viewProgram(item: DashboardAlertItem): void {
    this.go(['/clients/profil-client', item.clientId], { tab: 'workouts' });
  }

  viewProfile(item: DashboardAlertItem): void {
    this.go(['/clients/profil-client', item.clientId]);
  }

  review(item: DashboardAlertItem): void {
    this.go(['/forms/manage-checkins'], { assignmentId: item.assignmentId! });
  }

  message(item: DashboardAlertItem): void {
    this.go(['/chat'], item.conversationId ? { conversationId: item.conversationId } : { clientId: item.clientId });
  }

  trackByRow(_: number, item: DashboardAlertItem): string {
    return item.assignmentId || item.clientId;
  }

  private go(commands: string[], queryParams?: Record<string, string>): void {
    this.close();
    void this.router.navigate(commands, { queryParams });
  }
}
