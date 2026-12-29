import { CheckinWhenEditComponent } from '../checkin-when/checkin-when-edit.component';
import { CheckinsPausedComponent } from '../checkin-when/checkins-paused.component';
import { whenLine } from '../checkin-when/checkin-when';
import {Component, ElementRef, HostListener, OnInit, ViewChild, inject} from '@angular/core';
import {RouterModule} from '@angular/router';
import {CdkOverlayOrigin, ConnectedPosition, OverlayModule} from '@angular/cdk/overlay';
import {CommonModule} from "@angular/common";
import {FormsModule} from "@angular/forms";
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {catchError, finalize, forkJoin, from, map, mergeMap, Observable, of, switchMap, toArray} from 'rxjs';
import Swal from 'sweetalert2';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { UsersService } from '../../../service/users.service';
import { SectionLoaderComponent } from '@shared/components/section-loader/section-loader.component';
import {
  AssignmentsApiService, AssignmentStatus, CheckinBulkResult, CheckinPreview, CheckinPreviewItem,
  FormAssignment, PageResponse, checkinHasAnswers,
} from '../services/assignments-api.service';
import { CheckinInboxService } from '../../../service/checkin-inbox.service';
import { FormsApiService, SendingPaused } from '../services/forms-api.service';
import { CheckinDetailComponent, CheckinReviewed } from '../checkin-detail/checkin-detail.component';
import {ClientService} from "../../../service/client.service";
import {ActivatedRoute, Router} from '@angular/router';
import { intlLocale } from '@shared/i18n/app-lang';
import { ClientScheduleItemDto } from '../../../models/client-schedule.model';
import { plannedSendDate, sendDate } from '../schedule-rhythm';

import { displayFullName } from '@shared/models/display-name';
import { goBackInApp } from '../../../service/back-navigation.service';
import { PaginationComponent } from '@shared/components/pagination/pagination.component';
/** « scheduled » (2026-12-09): the sends not made yet, every client (CE GET /client-schedules/upcoming). */
export type CheckinTab = 'to_review' | 'overdue' | 'pending' | 'reviewed' | 'scheduled';
/** missed = late by more than MISSED_AFTER_DAYS days: folded under the late list (CE CheckinInboxService). */
export type RowStatus = 'to_review' | 'overdue' | 'missed' | 'due_today' | 'upcoming' | 'no_due' | 'reviewed' | 'scheduled';

export interface CheckinRow {
  id: string;
  clientId: string;
  name: string;
  avatar?: string;
  formId: string;
  formName: string;
  status: RowStatus;
  tab: CheckinTab;
  dueAt?: string;
  submittedAt?: string;
  reviewedAt?: string;
  coachFeedback?: string;
  /** When the client read the comment (CE feedbackSeenAt); none: not read yet. */
  feedbackSeenAt?: string;
  /** Last « Relancer » (CE nudgedAt): the server sends one notification a day at most per check-in. */
  nudgedAt?: string;
  /** Days late (overdue), days waiting (to review), days left (upcoming). */
  days: number;
  /** A send not made yet (« Programmés »): {@code id} is the plan's, {@code dueAt} when it leaves. */
  planned?: ClientScheduleItemDto;
  /**
   * G5 2026-12-25: holds the client's answers (sent back for a correction): never withdrawn, the server refuses it.
   */
  hasAnswers?: boolean;
}

/** A client in the client filter (id '' = all clients). */
export interface ClientOption {
  id: string;
  name: string;
  avatar?: string;
}

/** The opened check-in: its questions and the client's answers, loaded on opening. */

/** Check-ins per page: each line says who sent it (photo + name) and which check-in it is. */
const ROWS_PER_PAGE = 25;
/** From two weeks on, a wait reads in weeks, months or years (« 9 months », not « 272 days »). */
const LONG_WAIT_DAYS = 14;
/** Same rule as CE CheckinInboxService.MISSED_AFTER_DAYS. */
export const MISSED_AFTER_DAYS = 7;
/** Open check-ins read at once per status: beyond, the page says the list is cut. */
const OPEN_LIMIT = 500;
const REVIEWED_LIMIT = 100;
const DAY = 24 * 60 * 60 * 1000;
/** An answer waiting this many days reads orange, then red: the coach sees who is kept waiting. */
const WAIT_WARN_DAYS = 2;
const WAIT_LATE_DAYS = 5;
/** Answers shown on a line: the alerts and the changes first. */
const PREVIEW_CHIPS = 3;
/** Reminders sent at the same time when several check-ins are ticked. */
const REMIND_PARALLEL = 4;

/** What happened to one « Relancer » (CE POST /assignments/{id}/nudge: 409 = already today, 503 = notifications down). */
type RemindOutcome = 'sent' | 'already' | 'unavailable' | 'failed';
const REMIND_MESSAGES: Record<RemindOutcome, string> = {
  sent: 'CHK_REMIND_SENT',
  already: 'CHK_REMIND_ALREADY',
  unavailable: 'CHK_REMIND_UNAVAILABLE',
  failed: 'CHK_REMIND_ERROR',
};

@Component({
  selector: 'app-manage-checkins',
  standalone: true,
  imports: [PaginationComponent, CommonModule, FormsModule, RouterModule, OverlayModule, TranslateModule, SectionLoaderComponent, CheckinDetailComponent, CheckinWhenEditComponent, CheckinsPausedComponent],
  templateUrl: './manage-checkins.component.html',
  styleUrl: './manage-checkins.component.scss'
})
export class ManageCheckinsComponent implements OnInit {

  activeTab: CheckinTab = 'to_review';
  /** The chosen client ('' = all clients). */
  clientFilter = '';
  formFilter = '';

