import { EmptyStateComponent } from 'app/shared/components/empty-state/empty-state.component';
import { WriteActionDirective } from 'app/shared/subscription/write-action.directive';
import { CommonModule } from '@angular/common';
import { Component, HostListener, OnDestroy, OnInit, computed, effect, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { FormsApiService, Form, FormStatus, PageResponse, UserDto } from '../services/forms-api.service';
import { AssignmentsApiService } from '../services/assignments-api.service';
import { ClientService } from '../../../service/client.service';
import { FeatherModule } from 'angular-feather';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { OverlayModule } from '@angular/cdk/overlay';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { EMPTY, Subject, from, of } from 'rxjs';
import { catchError, exhaustMap, finalize, map, mergeMap, switchMap, takeUntil, tap } from 'rxjs/operators';
import { checkinClientsKey, checkinRhythm } from '../checkin-rhythm';
import { UntilChoice, assignButtonKey, defaultUntil, untilError, untilFields } from '../checkin-until';
import { CheckinUntilFieldComponent } from '../checkin-until-field/checkin-until-field.component';

import { displayFullName } from '@shared/models/display-name';
import { isRowOpen } from '@shared/row-click';
import { DEFAULT_SEND_TIME } from '../schedule-rhythm';
/** No publish step: a check-in is active (saved, or still "to finish") or archived. */
type FormsViewMode = 'active' | 'archived';

/** While searching, every template of the tab is loaded at once (a coach has a few dozen) and filtered here. */
const SEARCH_POOL_SIZE = 1000;

/** « Bilan » finds « bilan », « Séance » finds « seance »: no case, no accents. */
export function formSearchText(value: string | null | undefined): string {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

@Component({
  selector: 'app-forms-list',
  standalone: true,
  imports: [WriteActionDirective, EmptyStateComponent,
    CommonModule,
    FeatherModule,
    ReactiveFormsModule,
    FormsModule,
    OverlayModule,
    TranslateModule,
    CheckinUntilFieldComponent,
  ],
  templateUrl: './forms-list.component.html',
  styleUrls: ['./forms-list.component.css'],
})
export class FormsListComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private readonly duplicateClick$ = new Subject<Form>();

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly viewMode = signal<FormsViewMode>('active');

  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);
  readonly pageData = signal<PageResponse<Form> | null>(null);

  readonly forms = computed(() => this.pageData()?.content ?? []);

  /** « Rechercher un formulaire… »: the text typed (the search of the « Assign » window is searchTerm). */
  readonly formSearch = signal('');
  /** Every template of the tab, loaded for the search (null: not loaded). */
  private readonly searchPool = signal<Form[] | null>(null);
  readonly searching = computed(() => !!formSearchText(this.formSearch()));
  /** The templates shown: the page, or every template of the tab whose name holds the text typed. */
  readonly shownForms = computed(() => {
    const term = formSearchText(this.formSearch());
    if (!term) return this.forms();
    return (this.searchPool() ?? []).filter((form) => formSearchText(form.title || form.name).includes(term));
  });
  readonly totalPages = computed(() => this.pageData()?.totalPages ?? 0);
  readonly totalElements = computed(() => this.pageData()?.totalElements ?? 0);

  readonly activeCount = signal(0);
  readonly archivedCount = signal(0);

  /*
   * The rhythm (« Chaque semaine · Lun à 09:00 ») and the number of clients of each template shown (2026-12-09). The
   * number comes from the same count as the editor (GET /forms/{id}/usage), asked once per template and kept.
   */
  readonly clientCounts = signal<Record<string, number>>({});
  private readonly countsAsked = new Set<string>();
  private readonly countRows = effect(() => {
    const forms = this.shownForms();
    if (this.viewMode() !== 'active') return;
    untracked(() => this.loadClientCounts(forms));
  });

  rhythm(form: Form): string {
    return checkinRhythm(form.schedule, (key, params) => this.translate.instant(key, params));
  }

  clientsLabel(form: Form): string | null {
    const count = this.clientCounts()[String(form.id)];
    if (count === undefined) return null;
    return this.translate.instant(checkinClientsKey(count), { count });
  }

  hasClients(form: Form): boolean {
    return (this.clientCounts()[String(form.id)] ?? 0) > 0;
  }

  /** At most 4 questions at a time; a template that cannot be counted just shows no number. */
  private loadClientCounts(forms: Form[]): void {
    const ids = forms
      .filter((form) => form?.id && !this.isUnfinished(form))
      .map((form) => String(form.id))
      .filter((id) => !this.countsAsked.has(id))
      .slice(0, 50);
    if (!ids.length) return;
    ids.forEach((id) => this.countsAsked.add(id));
    from(ids)
      .pipe(
        mergeMap((id) => this.api.getUsage(id).pipe(
          map((usage) => ({ id, clients: Number(usage?.clients) || 0 })),
          catchError(() => {
            this.countsAsked.delete(id);
            return of(null);
          }),
        ), 4),
        takeUntil(this.destroy$),
      )
      .subscribe((result) => {
        if (result) this.clientCounts.update((counts) => ({ ...counts, [result.id]: result.clients }));
      });
  }

  /** After an assignment the number changes: asked again. */
  private recountClients(formId: string | number | null | undefined): void {
    if (formId === null || formId === undefined) return;
    const id = String(formId);
    this.countsAsked.delete(id);
    this.loadClientCounts(this.shownForms().filter((form) => String(form.id) === id));
  }

  readonly confirmOpen = signal(false);
  readonly deleting = signal(false);
  /** The delete was refused: already sent to clients, so the dialog offers to archive it instead. */
  readonly deleteBlocked = signal(false);
  readonly selectedToDelete = signal<Form | null>(null);

  readonly assignOpen = signal(false);
  readonly assigning = signal(false);
  readonly selectedToAssign = signal<Form | null>(null);

  readonly usersLoading = signal(false);
  readonly usersError = signal<string | null>(null);
  readonly allUsers = signal<UserDto[]>([]);
  readonly searchTerm = signal('');
  readonly selectedUserIds = signal<Set<string>>(new Set());

  readonly duplicating = signal(false);

  assignSelectAll = false;
  scheduleEnabled = false;
  scheduledDateValue = '';
  /** « Jusqu'au … » / « Sans fin » of a check-in that repeats (2026-12-09; before: an end date was required). */
  until: UntilChoice = defaultUntil();
  untilTouched = false;
  /** A check-in sent on a date leaves at this hour (2026-12-09: it left at midnight, with its notification). */
  scheduledTimeValue = DEFAULT_SEND_TIME;

  userId = sessionStorage.getItem('userId');

  readonly filteredUsers = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const users = this.allUsers();

    if (!term) return users;

    return users.filter(u => {
      const full = `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim().toLowerCase();
      const email = `${u.email ?? ''}`.toLowerCase();
      const login = `${u.login ?? ''}`.toLowerCase();

      return full.includes(term) || email.includes(term) || login.includes(term);
    });
  });

  readonly selectedCount = computed(() => this.selectedUserIds().size);

  readonly openedActionsId = signal<string | number | null>(null);
  readonly openDropdownId = signal<string | null>(null);

  constructor(
    private api: FormsApiService,
    private assignmentsApi: AssignmentsApiService,
    private clientService: ClientService,
    private router: Router,
    private toastr: ToastrService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    this.loadCounts();
    this.loadPage();

    this.duplicateClick$
      .pipe(
        takeUntil(this.destroy$),
        exhaustMap((form) => {
          this.duplicating.set(true);
          this.error.set(null);

          return this.api.getForOwner(String(form.id)).pipe(
            switchMap((details: any) =>
              this.api.createForm(this.duplicatePayloadFromDetails(details))
            ),
            finalize(() => this.duplicating.set(false)),
            tap(() => {
              this.loadCounts();
              this.loadPage();
            }),
            catchError((err) => {
              this.error.set(this.extractError(err) ?? this.translate.instant('DUPLICATE_FORM_ERROR'));
              return EMPTY;
            })
          );
        })
      )
      .subscribe();
  }

  goBack(): void { window.history.back(); }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Typing in the search: the templates of the tab are loaded once, then filtered as the coach types. */
  onFormSearch(value: string): void {
    const wasSearching = this.searching();
    this.formSearch.set(value);
    if (this.searching() === wasSearching) return;
    this.searchPool.set(null);
    this.loadPage();
  }

  setViewMode(mode: FormsViewMode): void {
    this.viewMode.set(mode);
    this.searchPool.set(null);
    this.pageIndex.set(0);
    this.closeActions();
    this.loadPage();
  }

  loadPage(): void {
    this.loading.set(true);
    this.error.set(null);

    const mode = this.viewMode();

    // Active = every check-in not archived, the unfinished ones included (tagged "to finish").
    const archived = mode === 'archived';
    const status: FormStatus | undefined = archived ? ('ARCHIVED' as FormStatus) : undefined;
    const searching = this.searching();
    const page = searching ? 0 : this.pageIndex();
    const size = searching ? SEARCH_POOL_SIZE : this.pageSize();

    this.api
      .getMyFormsPage(page, size, status, !archived, undefined, true, !archived) // the page shows its own loading state
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          if (searching) this.searchPool.set(res?.content ?? []);
          else this.pageData.set(res);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(this.extractError(err) ?? this.translate.instant('LOAD_FORMS_ERROR'));
        },
      });
  }

  loadCounts(): void {
    this.api.getCounts()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (c: any) => {
          this.activeCount.set((c.active ?? c.published ?? 0) + (c.unsaved ?? 0));
          this.archivedCount.set(c.archived ?? 0);
        },
        error: () => {
          this.activeCount.set(0);
          this.archivedCount.set(0);
        },
      });
  }

  goToPrev(): void {
    if (this.pageIndex() <= 0) return;

    this.pageIndex.set(this.pageIndex() - 1);
    this.loadPage();
  }

  goToNext(): void {
    if (this.pageIndex() >= this.totalPages() - 1) return;

    this.pageIndex.set(this.pageIndex() + 1);
    this.loadPage();
  }

  pagesArray(): number[] {
    return Array.from({ length: this.totalPages() }, (_, index) => index);
  }

  goToPage(page: number): void {
    if (page < 0 || page >= this.totalPages() || page === this.pageIndex()) {
      return;
    }

    this.pageIndex.set(page);
    this.loadPage();
  }

  changePageSize(size: number): void {
    this.pageSize.set(size);
    this.pageIndex.set(0);
    this.loadPage();
  }

  onAdd(): void {
    this.router.navigate(['/forms/create-form']);
  }

  onEdit(form: Form): void {
    this.router.navigate(['/forms', form.id, 'edit']);
  }

  continueCreating(form: Form): void {
    this.router.navigate(['/forms', form.id, 'edit']);
  }

  /** Started by the editor's autosave and never saved by the coach: shown as "to finish", not sent. */
  isUnfinished(form: Form): boolean {
    return (form.status ?? '').toUpperCase() === 'UNSAVED';
  }

  /** « Ouvrir en un clic » : un check-in actif s'ouvre dans l'éditeur ; un archivé se désarchive d'abord. */
  canOpenForm(): boolean {
    return this.viewMode() === 'active';
  }

  /** Clic (ou Entrée) sur la ligne : comme « Actions ▾ → Modifier » (ou « Continuer la création »). */
  openForm(form: Form, event?: Event): void {
    if (!form?.id || !this.canOpenForm() || !isRowOpen(event)) return;
    this.closeActions();
    if (this.isUnfinished(form)) this.continueCreating(form);
    else this.onEditGuarded(form);
  }

  /** A saved check-in is always editable: answers already received keep the questions they were given (frozen by the back). */
  onEditGuarded(form: Form): void {
    this.onEdit(form);
  }

  openDelete(form: Form): void {
    this.selectedToDelete.set(form);
    this.deleteBlocked.set(false);
    this.confirmOpen.set(true);
  }

  closeDelete(): void {
    if (this.deleting()) return;

    this.confirmOpen.set(false);
    this.deleteBlocked.set(false);
    this.selectedToDelete.set(null);
  }

  /** Offered when the server refuses the delete: the check-in goes to Archived, the clients' answers stay. */
  archiveInsteadOfDelete(): void {
    const target = this.selectedToDelete();
    if (!target) return;
    this.deleting.set(true);
    this.api.archiveForm(target.id)
      .pipe(takeUntil(this.destroy$), finalize(() => this.deleting.set(false)))
      .subscribe({
        next: () => {
          this.confirmOpen.set(false);
          this.deleteBlocked.set(false);
          this.selectedToDelete.set(null);
          this.loadCounts();
          this.loadPage();
        },
        error: (err) => {
          this.confirmOpen.set(false);
          this.deleteBlocked.set(false);
          this.error.set(this.extractError(err) ?? this.translate.instant('ARCHIVE_FORM_ERROR'));
        },
      });
  }

  confirmDelete(): void {
    const target = this.selectedToDelete();
    if (!target) return;

    this.deleting.set(true);
    this.error.set(null);

    this.api
      .deleteForm(target.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.deleting.set(false);
          this.confirmOpen.set(false);
          this.selectedToDelete.set(null);

          if (this.forms().length === 1 && this.pageIndex() > 0) {
            this.pageIndex.set(this.pageIndex() - 1);
          }

          this.loadCounts();
          this.loadPage();
        },
        error: (err) => {
          this.deleting.set(false);
          // 409: already sent to clients, their answers are kept; the same dialog offers to archive it instead.
          if (err?.status === 409) {
            this.deleteBlocked.set(true);
            return;
          }
          this.confirmOpen.set(false);
          this.selectedToDelete.set(null);
          this.error.set(this.extractError(err) ?? this.translate.instant('DELETE_FORM_ERROR'));
        },
      });
  }

  private duplicatePayloadFromDetails(details: any): any {
    return {
      title: `${details.title ?? this.translate.instant('FORM_TITLE')} (${this.translate.instant('COPY')})`,
      description: details.description ?? '',
      questions: (details.questions ?? []).map((q: any, idx: number) => ({
        type: q.type,
        label: q.label,
        required: !!q.required,
        order: idx,
        textFormat: q.textFormat ?? null,
        options: (q.options ?? []).map((o: any) => ({
          label: o.label,
        })),
      })),
      ...(details.schedule ? { schedule: details.schedule } : {}),
      // A copy of a saved check-in is ready to send right away (the server checks it is complete).
      status: String(details.status ?? '').toUpperCase() === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
      showInSignup: !!details.showInSignup,
    };
  }

  onDuplicate(form: Form, event?: MouseEvent): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.duplicateClick$.next(form);
  }

  archiveForm(form: Form, event?: MouseEvent): void {
    event?.preventDefault();
    event?.stopPropagation();

    this.api.archiveForm(form.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.loadCounts();
          this.loadPage();
        },
        error: (err) => {
          this.error.set(this.extractError(err) ?? this.translate.instant('ARCHIVE_FORM_ERROR'));
        },
      });
  }

  unarchiveForm(form: Form, event?: MouseEvent): void {
    event?.preventDefault();
    event?.stopPropagation();

    this.api.unarchiveForm(form.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.loadCounts();
          this.loadPage();
        },
        error: (err) => {
          this.error.set(this.extractError(err) ?? this.translate.instant('RESTORE_FORM_ERROR'));
        },
      });
  }

  openAssign(form: Form): void {
    this.selectedToAssign.set(form);
    this.assignOpen.set(true);
    this.assigning.set(false);
    this.usersError.set(null);

    this.searchTerm.set('');
    this.selectedUserIds.set(new Set());
    this.assignSelectAll = false;
    this.scheduleEnabled = false;
    this.scheduledDateValue = '';
    this.until = defaultUntil();
    this.untilTouched = false;
    this.scheduledTimeValue = DEFAULT_SEND_TIME;

    this.loadUsers();
  }

  closeAssign(): void {
    if (this.assigning()) return;

    this.assignOpen.set(false);
    this.selectedToAssign.set(null);
  }

  onAssignOverlayClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('am-overlay')) {
      this.closeAssign();
    }
  }

  loadUsers(): void {
    this.usersLoading.set(true);
    this.allUsers.set([]);
    this.usersError.set(null);

    this.clientService.getActiveClientsForAssignment(this.userId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (users) => {
          this.allUsers.set(users ?? []);
          this.usersLoading.set(false);
        },
        error: (err) => {
          this.usersLoading.set(false);
          this.usersError.set(this.extractError(err) ?? this.translate.instant('LOAD_USERS_ERROR'));
        },
      });
  }

  onUserSearch(event: Event): void {
    const value = (event.target as HTMLInputElement)?.value ?? '';
    this.searchTerm.set(value);
  }

  userLabel(user: UserDto): string {
    const full = displayFullName(user.firstName, user.lastName);
    return full || user.login || user.email || this.translate.instant('UNNAMED');
  }

  getUserFirstName(user: UserDto): string {
    return (user.firstName ?? this.userLabel(user)).split(' ')[0];
  }

  isSelected(user: UserDto): boolean {
    return this.selectedUserIds().has(user.id);
  }

  toggleUser(user: UserDto): void {
    const next = new Set(this.selectedUserIds());

    if (next.has(user.id)) {
      next.delete(user.id);
    } else {
      next.add(user.id);
    }

    this.selectedUserIds.set(next);

    this.assignSelectAll =
      this.allUsers().length > 0 && this.allUsers().every(u => next.has(u.id));
  }

  handleAssignSelectAll(): void {
    if (this.assignSelectAll) {
      this.selectedUserIds.set(new Set());
      this.assignSelectAll = false;
    } else {
      this.selectedUserIds.set(new Set(this.allUsers().map(u => u.id)));
      this.assignSelectAll = true;
    }
  }

  toggleSchedule(): void {
    this.scheduleEnabled = !this.scheduleEnabled;

    if (!this.scheduleEnabled) {
      this.scheduledDateValue = '';
    this.scheduledTimeValue = DEFAULT_SEND_TIME;
    }
  }

  submitAssign(): void {
    const form = this.selectedToAssign();
    if (!form) return;

    const ids = Array.from(this.selectedUserIds());

    if (ids.length === 0) {
      this.usersError.set(this.translate.instant('SELECT_AT_LEAST_ONE_CLIENT'));
      return;
    }

    const hasSchedule = !!form.schedule;

    const missingUntil = hasSchedule ? untilError(this.until, this.today) : null;
    if (missingUntil) {
      this.untilTouched = true;
      this.usersError.set(this.translate.instant(missingUntil));
      return;
    }

    this.assigning.set(true);
    this.usersError.set(null);

    let dueDate: string | null = null;

    if (!hasSchedule) {
      if (this.scheduleEnabled && this.scheduledDateValue) {
        dueDate = this.scheduledDateValue;
      } else {
        dueDate = new Date().toISOString();
      }
    }

    this.api.ensurePublished(form.id)
      .pipe(
        takeUntil(this.destroy$),
        switchMap(() =>
          this.assignmentsApi.bulkAssign(form.id, {
            assigneeIds: ids,
            dueDate,
            ...(hasSchedule ? untilFields(this.until) : { endDate: null }),
            ...(!hasSchedule && this.scheduleEnabled && this.scheduledDateValue
              ? { sendTime: this.scheduledTimeValue || DEFAULT_SEND_TIME } : {}),
          })
        )
      )
      .subscribe({
        next: (res: any) => {
          this.assigning.set(false);
          const createdCount = res?.created?.length ?? 0;
          const errors = res?.errors ?? [];

          if (errors.length > 0) {
            const already = errors.filter((e: any) => e.reason === 'ALREADY_ASSIGNED').length;
            const other = errors.length - already;

            let msg = this.translate.instant('PARTIAL_ASSIGNMENT_SUCCESS', { count: createdCount });

            if (already > 0) msg += ` • ${this.translate.instant('ALREADY_ASSIGNED_COUNT', { count: already })}`;
            if (other > 0) msg += ` • ${this.translate.instant('ERROR_COUNT', { count: other })}`;

            this.usersError.set(msg);

            if (createdCount > 0) {
              this.toastr.success(
                this.translate.instant('ASSIGNMENTS_CREATED', { count: createdCount }),
                this.translate.instant('CHECK_IN_ASSIGNED')
              );
              this.closeAssign();
            }
          } else {
            const scheduled = hasSchedule || (this.scheduleEnabled && !!this.scheduledDateValue);
            this.toastr.success(
              scheduled
                ? this.translate.instant('CHECK_IN_SCHEDULED_FOR_CLIENTS', { count: ids.length })
                : this.translate.instant('CHECK_IN_ASSIGNED_TO_CLIENTS', { count: ids.length }),
              scheduled ? this.translate.instant('SCHEDULE_SAVED') : this.translate.instant('CHECK_IN_ASSIGNED')
            );
            this.closeAssign();
          }

          this.loadCounts();
          this.loadPage();
          this.recountClients(form.id);
        },
        error: (err) => {
          this.assigning.set(false);
          this.usersError.set(err?.error?.message ?? this.translate.instant('ASSIGN_FORM_ERROR'));
        },
      });
  }

  /** Today (yyyy-mm-dd, the coach's day): no earlier « Jusqu'au » date. */
  get today(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  /** « Programmer » for a check-in that goes out later (its rhythm, or the date chosen), « Assigner » for now. */
  get assignButtonKey(): string {
    return assignButtonKey(!!this.selectedToAssign()?.schedule, this.scheduleEnabled && !!this.scheduledDateValue);
  }

  onUntilChange(choice: UntilChoice): void {
    this.until = choice;
    if (this.usersError() && !untilError(choice, this.today)) this.usersError.set(null);
  }

  showSpecificDateSchedule(): boolean {
    return !this.selectedToAssign()?.schedule;
  }

  toggleActions(formId: string | number, event: MouseEvent): void {
    event.stopPropagation();
    const nextId = this.openedActionsId() === formId ? null : formId;
    this.openedActionsId.set(nextId);

    if (nextId !== null) {
      const button = event.currentTarget as HTMLElement;
      requestAnimationFrame(() =>
        this.positionDropdown(String(nextId), button)
      );
    }
  }

  closeActions(): void {
    this.openedActionsId.set(null);
  }

  toggleDropdown(formId: string | number, event: MouseEvent): void {
    event.stopPropagation();

    const id = String(formId);
    const nextId = this.openDropdownId() === id ? null : id;
    this.openDropdownId.set(nextId);

    if (nextId) {
      requestAnimationFrame(() => this.positionDropdown(nextId, event.currentTarget as HTMLElement));
    }
  }

  private positionDropdown(formId: string, buttonEl: HTMLElement | null): void {
    const menuId = buttonEl?.closest('.mobile-form-list')
      ? `mobile-dropdown-${formId}`
      : `dropdown-${formId}`;
    const menu = document.getElementById(menuId) as HTMLElement | null;
    if (!menu || !buttonEl) return;

    const rect = buttonEl.getBoundingClientRect();

    const menuW = menu.offsetWidth || 180;
    const menuH = menu.offsetHeight || 200;

    const preferredTop = rect.bottom + menuH > window.innerHeight
      ? rect.top - menuH - 6
      : rect.bottom + 6;

    const top = Math.max(8, Math.min(preferredTop, window.innerHeight - menuH - 8));
    const left = Math.max(8, Math.min(rect.right - menuW, window.innerWidth - menuW - 8));

    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
  }

  closeDropdown(): void {
    this.openDropdownId.set(null);
  }

  @HostListener('document:click', ['$event'])
  onDocClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;

    if (target?.closest('.dropdown')) return;

    this.closeDropdown();
    this.closeActions();
  }

  trackById(_: number, item: Form | UserDto): string {
    return String(item.id);
  }

  private extractError(err: any): string | null {
    return err?.error?.message ?? err?.message ?? null;
  }
}
