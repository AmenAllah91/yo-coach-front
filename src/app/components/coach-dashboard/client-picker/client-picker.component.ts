import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subscription, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { Client, ClientService } from '../../../service/client.service';
import { CoachDashboardService } from '../../../service/coach-dashboard.service';
import { DashboardClientStats } from '../../../models/coach-dashboard.model';
import { displayFullName } from '@shared/models/display-name';
import { chunk, STATS_CHUNK } from '../../../template/client-list-order';
import { avatarTone, initials } from '../shared/dashboard-format';
import {
  PickerAction,
  PickerClient,
  daysSinceActivity,
  filterForPicker,
  moveHighlight,
  orderForPicker,
  pickerDestination,
} from './client-picker.rules';

interface PickerRow extends PickerClient {
  photo: string;
  client: Client;
}

const TITLES: Record<PickerAction, string> = {
  checkin: 'CDASH.PICKER.TITLE_CHECK_IN',
  workout: 'CDASH.PICKER.TITLE_PROGRAM',
  nutrition: 'CDASH.PICKER.TITLE_NUTRITION',
  message: 'CDASH.PICKER.TITLE_MESSAGE',
};

const NEXT_STEPS: Record<PickerAction, string> = {
  checkin: 'CDASH.PICKER.NEXT_CHECK_IN',
  workout: 'CDASH.PICKER.NEXT_PROGRAM',
  nutrition: 'CDASH.PICKER.NEXT_NUTRITION',
  message: 'CDASH.PICKER.NEXT_MESSAGE',
};

/**
 * « Nouveau › Pour un client » on the dashboard (2026-12-09): one small window to pick the client (search by name,
 * recently active clients first, arrows and Entrée), then the flow goes on where the client's profile does it
 * (check-in, programme or plan nutrition window) or in the conversation with that client.
 */
@Component({
  selector: 'app-client-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule],
  templateUrl: './client-picker.component.html',
  // The window of « L'assigner maintenant ? » (same overlay, card, field), plus the list.
  styleUrls: ['../post-create-assign/post-create-assign.component.scss', './client-picker.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientPickerComponent implements OnChanges {
  /** What follows the choice; null: closed. */
  @Input() action: PickerAction | null = null;
  /** From the « Premiers pas » guide (2026-12-20): the example client is left out, only a real client ticks the step. */
  @Input() realOnly = false;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('search') private searchInput?: ElementRef<HTMLInputElement>;

  private readonly router = inject(Router);
  private readonly clientService = inject(ClientService);
  private readonly dashboard = inject(CoachDashboardService);
  private readonly translate = inject(TranslateService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  status: 'loading' | 'ready' | 'error' = 'loading';
  rows: PickerRow[] = [];
  shown: PickerRow[] = [];
  query = '';
  highlighted = -1;

  private load?: Subscription;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['action'] || !this.action) return;
    this.query = '';
    this.applyQuery();
    this.loadClients();
    setTimeout(() => this.searchInput?.nativeElement.focus());
  }

  get titleKey(): string {
    return this.action ? TITLES[this.action] : '';
  }

  get nextStepKey(): string {
    return this.action ? NEXT_STEPS[this.action] : '';
  }

  get activeId(): string | null {
    return this.highlighted >= 0 && this.shown[this.highlighted] ? this.optionId(this.highlighted) : null;
  }

  optionId(index: number): string {
    return `client-picker-option-${index}`;
  }

  /** Active clients of the coach (read again at each opening), with their last activity for the order. */
  loadClients(): void {
    this.load?.unsubscribe();
    this.status = 'loading';
    const coachId = sessionStorage.getItem('userId') || '';
    this.load = this.clientService
      .getActiveClientsForAssignment(coachId, true)
      .pipe(
        map((clients) => (this.realOnly ? clients.filter((client) => !client.demo) : clients)),
        switchMap((clients) => {
          const parts = chunk(clients.map((client) => client.id), STATS_CHUNK);
          if (!parts.length) return of({ clients, stats: [] as DashboardClientStats[] });
          // Without the activity the list is still usable (by name).
          return forkJoin(parts.map((ids) => this.dashboard.getClientStats(ids).pipe(catchError(() => of([] as DashboardClientStats[]))))).pipe(
            map((lists) => ({ clients, stats: lists.flat() })),
          );
        }),
      )
      .subscribe({
        next: ({ clients, stats }) => {
          const last = new Map(stats.map((stat) => [stat.clientId, stat.lastActivityAt] as const));
          this.rows = orderForPicker(
            clients.map((client) => ({
              id: client.id,
              name: displayFullName(client.firstName, client.lastName) || client.email || '',
              email: client.email,
              lastActivityAt: last.has(client.id) ? last.get(client.id) : undefined,
              photo: this.photoOf(client),
              client,
            })),
          );
          this.status = 'ready';
          this.applyQuery();
          this.cdr.markForCheck();
        },
        error: () => {
          this.status = 'error';
          this.cdr.markForCheck();
        },
      });
  }

  onQueryChange(): void {
    this.applyQuery();
  }

  private applyQuery(): void {
    this.shown = filterForPicker(this.rows, this.query);
    this.highlighted = this.shown.length ? 0 : -1;
  }

  onKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        this.highlight(moveHighlight(this.highlighted, event.key === 'ArrowDown' ? 1 : -1, this.shown.length));
        break;
      case 'Home':
      case 'End':
        if (event.target === this.searchInput?.nativeElement) return; // moves the cursor in the field
        event.preventDefault();
        this.highlight(this.shown.length ? (event.key === 'Home' ? 0 : this.shown.length - 1) : -1);
        break;
      case 'Enter': {
        const row = this.shown[this.highlighted];
        if (!row) return;
        event.preventDefault();
        this.pick(row);
        break;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        this.close();
        break;
    }
  }

  highlight(index: number): void {
    this.highlighted = index;
    if (index < 0) return;
    setTimeout(() => this.host.nativeElement.querySelector(`#${this.optionId(index)}`)?.scrollIntoView({ block: 'nearest' }));
  }

  pick(row: PickerRow): void {
    if (!this.action) return;
    const target = pickerDestination(this.action, row.id);
    const toProfile = this.action !== 'message';
    this.close();
    void this.router.navigate(target.commands, {
      queryParams: target.queryParams,
      // The profile shows the client at once (as from the client list).
      state: toProfile ? { profileClient: row.client } : undefined,
    });
  }

  close(): void {
    this.load?.unsubscribe();
    this.closed.emit();
  }

  /** « Aujourd'hui », « Hier », « Il y a 3 j », « Jamais »; empty when not known. */
  lastActivity(row: PickerRow): string {
    if (row.lastActivityAt === undefined) return '';
    const days = daysSinceActivity(row.lastActivityAt);
    if (days === null) return this.translate.instant('LAST_ACTIVITY_NEVER');
    if (days === 0) return this.translate.instant('LAST_ACTIVITY_TODAY');
    if (days === 1) return this.translate.instant('LAST_ACTIVITY_YESTERDAY');
    return this.translate.instant('LAST_ACTIVITY_DAYS', { count: days });
  }

  initialsOf(row: PickerRow): string {
    return initials(row.name);
  }

  tone(row: PickerRow): number {
    return avatarTone(row.id);
  }

  onPhotoError(row: PickerRow): void {
    row.photo = '';
  }

  trackById(_: number, row: PickerRow): string {
    return row.id;
  }

  private photoOf(client: Client): string {
    const photo = String(client.avatarUrl || client.image || '').trim();
    return photo && photo.toLowerCase() !== 'not found' ? photo : '';
  }
}