  // Client filter: a list with a search inside
  clientPickerOpen = false;
  clientSearch = '';
  clientActiveIndex = 0;
  /** At least as wide as the button, wide enough for long names. */
  clientPickerWidth = 280;
  /** Under the button, above it when the screen has no room below. */
  readonly clientPickerPositions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
  ];
  @ViewChild('clientOrigin') private clientOrigin?: CdkOverlayOrigin;
  @ViewChild('clientSearchField') private clientSearchField?: ElementRef<HTMLInputElement>;
  currentPage = 1;
  readonly rowsPerPage = ROWS_PER_PAGE;

  tabs: { id: CheckinTab; labelKey: string; hintKey: string }[] = [
    { id: 'to_review', labelKey: 'CHK_TAB_TO_REVIEW', hintKey: 'CHK_TAB_TO_REVIEW_HINT' },
    { id: 'overdue', labelKey: 'CHK_TAB_OVERDUE', hintKey: 'CHK_TAB_OVERDUE_HINT' },
    { id: 'pending', labelKey: 'CHK_TAB_PENDING', hintKey: 'CHK_TAB_PENDING_HINT' },
    { id: 'reviewed', labelKey: 'CHK_TAB_REVIEWED', hintKey: 'CHK_TAB_REVIEWED_HINT' },
    { id: 'scheduled', labelKey: 'CHK_TAB_SCHEDULED', hintKey: 'CHK_TAB_SCHEDULED_HINT' },
  ];

  rows: CheckinRow[] = [];
  /** The rows show once their client and form names are known (not the raw ids); a loader before. */
  listReady = false;
  error: string | null = null;
  /** A status had more check-ins than read at once: the oldest ones are not all listed. */
  truncated = false;

  // Opened check-in
  selected: CheckinRow | null = null;
  /** The opened check-in (answers, comment, review): the same component as the client profile's. */
  @ViewChild(CheckinDetailComponent) private detailView?: CheckinDetailComponent;
  @ViewChild('modalContent') private modalContent?: ElementRef<HTMLElement>;
  /** Withdrawing or reminding the opened check-in. */
  saving = false;
  actionError: string | null = null;

  private assignments = new Map<string, FormAssignment>();
  private clientNames = new Map<string, { name: string; avatar?: string }>();
  private formNames = new Map<string, string>();
  private pendingAssignmentId: string | null = null;

  /** Missed check-ins (late by more than a week): folded at the bottom of the late list. */
  missedOpen = false;
  /** Ticked check-ins, for the actions on several at once (one tab at a time). */
  selectedIds = new Set<string>();
  bulkBusy = false;
  bulkMessage: string | null = null;
  /** Check-ins whose reminder is being sent. */
  private reminding = new Set<string>();

  /** Short previews of answered check-ins (null: none for this one). */
  private previews = new Map<string, CheckinPreview | null>();
  private previewsLoading = new Set<string>();
  /** An older server without /owner/previews: no more requests. */
  private previewsUnavailable = false;

  constructor(
    private assignmentsApi: AssignmentsApiService,
    private formsApi: FormsApiService,
    private clientService: ClientService,
    private translate: TranslateService,
    private usersService: UsersService,
    private route: ActivatedRoute,
    private router: Router,
    private inbox: CheckinInboxService,
  ) {}

  /** The site's question window (« Retirer », « Arrêter »): same look as every delete of the site. */
  private readonly confirmDialog = inject(ConfirmDialogService);

  ngOnInit(): void {
    this.pendingAssignmentId = this.route.snapshot.queryParamMap.get('assignmentId');
    this.loadAssignments(true);
    // « Envois en pause » (2026-12-22): read once, an error reads as not paused.
    this.formsApi.getSendingPaused().subscribe((state) => (this.sendingPaused = state));
  }

  /** Automatic sends on hold for the coach's account (2026-12-22). */
  sendingPaused: SendingPaused | null = null;

  get isSendingPaused(): boolean {
    return !!this.sendingPaused?.paused;
  }

  /** « Julie » for « Julie Martin ». */
  private firstNameOf(row: CheckinRow): string {
    return (row.name || '').trim().split(/\s+/)[0] || '';
  }

  /** When a planned send leaves, in the client's day and hour (« (heure de Julie) » when the coach's differs). */
  private plannedDate(row: CheckinRow): string {
    return row.planned
      ? plannedSendDate(this.translate, row.planned, this.firstNameOf(row), this.translate.currentLang)
      : sendDate(row.dueAt, this.translate.currentLang);
  }

  goBack(): void { goBackInApp('/coach-dashboard'); }

  // ───────────────────────── Loading ─────────────────────────

  /**
   * Each status is read on its own (one page of everything cut the oldest unreviewed check-ins once a coach had a
   * few hundred): all the open ones, the latest reviewed ones. Active clients only (2026-11-23): an archived client's
   * check-ins stay in their profile, not here, so the lists match the menu badge and the dashboard.
   */
  loadAssignments(chooseTab = false): void {
    this.error = null;
    const page = (status: AssignmentStatus, size: number, sortBy: string, direction: 'ASC' | 'DESC') =>
      this.assignmentsApi.pageOwnerAssignmentsByAssigneeIdStatuses(0, size, sortBy, direction, undefined, [status], undefined, true, false, true);

    // The sends to come (2026-12-09): an older server without the list shows an empty « Programmés » tab.
    const upcoming$ = this.formsApi.getUpcomingSends().pipe(catchError(() => of([] as ClientScheduleItemDto[])));

    forkJoin([
      forkJoin([
        page('SUBMITTED', OPEN_LIMIT, 'submittedAt', 'ASC'),
        page('ASSIGNED', OPEN_LIMIT, 'dueAt', 'ASC'),
        page('OPENED', OPEN_LIMIT, 'dueAt', 'ASC'),
        page('REVIEWED', REVIEWED_LIMIT, 'reviewedAt', 'DESC'),
      ]),
      upcoming$,
    ]).pipe(
      switchMap(([pages, upcoming]: [PageResponse<FormAssignment>[], ClientScheduleItemDto[]]) => {
        const [submitted, assigned, opened] = pages;
        this.truncated = [submitted, assigned, opened].some(p => (p.totalElements ?? 0) > (p.content?.length ?? 0));
        const all = pages.flatMap(p => p.content ?? []);
        const planned = (upcoming ?? []).filter(p => !!p?.id && !!p.assigneeId);
        // The server gives the title of a planned send: no need to read its form.
        planned.forEach(p => { if (p.formId && p.formTitle && !this.formNames.has(p.formId)) this.formNames.set(p.formId, p.formTitle); });
        return this.loadNames([...all, ...planned]).pipe(map(() => ({ all, planned })));
      }),
      finalize(() => (this.listReady = true)),
    ).subscribe({
      next: ({ all, planned }) => {
        this.assignments = new Map(all.map(a => [a.id, a]));
        this.rows = [...all.map(a => this.toRow(a)), ...planned.map(p => this.toPlannedRow(p))];
        this.dropStaleSelection();
        if (chooseTab) this.activeTab = this.firstUsefulTab();
        this.openPendingAssignment();
        this.loadClientPhotos();
        this.publishCounts();
        this.loadVisiblePreviews();
      },
      error: (err) => {
        this.error = err?.error?.message ?? this.translate.instant('LOAD_ASSIGNMENTS_ERROR');
      },
    });
  }

  /** The client and form names, read once (the coach's clients in one request, the forms one by one). */
  private loadNames(assignments: { assigneeId?: string | null; formId?: string | null }[]): Observable<unknown> {
    const clientIds = Array.from(new Set(assignments.map(a => a.assigneeId).filter(id => id && !this.clientNames.has(id))));
    const formIds = Array.from(new Set(assignments.map(a => a.formId).filter(id => id && !this.formNames.has(id))));
    const coachId = sessionStorage.getItem('userId') || '';

    // A client missing from the coach's list (moved to another coach) is still asked on its own.
    const clients$ = !clientIds.length ? of([]) : (coachId
      ? this.clientService.getListClientsByCoachWithoutPagination(coachId, true).pipe(
        map((res: any) => (Array.isArray(res) ? res : res?.content ?? []) as any[]),
        catchError(() => of([] as any[])),
      )
      : of([] as any[])
    ).pipe(
      switchMap((known: any[]) => {
        const knownIds = new Set(known.map((c: any) => String(c?.id)));
        const missing = clientIds.filter(id => !knownIds.has(String(id)));
        return missing.length
          ? forkJoin(missing.map(id => this.clientService.getClientById(id, true).pipe(catchError(() => of(null)))))
            .pipe(map(extra => [...known, ...extra.filter(Boolean)]))
          : of(known);
      }),
    );

    const forms$ = formIds.length
      ? forkJoin(formIds.map(id => this.formsApi.getFormById(id, true).pipe(catchError(() => of(null)))))
      : of([]);

    return forkJoin([clients$, forms$]).pipe(map(([clients, forms]: any[]) => {
      (clients ?? []).forEach((c: any) => {
        if (!c?.id) return;
        const name = displayFullName(c.firstName, c.lastName);
        const avatar = String(c.avatarUrl || c.avatar || c.image || '').trim();
        this.clientNames.set(String(c.id), { name, avatar: avatar && avatar.toLowerCase() !== 'not found' ? avatar : undefined });
      });
      (forms ?? []).forEach((f: any) => {
        if (!f?.id) return;
        this.formNames.set(String(f.id), f.title ?? f.name ?? '');
      });
    }));
  }

  /** Photos fill in once the list shows (shared with the other client pages, fetched once per hour). */
  private loadClientPhotos(): void {
    const clientIds = Array.from(new Set(this.rows.map(r => r.clientId).filter(Boolean)));
    if (!clientIds.length) return;
    forkJoin(clientIds.map(id => this.usersService.getAvatarUrl(String(id)))).subscribe((photos) => {
      const photoMap = new Map<string, string>();
      clientIds.forEach((id, index) => { if (photos[index]) photoMap.set(id, photos[index]); });
      this.rows = this.rows.map(row => photoMap.has(row.clientId) ? { ...row, avatar: photoMap.get(row.clientId) } : row);
      if (this.selected && photoMap.has(this.selected.clientId)) this.selected.avatar = photoMap.get(this.selected.clientId);
    });
  }

  private toRow(a: FormAssignment): CheckinRow {
    const client = this.clientNames.get(String(a.assigneeId));
    const status = this.statusOf(a);
    const today = this.startOfDay(new Date()).getTime();
    let days = 0;
    if (status === 'to_review' && a.submittedAt) days = Math.round((today - this.startOfDay(new Date(a.submittedAt)).getTime()) / DAY);
    else if (a.dueAt) days = Math.round(Math.abs(this.startOfDay(new Date(a.dueAt)).getTime() - today) / DAY);
    return {
      id: a.id,
      clientId: String(a.assigneeId ?? ''),
      name: client?.name || this.translate.instant('CHK_UNKNOWN_CLIENT'),
      avatar: client?.avatar,
      formId: String(a.formId ?? ''),
      formName: this.formNames.get(String(a.formId)) || a.formName || this.translate.instant('CHK_DELETED_FORM'),
      status,
      tab: this.tabOf(status),
      dueAt: a.dueAt,
      submittedAt: a.submittedAt,
      reviewedAt: a.reviewedAt ?? undefined,
      coachFeedback: a.coachFeedback ?? undefined,
      feedbackSeenAt: a.feedbackSeenAt ?? undefined,
      nudgedAt: a.nudgedAt ?? undefined,
      days,
      hasAnswers: checkinHasAnswers(a),
    };
  }

  /** A send not made yet: on the « Programmés » tab, on the day it leaves (2026-12-09). */
  private toPlannedRow(p: ClientScheduleItemDto): CheckinRow {
    const client = this.clientNames.get(String(p.assigneeId));
    const today = this.startOfDay(new Date()).getTime();
    return {
      id: p.id,
      clientId: String(p.assigneeId ?? ''),
      name: client?.name || this.translate.instant('CHK_UNKNOWN_CLIENT'),
      avatar: client?.avatar,
      formId: String(p.formId ?? ''),
      formName: p.formTitle || this.formNames.get(String(p.formId)) || this.translate.instant('CHK_DELETED_FORM'),
      status: 'scheduled',
      tab: 'scheduled',
      dueAt: p.dueAt,
      days: p.dueAt ? Math.max(0, Math.round((this.startOfDay(new Date(p.dueAt)).getTime() - today) / DAY)) : 0,
      planned: p,
    };
  }

  private statusOf(a: FormAssignment): RowStatus {
    if (a.status === 'REVIEWED') return 'reviewed';
    if (a.status === 'SUBMITTED' || a.submittedAt) return 'to_review';
    if (!a.dueAt) return 'no_due';
    const due = this.startOfDay(new Date(a.dueAt)).getTime();
    const today = this.startOfDay(new Date()).getTime();
    if (due === today) return 'due_today';
    if (due > today) return 'upcoming';
    return Math.round((today - due) / DAY) > MISSED_AFTER_DAYS ? 'missed' : 'overdue';
  }

  private tabOf(status: RowStatus): CheckinTab {
    if (status === 'scheduled') return 'scheduled';
    if (status === 'to_review' || status === 'overdue' || status === 'reviewed') return status;
    if (status === 'missed') return 'overdue';
    return 'pending';
  }

  private startOfDay(d: Date): Date {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }

  /** The page opens on the work to do: answers to read first, then late check-ins. */
  private firstUsefulTab(): CheckinTab {
    const counts = this.counts;
    if (counts.to_review) return 'to_review';
    if (counts.overdue) return 'overdue';
    if (counts.pending) return 'pending';
    return counts.reviewed ? 'reviewed' : counts.scheduled ? 'scheduled' : 'to_review';
  }

  /** A link to a check-in (dashboard, notification) opens it, even when it is not in the loaded lists. */
  private openPendingAssignment(): void {
    const id = this.pendingAssignmentId;
    if (!id) return;
    this.pendingAssignmentId = null;
    this.router.navigate([], { relativeTo: this.route, queryParams: { assignmentId: null }, queryParamsHandling: 'merge', replaceUrl: true });

    const row = this.rows.find(r => r.id === id);
    if (row) {
      this.showRow(row);
      return;
    }
    this.assignmentsApi.getById(id).pipe(
      switchMap(a => this.loadNames([a]).pipe(map(() => a))),
      catchError(() => of(null)),
    ).subscribe(a => {
      if (!a || a.status === 'CANCELED') return;
      this.assignments.set(a.id, a);
      const added = this.toRow(a);
      this.rows = [...this.rows, added];
      this.showRow(added);
    });
  }

  private showRow(row: CheckinRow): void {
    this.activeTab = row.tab;
    this.currentPage = 1;
    this.openCheckIn(row);
  }

  // ───────────────────────── List ─────────────────────────

  /** The forms of the listed check-ins, for the form filter. */
  get formOptions(): { id: string; name: string }[] {
    const seen = new Map<string, string>();
    this.rows.forEach(r => { if (r.formId && !seen.has(r.formId)) seen.set(r.formId, r.formName); });
    return Array.from(seen, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The clients of the listed check-ins (all tabs), by name, for the client filter. */
  get clientOptions(): ClientOption[] {
    const seen = new Map<string, ClientOption>();
    this.rows.forEach(r => {
      if (!r.clientId) return;
      const known = seen.get(r.clientId);
      if (!known) seen.set(r.clientId, { id: r.clientId, name: r.name, avatar: r.avatar });
      else if (!known.avatar && r.avatar) known.avatar = r.avatar;
    });
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The list under the search: « All clients » first while nothing is typed, then the clients whose name matches. */
  get pickerOptions(): ClientOption[] {
    const q = this.normalize(this.clientSearch.trim());
    const clients = this.clientOptions.filter(c => !q || this.normalize(c.name).includes(q));
    return q ? clients : [{ id: '', name: '' }, ...clients];
  }

  /** The chosen client, still named when their last check-in just left the list. */
  get selectedClient(): ClientOption | null {
    if (!this.clientFilter) return null;
    const option = this.clientOptions.find(c => c.id === this.clientFilter);
    if (option) return option;
    const known = this.clientNames.get(this.clientFilter);
    return { id: this.clientFilter, name: known?.name || this.translate.instant('CHK_UNKNOWN_CLIENT'), avatar: known?.avatar };
  }

  trackClient(_: number, c: ClientOption): string { return c.id; }

  /** Rows matching the client and the form filters, all tabs. */
  private get matchingRows(): CheckinRow[] {
    return this.rows.filter(r =>
      (!this.formFilter || r.formId === this.formFilter) &&
      (!this.clientFilter || r.clientId === this.clientFilter));
  }

  private normalize(value: string): string {
    return (value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  /** Tab counts: the late tab counts 1 to 7 days only (the missed ones have their own fold). */
  get counts(): Record<CheckinTab, number> & { missed: number } {
    const acc = { to_review: 0, overdue: 0, pending: 0, reviewed: 0, scheduled: 0, missed: 0 };
    this.matchingRows.forEach(r => (r.status === 'missed' ? acc.missed++ : acc[r.tab]++));
    return acc;
  }

  /** The line under the title: what waits on the coach, each part opening its list. Follows the filters, like the tabs. */
  get summaryParts(): { key: string; n: number; tab: CheckinTab; missed?: boolean; tone: string }[] {
    const c = this.counts;
    return [
      { key: c.to_review === 1 ? 'CHK_SUMMARY_TO_REVIEW_ONE' : 'CHK_SUMMARY_TO_REVIEW', n: c.to_review, tab: 'to_review' as CheckinTab, tone: 'review' },
      { key: c.overdue === 1 ? 'CHK_SUMMARY_OVERDUE_ONE' : 'CHK_SUMMARY_OVERDUE', n: c.overdue, tab: 'overdue' as CheckinTab, tone: 'late' },
      { key: c.missed === 1 ? 'CHK_SUMMARY_MISSED_ONE' : 'CHK_SUMMARY_MISSED', n: c.missed, tab: 'overdue' as CheckinTab, missed: true, tone: 'missed' },
    ].filter(part => part.n > 0);
  }

  openSummaryPart(part: { tab: CheckinTab; missed?: boolean }): void {
    this.setTab(part.tab);
    if (part.missed) this.missedOpen = true;
  }

  /** Unanswered late check-ins in a row, per client and check-in: rebuilt when the list changes. */
  private streakRows: CheckinRow[] | null = null;
  private streaks = new Map<string, number>();
  private lastAnswers = new Map<string, number>();

  /**
   * How many check-ins of this kind the client let pass in a row (late, no answer, since their last answer).
   * Shown from 2 on: one forgotten check-in happens, two in a row is a client drifting away.
   */
  missedInARow(row: CheckinRow): number {
    if (row.status !== 'overdue' && row.status !== 'missed') return 0;
    if (this.streakRows !== this.rows) {
      this.streakRows = this.rows;
      this.computeStreaks(this.rows);
    }
    const key = this.streakKey(row);
    // A check-in let pass before the client's last answer is not part of the current run.
    if (this.dueTime(row) <= (this.lastAnswers.get(key) ?? 0)) return 0;
    const n = this.streaks.get(key) ?? 0;
    return n >= 2 ? n : 0;
  }

  private streakKey(row: CheckinRow): string {
    return row.clientId + '|' + row.formId;
  }

  private dueTime(row: CheckinRow): number {
    return row.dueAt ? new Date(row.dueAt).getTime() : 0;
  }

  private computeStreaks(rows: CheckinRow[]): void {
    const time = (iso?: string) => (iso ? new Date(iso).getTime() : 0);
    const lastAnswer = new Map<string, number>();
    rows.forEach(r => {
      if (r.status !== 'to_review' && r.status !== 'reviewed') return;
      const t = this.dueTime(r) || time(r.submittedAt);
      const key = this.streakKey(r);
      if (t > (lastAnswer.get(key) ?? 0)) lastAnswer.set(key, t);
    });
    const streaks = new Map<string, number>();
    rows.forEach(r => {
      if (r.status !== 'overdue' && r.status !== 'missed') return;
      const key = this.streakKey(r);
      if (this.dueTime(r) > (lastAnswer.get(key) ?? 0)) streaks.set(key, (streaks.get(key) ?? 0) + 1);
    });
    this.streaks = streaks;
    this.lastAnswers = lastAnswer;
  }

  get hasFilter(): boolean {
    return !!this.clientFilter || !!this.formFilter;
  }

  private sortRows(rows: CheckinRow[], tab: CheckinTab): CheckinRow[] {
    const time = (iso?: string) => (iso ? new Date(iso).getTime() : Number.MAX_SAFE_INTEGER);
    switch (tab) {
      case 'to_review': return rows.sort((a, b) => time(a.submittedAt) - time(b.submittedAt));
      case 'overdue': return rows.sort((a, b) => time(b.dueAt) - time(a.dueAt));
      case 'pending': return rows.sort((a, b) => time(a.dueAt) - time(b.dueAt));
      case 'reviewed': return rows.sort((a, b) => -(time(a.reviewedAt ?? a.submittedAt) - time(b.reviewedAt ?? b.submittedAt)));
      case 'scheduled': return rows.sort((a, b) => time(a.dueAt) - time(b.dueAt));
    }
  }

  /**
   * The tab's rows in working order: oldest answers first, most recent lateness first (the ones still worth chasing),
   * nearest due first, latest review first. Missed check-ins are not in the late list.
   */
  get filteredRows(): CheckinRow[] {
    return this.sortRows(this.matchingRows.filter(r => r.tab === this.activeTab && r.status !== 'missed'), this.activeTab);
  }

  /** Missed check-ins, most recent lateness first. */
  get missedRows(): CheckinRow[] {
    const time = (iso?: string) => (iso ? new Date(iso).getTime() : 0);
    return this.matchingRows.filter(r => r.status === 'missed').sort((a, b) => time(b.dueAt) - time(a.dueAt));
  }

  /** The order « Next » follows in the opened check-in: the list's order. */
  private get queueRows(): CheckinRow[] {
    return this.selected?.status === 'missed' ? this.missedRows : this.filteredRows;
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredRows.length / ROWS_PER_PAGE));
  }

  get safePage(): number {
    return Math.min(this.currentPage, this.totalPages);
  }

  get paginatedRows(): CheckinRow[] {
    const start = (this.safePage - 1) * ROWS_PER_PAGE;
    return this.filteredRows.slice(start, start + ROWS_PER_PAGE);
  }

  trackRow(_: number, row: CheckinRow): string { return row.id; }

  /** The menu badge follows the page at once (answers to read, whatever the filters). */
  private publishCounts(): void {
    const c = { toReview: 0, overdue: 0, missed: 0, sent: 0 };
    this.rows.forEach(r => {
      if (r.status === 'to_review') c.toReview++;
      else if (r.status === 'overdue') c.overdue++;
      else if (r.status === 'missed') c.missed++;
      else if (r.tab === 'pending') c.sent++;
    });
    this.inbox.set(c);
  }

  setTab(tab: CheckinTab): void {
    if (tab !== this.activeTab) this.clearSelection();
    this.activeTab = tab;
    this.currentPage = 1;
    this.loadVisiblePreviews();
  }

  onClientFilter(clientId: string): void {
    this.clientFilter = clientId;
    this.closeClientPicker();
    this.currentPage = 1;
    this.loadVisiblePreviews();
  }

  toggleClientPicker(): void {
    if (this.clientPickerOpen) {
      this.closeClientPicker();
      return;
    }
    this.clientPickerWidth = Math.max(280, this.clientOrigin?.elementRef.nativeElement.offsetWidth ?? 0);
    this.clientPickerOpen = true;
    this.clientSearch = '';
    // The chosen client is lit when the list opens.
    this.clientActiveIndex = Math.max(0, this.pickerOptions.findIndex(c => c.id === this.clientFilter));
    setTimeout(() => {
      this.clientSearchField?.nativeElement.focus();
      this.scrollActiveClientIntoView();
    });
  }

  closeClientPicker(): void {
    this.clientPickerOpen = false;
    this.clientSearch = '';
  }

  onClientSearch(value: string): void {
    this.clientSearch = value;
    this.clientActiveIndex = 0;
  }

  /** ↑ ↓ move in the list, Enter picks, Escape closes. */
  onClientSearchKeydown(event: KeyboardEvent): void {
    const options = this.pickerOptions;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (!options.length) return;
        this.clientActiveIndex = (this.clientActiveIndex + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        this.scrollActiveClientIntoView();
        return;
      case 'Enter': {
        event.preventDefault();
        const option = options[this.clientActiveIndex];
        if (option) {
          this.onClientFilter(option.id);
          this.focusClientTrigger();
        }
        return;
      }
      case 'Escape':
      case 'Tab':
        event.preventDefault();
        event.stopPropagation();
        this.closeClientPicker();
        this.focusClientTrigger();
        return;
    }
  }

  /** The list is shown at the end of the page: the keyboard comes back to the button when it closes. */
  private focusClientTrigger(): void {
    setTimeout(() => this.clientOrigin?.elementRef.nativeElement.focus());
  }

  private scrollActiveClientIntoView(): void {
    setTimeout(() => document.getElementById('ck-client-opt-' + this.clientActiveIndex)?.scrollIntoView({ block: 'nearest' }));
  }

  /** A click outside the client list closes it (the button itself toggles it). */
  onClientPickerOutsideClick(event: MouseEvent): void {
    const target = event.target as Node | null;
    if (target && this.clientOrigin?.elementRef.nativeElement.contains(target)) return;
    this.closeClientPicker();
  }

  onClientPhotoError(clientId: string): void {
    this.rows.forEach(r => { if (r.clientId === clientId) r.avatar = undefined; });
    const known = this.clientNames.get(clientId);
    if (known) known.avatar = undefined;
  }

  onFormFilter(value: string): void {
    this.formFilter = value;
    this.currentPage = 1;
    this.loadVisiblePreviews();
  }

  clearFilters(): void {
    this.clientFilter = '';
    this.formFilter = '';
    this.currentPage = 1;
    this.loadVisiblePreviews();
  }

  goToPage(p: number): void {
    this.currentPage = p;
    this.loadVisiblePreviews();
  }

  // ───────────────────────── Previews ─────────────────────────

  preview(row: CheckinRow): CheckinPreview | null {
    return this.previews.get(row.id) ?? null;
  }

  /** At most three answers on a line: low ratings first, then what changed since last time. */
  previewChips(p: CheckinPreview): CheckinPreviewItem[] {
    const rank = (i: CheckinPreviewItem) => (i.alert ? 0 : i.number != null && i.previous != null ? 1 : 2);
    return (p.items ?? [])
      .map((item, index) => ({ item, index }))
      .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
      .slice(0, PREVIEW_CHIPS)
      .map(x => x.item);
  }

  /** « +2 » after the chips when the check-in has more answers. */
  previewMore(p: CheckinPreview): number {
    return Math.max(0, (p.items?.length ?? 0) - PREVIEW_CHIPS);
  }

  /** The question as a short label: « Sommeil ? » reads « Sommeil ». */
  chipLabel(item: CheckinPreviewItem): string {
    return (item.label || '').replace(/[\s?:؟？]+$/u, '').trim();
  }

  /** The answers to read on screen get their preview (a few numbers, a low rating, the client's note). */
  loadVisiblePreviews(): void {
    if (this.previewsUnavailable || this.activeTab !== 'to_review') return;
    const ids = this.paginatedRows.map(r => r.id)
      .filter(id => !this.previews.has(id) && !this.previewsLoading.has(id));
    this.fetchPreviews(ids);
  }

  private fetchPreviews(ids: string[]): void {
    const batch = ids.slice(0, 50);
    if (!batch.length || this.previewsUnavailable) return;
    batch.forEach(id => this.previewsLoading.add(id));
    this.assignmentsApi.ownerPreviews(batch).pipe(
      finalize(() => batch.forEach(id => this.previewsLoading.delete(id))),
    ).subscribe({
      next: (byId) => batch.forEach(id => this.previews.set(id, byId?.[id] ?? null)),
      error: (err) => { if (err?.status === 404 || err?.status === 405) this.previewsUnavailable = true; },
    });
  }

  /** « 72,4 », « 2/5 », « Oui »: the value of a preview chip. */
  previewValue(item: CheckinPreviewItem): string {
    if (item.kind === 'YES_NO') return this.translate.instant(item.value === 'YES' ? 'YES' : 'NO');
    if (item.kind === 'NUMBER' && item.number != null) return this.formatNumber(item.number);
    if (item.kind === 'PHOTO') return this.photosCount(Number(item.number ?? item.value) || 0);
    return item.value;
  }

  /** « ↓0,8 » next to a number or a rating that changed since the client's previous check-in of this form. */
  previewChange(item: CheckinPreviewItem): string {
    if (item.kind === 'PHOTO' || item.number == null || item.previous == null) return '';
    return this.changeText(item.number - item.previous);
  }

  private changeText(diff: number): string {
    if (Math.abs(diff) < 0.05) return '=';
    return `${diff > 0 ? '↑' : '↓'}${this.formatNumber(Math.abs(diff))}`;
  }

  private formatNumber(value: number): string {
    return new Intl.NumberFormat(this.locale, { maximumFractionDigits: 1 }).format(value);
  }

  // ───────────────────────── Several at once ─────────────────────────

  /** Ticking is offered where an action on several check-ins makes sense. */
  get canSelect(): boolean {
    return this.activeTab === 'to_review' || this.activeTab === 'overdue';
  }

  isSelected(row: CheckinRow): boolean { return this.selectedIds.has(row.id); }

  toggleRow(row: CheckinRow, event?: Event): void {
    event?.stopPropagation();
    const next = new Set(this.selectedIds);
    if (next.has(row.id)) next.delete(row.id); else next.add(row.id);
    this.selectedIds = next;
    this.bulkMessage = null;
  }

  /** « Select all » ticks the whole list of the tab (every page), not the missed fold. */
  get allState(): 'all' | 'some' | 'none' {
    const rows = this.filteredRows;
    const n = rows.filter(r => this.selectedIds.has(r.id)).length;
    return n === 0 ? 'none' : n === rows.length ? 'all' : 'some';
  }

  toggleAll(): void {
    this.selectedIds = this.allState === 'all' ? new Set() : new Set(this.filteredRows.map(r => r.id));
    this.bulkMessage = null;
  }

  clearSelection(): void {
    this.selectedIds = new Set();
    this.bulkMessage = null;
  }

  private dropStaleSelection(): void {
    const known = new Set(this.rows.map(r => r.id));
    this.selectedIds = new Set(Array.from(this.selectedIds).filter(id => known.has(id)));
  }

  /** Marks the ticked answers reviewed (the comments already written are kept). */
  bulkReviewSelected(): void {
    const ids = this.rows.filter(r => this.selectedIds.has(r.id) && r.status === 'to_review').map(r => r.id);
    void this.confirmBulk('review', ids);
  }

  /** A late check-in the coach may withdraw: never one holding the client's answers (G5 2026-12-25). */
  canWithdraw(row: CheckinRow | null | undefined): boolean {
    return !!row && (row.status === 'overdue' || row.status === 'missed') && !row.hasAnswers;
  }

  /** Withdraws the ticked late check-ins. */
  bulkRemoveSelected(): void {
    const ids = this.rows.filter(r => this.selectedIds.has(r.id) && this.canWithdraw(r)).map(r => r.id);
    void this.confirmBulk('cancel', ids);
  }

  /** « Remove all » on the missed fold. */
  removeRows(rows: CheckinRow[], event?: Event): void {
    event?.stopPropagation();
    void this.confirmBulk('cancel', rows.filter(r => this.canWithdraw(r)).map(r => r.id));
  }

  /** « Tout retirer » is offered when at least one missed check-in can go. */
  get missedWithdrawable(): boolean {
    return this.missedRows.some(r => this.canWithdraw(r));
  }

  private async confirmBulk(kind: 'review' | 'cancel', ids: string[]): Promise<void> {
    if (!ids.length || this.bulkBusy) return;
    const review = kind === 'review';
    // The site's own window (2026-12-28): « Retirer » with the red delete button, « Marquer comme relus » with the dark one.
    const confirmed = await this.confirmDialog.ask({
      title: review ? 'CHK_BULK_REVIEW_TITLE' : 'CHK_BULK_REMOVE_TITLE',
      text: review ? 'CHK_BULK_REVIEW_TEXT' : 'CHK_BULK_REMOVE_TEXT',
      params: { n: ids.length },
      confirm: review ? 'CHK_BULK_REVIEW' : 'CHK_BULK_REMOVE',
      icon: review ? 'check-circle' : 'trash-2',
      tone: review ? 'primary' : 'danger',
    });
    if (!confirmed) return;

    this.bulkBusy = true;
    this.bulkMessage = null;
    this.runBulk(kind, ids).pipe(finalize(() => (this.bulkBusy = false))).subscribe({
      next: (res) => {
        // G5: the check-ins holding answers are kept by the server, and said apart.
        const kept = res.kept ?? [];
        const failed = res.failed.filter(id => !kept.includes(id));
        this.bulkMessage = [
          failed.length
            ? this.translate.instant('CHK_BULK_PARTIAL', { done: res.done, failed: failed.length })
            : this.translate.instant('CHK_BULK_DONE', { n: res.done }),
          kept.length ? this.translate.instant('CHK_BULK_KEPT', { n: kept.length }) : '',
        ].filter(Boolean).join(' ');
        const done = new Set(ids.filter(id => !res.failed.includes(id)));
        this.selectedIds = new Set(Array.from(this.selectedIds).filter(id => !done.has(id)));
        this.loadAssignments();
      },
      error: () => (this.bulkMessage = this.translate.instant('CHK_BULK_ERROR')),
    });
  }

  /** One request; an older server without the bulk routes gets the check-ins one by one. */
  private runBulk(kind: 'review' | 'cancel', ids: string[]): Observable<CheckinBulkResult> {
    const bulk$ = kind === 'review' ? this.assignmentsApi.bulkReview(ids) : this.assignmentsApi.bulkCancel(ids);
    return bulk$.pipe(catchError((err) => {
      if (err?.status !== 404 && err?.status !== 405) throw err;
      const one = (id: string): Observable<string | null> => {
        const call$: Observable<unknown> = kind === 'review'
          ? this.assignmentsApi.reviewAssignment(id, this.assignments.get(id)?.coachFeedback ?? null)
          : this.assignmentsApi.cancel(id);
        return call$.pipe(map((): string | null => null), catchError(() => of(id)));
      };
      return forkJoin(ids.map(one)).pipe(map(failed => {
        const f = failed.filter((id): id is string => !!id);
        return { done: ids.length - f.length, failed: f };
      }));
    }));
  }

  initials(name: string): string {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.charAt(0) ?? '') + (parts[1]?.charAt(0) ?? '')).toUpperCase() || '?';
  }

  onAvatarError(row: CheckinRow): void {
    row.avatar = undefined;
  }

  formatDate(iso?: string | null): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString(this.locale, { day: '2-digit', month: 'short', year: 'numeric' });
  }

  private get locale(): string {
    return intlLocale(this.translate.currentLang || this.translate.defaultLang, 'en-US');
  }

  /** What the coach reads first on a row: how long it waits, how late it is, when it is due. */
  timing(row: CheckinRow): string {
    const t = (key: string, n?: number) => this.translate.instant(key, { n });
    const long = (key: string) => this.translate.instant(key, { d: this.longDuration(row.days) });
    switch (row.status) {
      case 'to_review':
        if (row.days >= LONG_WAIT_DAYS) return long('CHK_WAITING_LONG');
        return row.days <= 0 ? t('CHK_SUBMITTED_TODAY') : row.days === 1 ? t('CHK_WAITING_YESTERDAY') : t('CHK_WAITING_DAYS', row.days);
      case 'overdue':
      case 'missed':
        if (row.days >= LONG_WAIT_DAYS) return long('CHK_LATE_LONG');
        return row.days === 1 ? t('CHK_LATE_ONE_DAY') : t('CHK_LATE_DAYS', row.days);
      case 'due_today': return t('CHK_DUE_TODAY');
      case 'upcoming': return row.days === 1 ? t('CHK_DUE_TOMORROW') : t('CHK_DUE_IN_DAYS', row.days);
      case 'no_due': return t('CHK_NO_DUE_DATE');
      case 'reviewed': return this.translate.instant('CHK_REVIEWED_ON', { date: this.formatDate(row.reviewedAt ?? row.submittedAt) });
      case 'scheduled':
        if (this.isSendingPaused) return this.translate.instant('CIWHEN.PAUSED_LINE');
        return this.translate.instant('CHK_SENDS_ON', { date: this.plannedDate(row) });
    }
  }

  /** « 9 months », « 3 semaines »: full weeks under two months, full months under a year, then years. */
  private longDuration(days: number): string {
    const [value, unit] = days < 60 ? [Math.floor(days / 7), 'week']
      : days < 365 ? [Math.floor(days / 30), 'month']
      : [Math.floor(days / 365), 'year'];
    return new Intl.NumberFormat(this.locale, { style: 'unit', unit, unitDisplay: 'long' } as Intl.NumberFormatOptions).format(value as number);
  }

  /** How long an answer waits: grey, orange from 2 days, red from 5 days. */
  waitLevel(row: CheckinRow): 'ok' | 'warn' | 'late' | '' {
    if (row.status !== 'to_review') return '';
    return row.days >= WAIT_LATE_DAYS ? 'late' : row.days >= WAIT_WARN_DAYS ? 'warn' : 'ok';
  }

  /** How a planned send leaves: « Chaque lundi à 8 h », « Une seule fois, le mardi 23 décembre à 8 h » (2026-12-22). */
  rhythm(row: CheckinRow): string {
    if (!row.planned) return '';
    const repeats = row.planned.source !== 'ONE_TIME' && !!row.planned.schedule?.frequency;
    return whenLine(this.translate, row.planned.schedule, row.planned.dueAt, repeats, this.translate.currentLang,
      row.planned.timeZone, this.firstNameOf(row));
  }

  /** The planned send « Modifier » is open for (2026-12-22), with the client's first name. */
  editPlanned: ClientScheduleItemDto | null = null;
  editPlannedWho = '';

  modifyScheduled(row: CheckinRow, event?: Event): void {
    event?.stopPropagation();
    if (!row.planned) return;
    this.editPlannedWho = this.firstNameOf(row);
    this.editPlanned = { ...row.planned, formTitle: row.planned.formTitle || row.formName };
  }

  onPlannedChanged(): void {
    this.editPlanned = null;
    this.loadAssignments();
  }

  /** The date under the timing: the real date of the event the timing counts from. */
  timingDate(row: CheckinRow): string {
    if (row.status === 'to_review') return this.formatDate(row.submittedAt);
    if (row.status === 'reviewed') return '';
    return this.formatDate(row.dueAt);
  }

  statusLabel(status: RowStatus): string {
    const keys: Record<RowStatus, string> = {
      to_review: 'CHK_STATUS_TO_REVIEW',
      overdue: 'CHK_STATUS_OVERDUE',
      missed: 'CHK_STATUS_MISSED',
      due_today: 'CHK_STATUS_DUE_TODAY',
      upcoming: 'CHK_STATUS_UPCOMING',
      no_due: 'CHK_STATUS_WAITING',
      reviewed: 'CHK_STATUS_REVIEWED',
      scheduled: 'CHK_STATUS_SCHEDULED',
    };
    return this.translate.instant(keys[status]);
  }

  // ───────────────────────── Remind (« Relancer ») ─────────────────────────

  /** A late check-in can be reminded (the server refuses the answered and withdrawn ones). */
  canRemind(row: CheckinRow): boolean {
    return row.status === 'overdue' || row.status === 'missed';
  }

  /** Reminded today already: the server sends one notification a day at most per check-in. */
  remindedToday(row: CheckinRow): boolean {
    if (!row.nudgedAt) return false;
    const at = new Date(row.nudgedAt);
    return !Number.isNaN(at.getTime()) && this.startOfDay(at).getTime() === this.startOfDay(new Date()).getTime();
  }

  isReminding(row: CheckinRow): boolean {
    return this.reminding.has(row.id);
  }

  /** « Relancer »: the client gets a notification on their phone that opens this check-in to fill. */
  remindClient(row: CheckinRow, event?: Event): void {
    event?.stopPropagation();
    if (!this.canRemind(row) || this.reminding.has(row.id) || this.remindedToday(row)) return;
    const inModal = this.selected?.id === row.id;
    if (inModal) this.actionError = null; else this.bulkMessage = null;
    this.remind$(row.id).subscribe(outcome => {
      const message = this.translate.instant(REMIND_MESSAGES[outcome], { client: row.name });
      // In the opened check-in the button itself says « Relancé »; only a failure is written there.
      if (this.selected?.id === row.id) {
        if (outcome === 'unavailable' || outcome === 'failed') this.actionError = message;
      } else {
        this.bulkMessage = message;
      }
    });
  }

  /** Reminds the ticked late check-ins; the ones already reminded today are skipped. */
  bulkRemindSelected(): Promise<void> {
    return this.remindRows(this.rows.filter(r => this.selectedIds.has(r.id) && this.canRemind(r)), true);
  }

  /** The late list of the tab (1 to 7 days, filters applied) not reminded yet today: what « Remind all » sends. */
  get remindAllRows(): CheckinRow[] {
    return this.activeTab === 'overdue'
      ? this.filteredRows.filter(r => this.canRemind(r) && !this.remindedToday(r) && !this.reminding.has(r.id))
      : [];
  }

  /** « Relancer tous »: the whole late list in one click, without ticking (the missed fold is left out: too old to chase). */
  remindAll(): Promise<void> {
    return this.remindRows(this.filteredRows.filter(r => this.canRemind(r)), false);
  }

  private async remindRows(ticked: CheckinRow[], fromSelection: boolean): Promise<void> {
    if (this.bulkBusy) return;
    if (!ticked.length) return;
    const todo = ticked.filter(r => !this.remindedToday(r) && !this.reminding.has(r.id));
    if (!todo.length) {
      this.bulkMessage = this.translate.instant('CHK_BULK_REMIND_NONE');
      return;
    }

    const result = await Swal.fire({
      title: todo.length === 1
        ? this.translate.instant('CHK_BULK_REMIND_TITLE_ONE')
        : this.translate.instant('CHK_BULK_REMIND_TITLE_MANY', { n: todo.length }),
      text: this.translate.instant('CHK_BULK_REMIND_TEXT'),
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: this.translate.instant('CHK_BULK_REMIND'),
      cancelButtonText: this.translate.instant('CANCEL'),
      confirmButtonColor: '#44b4df',
      reverseButtons: true,
    });
    if (!result.isConfirmed) return;

    this.bulkBusy = true;
    this.bulkMessage = null;
    from(todo.map(r => r.id)).pipe(
      mergeMap(id => this.remind$(id).pipe(map(outcome => ({ id, outcome }))), REMIND_PARALLEL),
      toArray(),
      finalize(() => (this.bulkBusy = false)),
    ).subscribe(results => {
      const sent = results.filter(r => r.outcome === 'sent').length;
      const already = results.filter(r => r.outcome === 'already').length;
      const failedIds = results.filter(r => r.outcome === 'unavailable' || r.outcome === 'failed').map(r => r.id);
      const skipped = ticked.length - todo.length + already;
      const parts: string[] = [];
      if (sent) parts.push(sent === 1
        ? this.translate.instant('CHK_BULK_REMIND_DONE_ONE')
        : this.translate.instant('CHK_BULK_REMIND_DONE_MANY', { n: sent }));
      if (skipped) parts.push(this.translate.instant('CHK_BULK_REMIND_SKIPPED', { n: skipped }));
      if (failedIds.length) parts.push(this.translate.instant('CHK_BULK_REMIND_FAILED', { n: failedIds.length }));
      this.bulkMessage = parts.join(' ');
      // The ones not sent stay ticked, ready for « Relancer » again.
      if (fromSelection || failedIds.length) this.selectedIds = new Set(failedIds);
    });
  }

  /** One reminder; never fails (the outcome says what happened), so several can run side by side. */
  private remind$(id: string): Observable<RemindOutcome> {
    this.reminding.add(id);
    return this.assignmentsApi.nudge(id).pipe(
      map((updated): RemindOutcome => {
        this.markReminded(id, updated?.nudgedAt);
        return 'sent';
      }),
      catchError((err): Observable<RemindOutcome> => {
        if (err?.status === 409) {
          this.markReminded(id);
          return of('already');
        }
        return of(err?.status === 503 ? 'unavailable' : 'failed');
      }),
      finalize(() => this.reminding.delete(id)),
    );
  }

  private markReminded(id: string, at?: string | null): void {
    const nudgedAt = at || new Date().toISOString();
    this.rows = this.rows.map(r => (r.id === id ? { ...r, nudgedAt } : r));
    if (this.selected?.id === id) this.selected.nudgedAt = nudgedAt;
    const assignment = this.assignments.get(id);
    if (assignment) assignment.nudgedAt = nudgedAt;
  }

  // ───────────────────────── Row actions ─────────────────────────

  openClientProfile(row: CheckinRow, event?: Event): void {
    event?.stopPropagation();
    if (!row.clientId) return;
    void this.router.navigate(['/clients/profil-client', row.clientId], { queryParams: { tab: 'checkins' } });
  }

  messageClient(row: CheckinRow, event?: Event): void {
    event?.stopPropagation();
    if (!row.clientId) return;
    void this.router.navigate(['/chat'], { queryParams: { clientId: row.clientId } });
  }

  /** Withdraws a check-in the client will not answer any more: it leaves the late list (the client stops seeing it). */
  async cancelCheckIn(row: CheckinRow, event?: Event): Promise<void> {
    event?.stopPropagation();
    // The site's delete window look (2026-12-28), red « Rouge électrique » button.
    // « Retirer « Bilan hebdo » ? Envoyé le 8 décembre. Sami ne le verra plus dans son application. » (2026-12-29)
    const sent = this.longDay(this.assignments.get(row.id)?.assignedAt);
    const confirmed = await this.confirmDialog.ask({
      title: 'CHECKIN_REMOVE.WITHDRAW_TITLE',
      text: sent ? 'CHECKIN_REMOVE.WITHDRAW_TEXT' : 'CHECKIN_REMOVE.WITHDRAW_TEXT_NO_DATE',
      params: { title: row.formName, date: sent, client: this.firstNameOf(row) || row.name },
      confirm: 'CHECKIN_REMOVE.WITHDRAW_CONFIRM',
      cancel: 'CHK_KEEP',
      icon: 'trash-2',
    });
    if (!confirmed) return;

    this.saving = true;
    this.assignmentsApi.cancel(row.id).pipe(finalize(() => (this.saving = false))).subscribe({
      next: () => {
        const next = this.selected?.id === row.id ? this.queueRows[this.queuePosition + 1] : undefined;
        this.rows = this.rows.filter(r => r.id !== row.id);
        this.assignments.delete(row.id);
        this.selectedIds.delete(row.id);
        this.publishCounts();
        if (this.selected?.id === row.id) {
          if (next) this.openCheckIn(next); else this.closeModal();
        }
      },
      error: (err) => {
        const message = err?.error?.message ?? this.translate.instant('CHK_CANCEL_ERROR');
        if (this.selected) this.actionError = message; else this.error = message;
      },
    });
  }

  /**
   * « Arrêter » a planned send (asks first): a series stops, a send planned once does not leave. The check-ins already
   * sent stay (CE DELETE /client-schedules/client-schedule-items/{id}).
   */
  /** A send to come that leaves once (« Arrêter l'envoi »), not a series (« Arrêter les envois »). */
  sendsOnce(row: CheckinRow): boolean {
    return !!row.planned && (row.planned.source === 'ONE_TIME' || !row.planned.schedule?.frequency);
  }

  /** « 8 décembre » in the windows' sentences (« déc. » would end in « déc.. » before their period). */
  private longDay(value?: string | null): string {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(intlLocale(this.translate.currentLang, 'en-GB'), { day: 'numeric', month: 'long' });
  }

  async stopScheduled(row: CheckinRow, event?: Event): Promise<void> {
    event?.stopPropagation();
    if (!row.planned) return;
    const once = this.sendsOnce(row);
    // The site's delete window look (2026-12-28), red « Rouge électrique » button; one name (2026-12-29).
    const confirmed = await this.confirmDialog.ask({
      title: once ? 'CHECKIN_REMOVE.STOP_ONCE_TITLE' : 'CHECKIN_REMOVE.STOP_TITLE',
      text: once ? 'CHECKIN_REMOVE.STOP_ONCE_TEXT' : 'CHECKIN_REMOVE.STOP_TEXT',
      params: { client: this.firstNameOf(row) || row.name, title: row.formName, date: this.plannedDate(row) },
      confirm: once ? 'CHECKIN_REMOVE.STOP_ONCE' : 'CHECKIN_REMOVE.STOP',
      cancel: 'CHK_KEEP',
      icon: 'x-circle',
    });
    if (!confirmed) return;

    this.saving = true;
    this.formsApi.deleteClientScheduleItem(row.id).pipe(finalize(() => (this.saving = false))).subscribe({
      next: () => { this.rows = this.rows.filter(r => r.id !== row.id); },
      error: (err) => { this.error = err?.error?.message ?? this.translate.instant('CHK_STOP_SCHEDULED_ERROR'); },
    });
  }

  // ───────────────────────── Opened check-in ─────────────────────────

  openCheckIn(row: CheckinRow): void {
    // A send not made yet has no answers: its client's check-ins open (where it can be seen and changed).
    if (row.planned) {
      this.openClientProfile(row);
      return;
    }
    if (!this.assignments.has(row.id)) return;
    this.selected = row;
    this.actionError = null;
    // The next one (arrows, « Traité, suivant ») is read from its top.
    setTimeout(() => this.modalContent?.nativeElement.scrollTo({ top: 0 }));
  }

  /** The opened check-in as the detail reads it. */
  get selectedAssignment(): FormAssignment | null {
    return this.selected ? this.assignments.get(this.selected.id) ?? null : null;
  }

  /** The changes since last time when the list already read them (else the detail reads them). */
  knownPreview(row: CheckinRow): CheckinPreview | null | undefined {
    return this.previews.has(row.id) ? this.previews.get(row.id) : undefined;
  }

  /** Another check-in to review after the opened one. */
  get hasNextToReview(): boolean {
    return this.selected?.status === 'to_review' && this.queuePosition >= 0 && this.queuePosition < this.queueLength - 1;
  }

  /** Something is being saved for the opened check-in: it stays open. */
  get busy(): boolean {
    return this.saving || !!this.detailView?.saving;
  }

  /**
   * « Annuler la demande de correction » in the detail (G5 2026-12-25): the check-in is answered again; its row moves
   * to its list (to review, or reviewed) and stays open.
   */
  onCorrectionCanceled(updated: FormAssignment): void {
    const back: FormAssignment = { ...updated, correctionRequestedAt: null, correctionNote: null, correctedAt: null };
    this.assignments.set(back.id, back);
    this.rows = this.rows.map(r => r.id === back.id ? this.toRow(back) : r);
    this.selectedIds.delete(back.id);
    if (this.selected?.id === back.id) this.selected = this.rows.find(r => r.id === back.id) ?? this.selected;
    this.publishCounts();
  }

  /** Reviewed (or its comment saved) in the detail: the lists follow, then the next one or the list. */
  onReviewed({ updated, goNext }: CheckinReviewed): void {
    const nextRow = goNext ? this.queueRows[this.queuePosition + 1] : undefined;
    this.assignments.set(updated.id, updated);
    this.rows = this.rows.map(r => r.id === updated.id ? this.toRow(updated) : r);
    this.selectedIds.delete(updated.id);
    this.publishCounts();
    if (nextRow && nextRow.id !== updated.id) this.openCheckIn(nextRow);
    else this.closeModal();
  }

  closeModal(): void {
    this.selected = null;
    this.actionError = null;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.clientPickerOpen) {
      this.closeClientPicker();
      return;
    }
    if (this.selected && !this.busy) this.closeModal();
  }

  /** Position of the opened check-in in the current list, for the previous / next arrows. */
  get queuePosition(): number {
    return this.selected ? this.queueRows.findIndex(r => r.id === this.selected!.id) : -1;
  }

  get queueLength(): number {
    return this.queueRows.length;
  }

  openSibling(step: 1 | -1): void {
    const next = this.queueRows[this.queuePosition + step];
    if (next) this.openCheckIn(next);
  }

  /** ← → move between check-ins while one is open (not while typing the comment). */
  @HostListener('document:keydown', ['$event'])
  onArrowKey(event: KeyboardEvent): void {
    if (!this.selected || this.busy || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.isContentEditable)) return;
    event.preventDefault();
    this.openSibling(event.key === 'ArrowRight' ? 1 : -1);
  }

  photosCount(count: number): string {
    return this.translate.instant(count === 1 ? 'CHECKIN_PHOTOS_ONE' : 'CHECKIN_PHOTOS_MANY', { count });
  }
}
