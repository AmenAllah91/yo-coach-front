import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { TeamApiService, TeamMember } from '../service/team-api.service';
import { TeamSpaceService } from '../service/team-space.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FeatherModule } from 'angular-feather';
import { ClientService, Client, ClientListSort, ClientStatus, clientStatusErrorKey } from '../service/client.service';
import { Observable, Subject, Subscription, catchError, debounceTime, distinctUntilChanged, forkJoin, map, of, switchMap } from 'rxjs';
import { AuthService } from '../config/auth.service';
import { environment } from '../../environments/environment';
import { WorkoutPlanService } from '../service/workout-plan.service';
import { AddClientModalComponent } from '../components/clients/add-client-modal/add-client-modal.component';
import { DeleteClientModalComponent } from '../components/clients/delete-client-modal/delete-client-modal.component';
import { ClientStatusModalComponent } from '../components/clients/client-status-modal/client-status-modal.component';
import { ScrollLoaderComponent } from '../components/scroll-loader/scroll-loader.component';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { UsersService } from '../service/users.service';
import { ClientProfileCacheService } from '../service/client-profile-cache.service';
import { CoachInvitation, InvitationService } from '../service/invitation.service';
import { ToastService } from '../service/toast.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { CoachJoinRequest, CoachJoinRequests, JoinRequestService } from '../service/join-request.service';
import { CoachDashboardService } from '../service/coach-dashboard.service';
import { ClientNotesService } from '../service/client-notes.service';
import { EmptyStateComponent } from 'app/shared/components/empty-state/empty-state.component';
import { DisplayNamePipe } from 'app/pipes/display-name.pipe';
import { displayFullName, displayName } from '@shared/models/display-name';
import { DashboardClientStats } from '../models/coach-dashboard.model';
import { CoachSettingsService } from '../service/coach-settings.service';
import { inactiveSince } from '@shared/models/coach-defaults';
import { WatchReason, onlyWatched, parseWatch, watchReasonsById } from './clients-to-watch';
import {
  ClientSortKey,
  STATS_CHUNK,
  WHOLE_LIST_MAX,
  WHOLE_LIST_PAGE_SIZE,
  chunk,
  clientListQuery,
  hasTag,
  needsWholeList,
  pageSlice,
  parseClientSort,
  sortClientList,
} from './client-list-order';

interface StatusCountResponse {
  active: number;
  archived: number;
  total: number;
}

@Component({
  selector: 'app-clients',
  templateUrl: './clients.component.html',
  styleUrls: ['./clients.component.scss'],
  standalone: true,
  imports: [
    EmptyStateComponent,
    CommonModule,
    FormsModule,
    FeatherModule,
    AddClientModalComponent,
    DeleteClientModalComponent,
    ClientStatusModalComponent,
    ScrollLoaderComponent,
    TranslateModule,
    RouterLink,
    DisplayNamePipe,
  ],
})
export class ClientsComponent implements OnInit, OnDestroy {
  /**
   * The page of clients shown. By name: searched, sorted and paged by the server (2026-11-23). By last activity or
   * adherence, or with a label (2026-12-09): the whole list is read, then sorted, filtered and paged here.
   */
  clients: Client[] = [];
  searchTerm: string = '';
  statusFilter: ClientStatus | 'ALL' = 'ACTIVE';
  /** Order of the server's pages (name A to Z). */
  sortOrder: ClientListSort = 'name';
  /** Order chosen above the list (?sort=activity|adherence; name by default). */
  listSort: ClientSortKey = 'name';
  /** Label chosen above the list (?tag=…); empty: all clients. */
  tagFilter = '';
  /** Labels the coach uses (choices of the label filter). */
  tagOptions: string[] = [];
  /** ?watch=1 (dashboard « Clients à surveiller »): only those clients, each with why (2026-12-09). */
  watchOnly = false;
  /** Why each client is to watch; null: not read, or a server without the list (then the whole list, as before). */
  watchReasons: Map<string, WatchReason[]> | null = null;
  /** The whole list sorted / filtered here; null: the server pages the list. */
  private wholeList: Client[] | null = null;
  /** More clients than WHOLE_LIST_MAX: only the first ones (by name) were sorted. */
  wholeListCut = false;
  readonly wholeListMax = WHOLE_LIST_MAX;
  /** Typing in the search box: one request 300 ms after the last key, back to the first page. */
  private readonly searchTyped = new Subject<string>();
  private searchSubscription?: Subscription;
  /** Number of the last list request: an older answer arriving late is ignored. */
  private listRequest = 0;
  showAddModal = false;
  showDeleteModal = false;
  selectedClient: Client | null = null;
  clientToDelete: Client | null = null;
  /** Removal from the list in progress: a second click does nothing. */
  isRemoving = false;
  isLoading = false;
  /** The list could not be loaded: « Impossible de charger vos clients » and Retry, not « no client yet ». */
  loadError = false;
  openDropdownId: string | null = null;
  /** Last activity and 4-week adherence by client id (filled after the page of clients). */
  clientStats = new Map<string, DashboardClientStats>();

  showStatusModal = false;
  statusModalClient: Client | null = null;
  pendingStatus: ClientStatus | null = null;
  isStatusUpdating = false;

  activeClientLimit = 25;
  statusCounts: StatusCountResponse = {
    active: 0,
    archived: 0,
    total: 0,
  };

  // Pagination
  currentPage = 0;
  pageSize = 10;
  totalPages = 0;
  totalElements = 0;

  firstName = '';
  lastName = '';
  email = '';
  gender = 'MALE';

  constructor(
    private clientService: ClientService,
    private authService: AuthService,
    private workoutPlanService: WorkoutPlanService,
    private router: Router,
    private usersService: UsersService,
    private translate: TranslateService,
    private profileCache: ClientProfileCacheService,
    private invitationService: InvitationService,
    private toastService: ToastService,
    private joinRequestService: JoinRequestService,
    private coachDashboard: CoachDashboardService,
    private route: ActivatedRoute,
    private clientNotes: ClientNotesService,
  ) {}

  /**
   * "Received" filter of the "Waiting" tab: people who asked to join through the sign-up link, and clients put on the waiting list when an
   * invitation found no free slot. Accepting takes a slot (upgrade notice from the interceptor when none is free).
   */
  showRequests = false;
  joinRequests: CoachJoinRequests | null = null;
  joinRequestsLoading = false;
  busyRequestId: string | null = null;
  expandedRequestId: string | null = null;

  get pendingRequests(): CoachJoinRequest[] {
    const list = this.joinRequests?.requests ?? [];
    const term = this.searchTerm.trim().toLowerCase();
    return term ? list.filter((r) => `${r.clientName} ${r.email}`.toLowerCase().includes(term)) : list;
  }

  loadJoinRequests(): void {
    // Team of coaches (TEAM-10): join requests are the head coach's to answer.
    if (this.teamSpaceState.isTeamSpace()) return;
    this.joinRequestsLoading = true;
    this.joinRequestService.getRequests().subscribe({
      next: (data) => { this.joinRequests = data; this.joinRequestsLoading = false; },
      error: () => { this.joinRequestsLoading = false; },
    });
  }

  openRequests(): void {
    this.showRequests = true;
    this.showInvited = false;
    this.openDropdownId = null;
    this.loadJoinRequests();
  }

  acceptRequest(request: CoachJoinRequest): void {
    if (this.busyRequestId) return;
    this.busyRequestId = request.id;
    this.joinRequestService.accept(request.id).subscribe({
      next: () => {
        this.busyRequestId = null;
        this.toastService.success(this.translate.instant('JOIN.ACCEPTED_TOAST', { name: request.clientName }));
        this.loadJoinRequests();
        this.loadClients();
      },
      error: (error) => {
        // CLIENT_LIMIT_REACHED: the upgrade notice is shown by the interceptor.
        this.busyRequestId = null;
        this.showRequestError(error?.error?.code);
        this.loadJoinRequests();
      },
    });
  }

  /** The app's own question window (2026-12-09), instead of the browser's. */
  private readonly confirmDialog = inject(ConfirmDialogService);

  async declineRequest(request: CoachJoinRequest): Promise<void> {
    if (this.busyRequestId) return;
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.DECLINE_REQUEST_TITLE',
      text: 'CONFIRM_ACTION.DECLINE_REQUEST_TEXT',
      params: { name: request.clientName },
      confirm: 'JOIN.DECLINE',
      icon: 'user-x',
    });
    if (!confirmed || this.busyRequestId) return;
    this.busyRequestId = request.id;
    this.joinRequestService.decline(request.id).subscribe({
      next: () => {
        this.busyRequestId = null;
        this.toastService.success(this.translate.instant('JOIN.DECLINED_TOAST'));
        this.loadJoinRequests();
        this.loadInvitations();
      },
      error: (error) => {
        this.busyRequestId = null;
        this.showRequestError(error?.error?.code);
        this.loadJoinRequests();
      },
    });
  }

  private showRequestError(code: string | undefined): void {
    if (code === 'CLIENT_LIMIT_REACHED') return;
    const key = code === 'JOIN_REQUEST_CLIENT_HAS_COACH' ? 'JOIN.ERROR_CLIENT_HAS_COACH'
      : code === 'JOIN_REQUEST_NOT_FOUND' ? 'JOIN.ERROR_REQUEST_GONE' : 'UNEXPECTED_ERROR_RETRY';
    this.toastService.error(this.translate.instant(key));
  }

  toggleRequestMessage(request: CoachJoinRequest): void {
    this.expandedRequestId = this.expandedRequestId === request.id ? null : request.id;
  }

  /** "Sent" filter of the "Waiting" tab: invitations sent but not accepted yet (they take no active-client slot). */
  showInvited = false;
  invitations: CoachInvitation[] = [];
  invitationsLoading = false;
  busyInvitationId: string | null = null;
  copiedInvitationId: string | null = null;
  private readonly inviteBaseUrl = environment.apiUrl + '/invitation/';

  /** Expired invitations stay out of the way: they are listed only under their own filter. */
  invitationFilter: 'PENDING' | 'EXPIRED' = 'PENDING';
  pendingInvitations: CoachInvitation[] = [];
  expiredInvitations: CoachInvitation[] = [];

  /** Invitations of the selected filter matching the search box. */
  get shownInvitations(): CoachInvitation[] {
    const list = this.invitationFilter === 'EXPIRED' ? this.expiredInvitations : this.pendingInvitations;
    const term = (this.searchTerm || '').trim().toLowerCase();
    return term ? list.filter((invitation) => `${invitation.firstName || ''} ${invitation.email}`.toLowerCase().includes(term)) : list;
  }

  setInvitationFilter(filter: 'PENDING' | 'EXPIRED'): void {
    this.invitationFilter = filter;
  }

  loadInvitations(): void {
    // Team of coaches (TEAM-10): inviting clients is the head coach's.
    if (this.inTeamSpace) return;
    this.invitationsLoading = true;
    this.invitationService.getMyInvitations().subscribe({
      next: (invitations) => {
        // Old links created without an email (before invitations were tied to an email) cannot be resent: not listed.
        this.invitations = (invitations || []).filter((invitation) => !!invitation.email?.trim());
        this.pendingInvitations = this.invitations.filter((invitation) => invitation.status !== 'EXPIRED');
        this.expiredInvitations = this.invitations.filter((invitation) => invitation.status === 'EXPIRED');
        this.invitationsLoading = false;
      },
      error: (error) => {
        console.error('Error loading invitations:', error);
        this.invitationsLoading = false;
      },
    });
  }

  openInvited(filter: 'PENDING' | 'EXPIRED' = 'PENDING'): void {
    this.invitationFilter = filter;
    this.showInvited = true;
    this.showRequests = false;
    this.openDropdownId = null;
    this.loadInvitations();
  }

  /**
   * "Waiting" tab: people who are not clients yet, received requests first (the coach has to answer them) then
   * invitations sent. 2026-11-23: its counter is both (requests received + invitations sent and not expired), as the
   * two parts of the tab show them. An invitation blocked by the plan limit with its waiting-list request is listed
   * once, as the request (CE leaves it out of the invitations).
   */
  get waitingTabCount(): number {
    return (this.joinRequests?.requests?.length ?? 0) + this.pendingInvitations.length;
  }

  openWaiting(): void {
    const received = this.joinRequests?.requests?.length ?? 0;
    if (received > 0 || this.pendingInvitations.length === 0) this.openRequests();
    else this.openInvited('PENDING');
  }

  /** Days left before the link stops working (0 on its last day). */
  invitationDaysLeft(invitation: CoachInvitation): number {
    if (!invitation.expiresAt) return 0;
    return Math.max(0, Math.floor((new Date(invitation.expiresAt).getTime() - Date.now()) / 86400000));
  }

  /** "Expiry" column of a pending invitation: today, in 1 day, in N days. */
  invitationExpiryKey(invitation: CoachInvitation): string {
    const days = this.invitationDaysLeft(invitation);
    return days === 0 ? 'INVITATION_EXPIRES_TODAY' : days === 1 ? 'INVITATION_EXPIRES_IN_ONE_DAY' : 'INVITATION_EXPIRES_IN_DAYS';
  }

  copyInvitationLink(invitation: CoachInvitation): void {
    if (invitation.status === 'EXPIRED') return;
    navigator.clipboard.writeText(this.inviteBaseUrl + invitation.token).catch(() => {});
    this.copiedInvitationId = invitation.id;
    setTimeout(() => {
      if (this.copiedInvitationId === invitation.id) this.copiedInvitationId = null;
    }, 2000);
  }

  /** 2026-11-23: never offered for an invitation blocked by the plan limit (CE refuses it while the plan is full). */
  canResend(invitation: CoachInvitation): boolean {
    return invitation.status !== 'BLOCKED';
  }

  resendInvitation(invitation: CoachInvitation): void {
    if (this.busyInvitationId || !this.canResend(invitation)) return;
    this.busyInvitationId = invitation.id;
    this.invitationService.resendInvitation(invitation.id).subscribe({
      next: () => {
        this.busyInvitationId = null;
        this.toastService.success(this.translate.instant('INVITATION_SENT_SUCCESSFULLY'));
        this.loadInvitations();
      },
      error: (error) => {
        this.busyInvitationId = null;
        this.toastService.error(this.translate.instant(
          error?.error?.code === 'INVITATION_BLOCKED_NO_SLOT' ? 'INVITATION_BLOCKED_NO_SLOT' : 'UNABLE_TO_SEND_INVITATION'));
      },
    });
  }

  async cancelInvitation(invitation: CoachInvitation): Promise<void> {
    if (this.busyInvitationId) return;
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.CANCEL_INVITATION_TITLE',
      text: 'CONFIRM_ACTION.CANCEL_INVITATION_TEXT',
      params: { email: invitation.email },
      confirm: 'CANCEL_INVITATION',
      cancel: 'CONFIRM_ACTION.KEEP',
      icon: 'mail',
    });
    if (!confirmed || this.busyInvitationId) return;
    this.busyInvitationId = invitation.id;
    this.invitationService.deleteInvitationByToken(invitation.token).subscribe({
      next: () => {
        this.busyInvitationId = null;
        this.invitations = this.invitations.filter((item) => item.id !== invitation.id);
        this.pendingInvitations = this.pendingInvitations.filter((item) => item.id !== invitation.id);
        this.expiredInvitations = this.expiredInvitations.filter((item) => item.id !== invitation.id);
      },
      error: () => {
        this.busyInvitationId = null;
        this.toastService.error(this.translate.instant('UNEXPECTED_ERROR_RETRY'));
      },
    });
  }

  private profilePrefetchTimer?: ReturnType<typeof setTimeout>;

  /** A short hover (or keyboard focus) on a client starts loading their profile: it opens at once on click. */
  prefetchProfile(client: Client): void {
    clearTimeout(this.profilePrefetchTimer);
    this.profilePrefetchTimer = setTimeout(() => this.profileCache.prefetch(sessionStorage.getItem('userId'), client.id), 150);
  }

  cancelProfilePrefetch(): void {
    clearTimeout(this.profilePrefetchTimer);
  }

  /** Team of coaches (TEAM-09): the head coach's team, for « Followed by » under each client. */
  private readonly teamApi = inject(TeamApiService);
  private readonly teamSpaceState = inject(TeamSpaceService);
  private teamMembers: TeamMember[] = [];

  /** Team of coaches (TEAM-10): adding and inviting clients are the head coach's. */
  get inTeamSpace(): boolean {
    return this.teamSpaceState.isTeamSpace();
  }

  private loadTeam(): void {
    if (this.teamSpaceState.isTeamSpace()) return;
    this.teamApi.team(true).subscribe({
      next: (team) => (this.teamMembers = team.members.filter((m) => m.status !== 'REMOVED' && m.scope === 'ASSIGNED')),
      error: () => (this.teamMembers = []),
    });
  }

  followersOf(client: { id?: string }): string {
    if (!client?.id || !this.teamMembers.length) return '';
    return this.teamMembers.filter((m) => m.assignedClientIds.includes(client.id!))
      .map((m) => `${m.firstName} ${m.lastName}`.trim()).join(', ');
  }

  ngOnInit() {
    this.loadTeam();
    this.searchSubscription = this.searchTyped
      .pipe(debounceTime(300), distinctUntilChanged())
      .subscribe(() => {
        this.currentPage = 0;
        this.loadClients();
      });
    // Order and label of the address (dashboard: « Clients à surveiller » → ?sort=activity).
    this.listSort = parseClientSort(this.route.snapshot.queryParamMap.get('sort'));
    this.tagFilter = (this.route.snapshot.queryParamMap.get('tag') || '').trim();
    this.watchOnly = parseWatch(this.route.snapshot.queryParamMap.get('watch'));
    this.loadClients();
    // Labels shown under each client's name, and the choices of the label filter.
    this.clientNotes.allTags().subscribe({ next: () => (this.tagOptions = this.clientNotes.knownTags()), error: () => {} });
    this.loadInvitations();
    // "/clients?tab=requests": link of the new-request notification and email (also while already on this page).
    if (this.route.snapshot.queryParamMap.get('tab') !== 'requests') this.loadJoinRequests();
    this.route.queryParamMap.subscribe((params) => {
      if (params.get('tab') === 'requests') this.openRequests();
      const sort = parseClientSort(params.get('sort'));
      const tag = (params.get('tag') || '').trim();
      const watch = parseWatch(params.get('watch'));
      if (sort === this.listSort && tag === this.tagFilter && watch === this.watchOnly) return;
      this.listSort = sort;
      this.tagFilter = tag;
      this.watchOnly = watch;
      this.currentPage = 0;
      this.loadClients();
    });
  }

  /** « Trier par » and « Étiquette »: written in the address (kept on reload and on « Retour »), the list follows. */
  onSortChange(value: string): void {
    this.setListOrder(parseClientSort(value), this.tagFilter);
  }

  onTagChange(value: string): void {
    this.setListOrder(this.listSort, value || '');
  }

  private setListOrder(sort: ClientSortKey, tag: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      // ?tab=requests (link of a notification) is used up: kept, it would open the requests again.
      queryParams: { ...clientListQuery(sort, tag), tab: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** « Voir tous les clients »: the list without the « Clients à surveiller » filter. */
  clearWatch(): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { watch: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** The list shows only the clients to watch (active tab, reasons read). */
  get watchActive(): boolean {
    return this.watchOnly && !!this.watchReasons && this.statusFilter === 'ACTIVE' && !this.showInvited && !this.showRequests;
  }

  reasonsOf(client: Client): WatchReason[] {
    return this.watchActive && client?.id ? this.watchReasons?.get(client.id) || [] : [];
  }

  /** Labels of the filter: the ones in use, plus the one of the address when no client has it any more. */
  get tagChoices(): string[] {
    return this.tagFilter && !hasTag(this.tagOptions, this.tagFilter) ? [...this.tagOptions, this.tagFilter] : this.tagOptions;
  }

  ngOnDestroy(): void {
    this.searchSubscription?.unsubscribe();
    clearTimeout(this.profilePrefetchTimer);
  }

  goBack(): void {
    window.history.back();
  }

  async loadClients() {
    this.isLoading = true;
    this.loadError = false;

    try {
      const coachId = sessionStorage.getItem('userId') || await this.authService.extractUserId();

      if (!coachId) {
        console.error('No coach ID found');
        this.isLoading = false;
        this.loadError = true;
        return;
      }

      this.loadStatusCounts(coachId);

      const statusParam = this.statusFilter === 'ALL' ? undefined : this.statusFilter;
      const request = ++this.listRequest;
      this.wholeList = null;
      if (!this.watchedTab()) this.watchReasons = null;
      this.wholeListCut = false;
      if (needsWholeList(this.listSort, this.tagFilter) || this.watchedTab()) {
        this.loadWholeList(coachId, statusParam, request);
        return;
      }

      this.clientService
        .getClientsByCoach(coachId, this.currentPage, this.pageSize, statusParam, true, this.searchTerm, this.sortOrder)
        .subscribe({
          next: (response) => {
            if (request !== this.listRequest) return; // a newer search or page was asked meanwhile
            const clientsData = response.content || response;
            this.clients = clientsData.map((client: Client) => ({
                ...client,
                clientStatus: this.normalizeStatus(client.clientStatus),
            }));

              if (response.totalPages !== undefined) {
                this.totalPages = response.totalPages;
                this.totalElements = response.totalElements;
                this.currentPage = response.number;
              } else {
                this.totalPages = 1;
                this.totalElements = this.clients.length;
                this.currentPage = 0;
              }

            this.enrichClientPhotos(this.clients);
            this.loadClientStats(this.clients);
            this.isLoading = false;
          },
          error: (error) => {
            if (request !== this.listRequest) return;
            console.error('Error loading clients:', error);
            this.clients = [];
            this.loadError = true;
            this.isLoading = false;
          },
        });
    } catch (error) {
      console.error('Error getting coach ID:', error);
      this.isLoading = false;
      this.loadError = true;
    }
  }

  /**
   * Last activity, adherence or a label: the server pages by name only, so the whole list (searched and of the tab
   * shown) is read in pages of 200, filtered by label, its columns read by 100, then sorted and paged here.
   */
  private loadWholeList(coachId: string, status: ClientStatus | undefined, request: number): void {
    const sort = this.listSort;
    const tag = this.tagFilter;
    const search = this.searchTerm;
    const pageOf = (page: number) =>
      this.clientService.getClientsByCoach(coachId, page, WHOLE_LIST_PAGE_SIZE, status, true, search, 'name');
    const tags$: Observable<unknown> = tag ? this.clientNotes.allTags().pipe(catchError(() => of({}))) : of(null);
    // « Clients à surveiller »: an older server without the list gives the whole list, as before.
    const watch$: Observable<Map<string, WatchReason[]> | null> = this.watchedTab()
      ? this.coachDashboard.getClientsToWatch().pipe(map(watchReasonsById), catchError(() => of(null)))
      : of(null);

    this.readAllPages(pageOf)
      .pipe(
        switchMap((read) => tags$.pipe(map(() => ({ ...read, clients: tag ? read.clients.filter((client) => hasTag(this.tagsOf(client), tag)) : read.clients })))),
        switchMap((read) => watch$.pipe(map((reasons) => ({ ...read, reasons, clients: reasons ? onlyWatched(read.clients, reasons) : read.clients })))),
        switchMap((read) => (sort === 'name' ? of([] as DashboardClientStats[]) : this.statsFor(read.clients)).pipe(map((stats) => ({ ...read, stats })))),
      )
      .subscribe({
        next: ({ clients, cut, stats, reasons }) => {
          if (request !== this.listRequest) return; // a newer search, tab or order was asked meanwhile
          this.watchReasons = reasons;
          this.addClientStats(stats);
          this.wholeList = sortClientList(clients, sort, (id) => this.clientStats.get(id));
          this.wholeListCut = cut;
          this.showWholeListPage();
          this.isLoading = false;
        },
        error: (error) => {
          if (request !== this.listRequest) return;
          console.error('Error loading clients:', error);
          this.clients = [];
          this.loadError = true;
          this.isLoading = false;
        },
      });
  }

  /** ?watch=1 applies to the active clients only (the figure counts no archived client). */
  private watchedTab(): boolean {
    return this.watchOnly && this.statusFilter === 'ACTIVE';
  }

  /** Every page of the list (at most WHOLE_LIST_MAX clients); cut: there were more. */
  private readAllPages(pageOf: (page: number) => Observable<any>): Observable<{ clients: Client[]; cut: boolean }> {
    const contentOf = (response: any): Client[] =>
      (response?.content || response || []).map((client: Client) => ({ ...client, clientStatus: this.normalizeStatus(client.clientStatus) }));
    const maxPages = Math.ceil(WHOLE_LIST_MAX / WHOLE_LIST_PAGE_SIZE);
    return pageOf(0).pipe(
      switchMap((first) => {
        const totalPages = Number(first?.totalPages ?? 1);
        const more = Array.from({ length: Math.max(0, Math.min(totalPages, maxPages) - 1) }, (_, index) => pageOf(index + 1));
        return (more.length ? forkJoin(more) : of([] as any[])).pipe(
          map((rest) => ({ clients: [first, ...rest].flatMap(contentOf), cut: totalPages > maxPages })),
        );
      }),
    );
  }

  /** Last activity and adherence of these clients (by 100); a part that fails only leaves those values unknown. */
  private statsFor(clients: Client[]): Observable<DashboardClientStats[]> {
    const parts = chunk(clients.map((client) => client.id).filter((id): id is string => !!id), STATS_CHUNK);
    if (!parts.length) return of([]);
    return forkJoin(parts.map((ids) => this.coachDashboard.getClientStats(ids).pipe(catchError(() => of([] as DashboardClientStats[]))))).pipe(
      map((lists) => lists.flat()),
    );
  }

  private addClientStats(stats: DashboardClientStats[]): void {
    if (!stats.length) return;
    const next = new Map(this.clientStats);
    stats.forEach((stat) => next.set(stat.clientId, stat));
    this.clientStats = next;
  }

  /** The page asked for, out of the list sorted here (no new request). */
  private showWholeListPage(): void {
    const list = this.wholeList || [];
    const slice = pageSlice(list, this.currentPage, this.pageSize);
    this.clients = slice.items;
    this.currentPage = slice.page;
    this.totalPages = slice.totalPages;
    this.totalElements = list.length;
    this.enrichClientPhotos(this.clients);
    // Label only (by name): the columns of the page shown.
    this.loadClientStats(this.clients.filter((client) => !client.id || !this.clientStats.has(client.id)));
  }

  /** Another page: cut from the list sorted here, or asked to the server. */
  private showPage(): void {
    if (this.wholeList) this.showWholeListPage();
    else this.loadClients();
  }

  getClientPhoto(client: Client): string {
    const photo = String(client.avatarUrl || client.image || '').trim();
    return photo && photo.toLowerCase() !== 'not found' ? photo : '';
  }

  onClientPhotoError(client: Client): void {
    client.avatarUrl = '';
    client.image = '';
  }

  private enrichClientPhotos(clients: Client[]): void {
    clients.forEach((client) => {
      if (!client.id || this.getClientPhoto(client)) return;
      // Shared with the client profile: opening a profile does not fetch the photos again.
      this.usersService.getAvatarUrl(client.id).subscribe((avatarUrl) => {
        if (avatarUrl) client.avatarUrl = avatarUrl;
      });
    });
  }

  async loadStatusCounts(coachId?: string) {
    const resolvedCoachId = coachId || (await this.authService.extractUserId());

    if (!resolvedCoachId) {
      return;
    }

    // The counters fill in next to the list (which shows its own loading state): no full-screen loader.
    this.clientService.getClientStatusCounts(resolvedCoachId, true).subscribe({
      next: (counts) => {
        this.statusCounts = {
          active: counts.active || 0,
          archived: counts.archived || 0,
          total: counts.total || 0,
        };
      },
      error: (error) => console.error('Error loading client status counts:', error),
    });
  }

  tagsOf(client: Client): string[] {
    return client?.id ? this.clientNotes.tagsOf(client.id) : [];
  }

  /** Clients: searched by the server in the whole list. Requests and invitations (all loaded) filter at once. */
  onSearch() {
    this.searchTyped.next(this.searchTerm.trim());
  }

  setStatusFilter(status: ClientStatus) {
    this.showInvited = false;
    this.showRequests = false;
    this.statusFilter = status;
    this.currentPage = 0;
    this.openDropdownId = null;
    this.loadClients();
  }

  clearFilters() {
    this.searchTerm = '';
    this.searchTyped.next('');
    this.statusFilter = 'ACTIVE';
    this.currentPage = 0;
    this.loadClients();
  }

  previousPage() {
    if (this.currentPage > 0) {
      this.currentPage--;
      this.showPage();
    }
  }

  nextPage() {
    if (this.currentPage < this.totalPages - 1) {
      this.currentPage++;
      this.showPage();
    }
  }

  get pagesArray(): number[] {
    return Array.from({ length: this.totalPages }, (_, index) => index);
  }

  goToPage(page: number) {
    if (page < 0 || page >= this.totalPages || page === this.currentPage) {
      return;
    }

    this.currentPage = page;
    this.showPage();
  }

  openAddModal() {
    this.resetForm();
    this.showAddModal = true;
  }

  closeAddModal() {
    this.showAddModal = false;
    this.resetForm();
    this.loadInvitations();
    this.loadJoinRequests();
  }

  viewProfile(client: Client) {
    console.log('View profile:', client);
    this.profileCache.prefetch(sessionStorage.getItem('userId'), client.id);
    const url = 'clients/profil-client/' + client.id;
    this.router.navigateByUrl(url, { state: { profileClient: client } });
  }

  /** « Voir comme mon client » from the list: the profile opens with the client's view on top (?apercu=1). */
  previewAsClient(client: Client, event?: Event): void {
    event?.stopPropagation();
    this.openDropdownId = null;
    this.profileCache.prefetch(sessionStorage.getItem('userId'), client.id);
    void this.router.navigate(['/clients/profil-client', client.id], { queryParams: { apercu: 1 }, state: { profileClient: client } });
  }

  sendMessage(client: Client) {
    console.log('Send message to:', client);
  }

  editClient(client: Client) {
    console.log('Edit client:', client);
  }

  toggleDropdown(clientId: string | null, event?: Event) {
    if (this.openDropdownId === clientId) {
      this.openDropdownId = null;
      return;
    }

    this.openDropdownId = clientId;

    if (event && clientId) {
      setTimeout(() => {
        const button = event.target as HTMLElement;
        const dropdown = button
          .closest('.dropdown')
          ?.querySelector('.dropdown-menu') as HTMLElement;

        if (dropdown) {
          const buttonRect = button.getBoundingClientRect();
          const dropdownHeight = 200;
          const viewportHeight = window.innerHeight;

          if (buttonRect.bottom + dropdownHeight > viewportHeight) {
            dropdown.style.top = `${buttonRect.top - dropdownHeight}px`;
          } else {
            dropdown.style.top = `${buttonRect.bottom + 4}px`;
          }

          dropdown.style.left = `${buttonRect.right - 190}px`;
        }
      }, 0);
    }
  }

  /** "Remove from my list" (2026-11-23): never offered for the example client. */
  deleteClient(client: Client) {
    if (client.demo) return;
    this.clientToDelete = client;
    this.showDeleteModal = true;
    this.openDropdownId = null;
  }

  /**
   * The client leaves the coach's lists; their account and history are not erased (CE detaches them). One call at a
   * time; a failure keeps the window open with a message.
   */
  confirmDelete() {
    const client = this.clientToDelete;
    if (!client?.id || this.isRemoving) return;
    this.isRemoving = true;
    this.clientService.deleteClient(client.id).subscribe({
      next: () => {
        this.isRemoving = false;
        this.toastService.success(this.translate.instant('CLIENT_REMOVED_TOAST', { name: displayName(client.firstName) }));
        this.closeDeleteModal();
        this.loadClients();
      },
      error: (error) => {
        this.isRemoving = false;
        console.error('Error removing client:', error);
        this.toastService.error(this.translate.instant('UNEXPECTED_ERROR_RETRY'));
      },
    });
  }

  closeDeleteModal() {
    if (this.isRemoving) return;
    this.showDeleteModal = false;
    this.clientToDelete = null;
  }

  openStatusModal(client: Client, status: ClientStatus, event?: Event) {
    event?.stopPropagation();
    this.statusModalClient = client;
    this.pendingStatus = status;
    this.showStatusModal = true;
    this.openDropdownId = null;
  }

  closeStatusModal() {
    if (this.isStatusUpdating) {
      return;
    }
    this.showStatusModal = false;
    this.statusModalClient = null;
    this.pendingStatus = null;
  }

  confirmStatusChange() {
    if (!this.statusModalClient?.id || !this.pendingStatus) {
      return;
    }

    this.isStatusUpdating = true;

    this.clientService.updateClientStatus(this.statusModalClient.id, this.pendingStatus).subscribe({
      next: () => {
        this.isStatusUpdating = false;
        this.closeStatusModal();
        this.loadClients();
      },
      error: (error) => {
        this.isStatusUpdating = false;
        // 2026-11-23: a readable message instead of the console. A full plan opens the plan notice (interceptor).
        const key = clientStatusErrorKey(error);
        if (key) this.toastService.error(this.translate.instant(key));
        this.closeStatusModal();
        if (error?.error?.code === 'CLIENT_LEFT_COACH') this.loadClients();
      },
    });
  }

  /** 2026-11-23: a former client (left, or removed by another coach) cannot be reactivated by this coach. */
  canReactivate(client: Client): boolean {
    return this.getClientStatus(client) === 'ARCHIVED' && !client.formerClient;
  }

  formerClientLabel(client: Client): string {
    return client.leftForAnotherCoach ? 'CLIENT_LEFT_FOR_ANOTHER_COACH' : 'CLIENT_LEFT_YOUR_COACHING';
  }

  getActiveProgressWidth(): number {
    if (!this.activeClientLimit) {
      return 0;
    }

    return Math.min(100, Math.round((this.statusCounts.active / this.activeClientLimit) * 100));
  }

  getRemainingActiveSlots(): number {
    return Math.max(0, this.activeClientLimit - this.statusCounts.active);
  }

  normalizeStatus(status?: string | null): ClientStatus {
    if (status && status !== 'ACTIVE') {
      return 'ARCHIVED';
    }

    return 'ACTIVE';
  }

  getClientStatus(client: Client): ClientStatus {
    return this.normalizeStatus(client.clientStatus);
  }

  getClientStatusLabel(client: Client): string {
    const status = this.getClientStatus(client);
    return this.translate.instant(`CLIENT_STATUS_${status}`);
  }

  createWorkoutPlan(client: Client) {
    const targetClients = [
      '69034e9003d1617157ea2826',
      '69034e9003d1617157ea2825',
      '69034b0987c1e9bb68532663',
      '69034b0987c1e9bb68532662',
    ];

    if (!targetClients.includes(client.id!)) {
      console.log('Workout plan not available for this client');
      return;
    }

    const workoutPlan = {
      clientId: client.id!,
      name: `${client.firstName}'s Workout Plan`,
      description: 'Custom workout plan',
      exercises: [
        {
          exerciseId: '1',
          exerciseName: 'Push-ups',
          sets: 3,
          reps: 15,
          restTime: 60,
        },
        {
          exerciseId: '2',
          exerciseName: 'Squats',
          sets: 3,
          reps: 12,
          restTime: 90,
        },
        {
          exerciseId: '3',
          exerciseName: 'Plank',
          sets: 3,
          reps: 1,
          restTime: 60,
          notes: 'Hold for 30 seconds',
        },
      ],
      isActive: true,
    };

    this.workoutPlanService.createWorkoutPlan(workoutPlan).subscribe({
      next: (plan) => {
        console.log('Workout plan created:', plan);
        this.toastService.success(this.translate.instant('WORKOUT_PLAN_CREATED_FOR', {
          name: displayFullName(client.firstName, client.lastName),
        }));
      },
      error: (error) => {
        console.error('Error creating workout plan:', error);
        this.toastService.error(this.translate.instant('CREATE_WORKOUT_PLAN_ERROR'));
      },
    });
  }

  resetForm() {
    this.firstName = '';
    this.lastName = '';
    this.email = '';
    this.gender = 'MALE';
  }

  /** Real columns of the list: one request for the page shown; a failure only leaves the columns empty. */
  private loadClientStats(clients: Client[]): void {
    const ids = clients.map((client) => client.id).filter((id): id is string => !!id);
    if (!ids.length) return;
    this.coachDashboard.getClientStats(ids).subscribe({
      next: (stats) => this.addClientStats(stats),
      error: () => undefined,
    });
  }

  statsOf(client: Client): DashboardClientStats | undefined {
    return client.id ? this.clientStats.get(client.id) : undefined;
  }

  /** Red under 50 %, orange under 75 %, green from 75 % (same thresholds as the dashboard card). */
  adherenceLevel(stats: DashboardClientStats | undefined): 'low' | 'mid' | 'good' | 'none' {
    if (stats?.rate == null) return 'none';
    return stats.rate < 50 ? 'low' : stats.rate < 75 ? 'mid' : 'good';
  }

  /** "Today", "Yesterday", "3 d ago" or "Never", by calendar day. */
  lastActivityLabel(stats: DashboardClientStats | undefined): string {
    if (!stats) return '';
    if (!stats.lastActivityAt) return this.translate.instant('LAST_ACTIVITY_NEVER');
    const last = new Date(stats.lastActivityAt);
    const today = new Date();
    const days = Math.round(
      (new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
        - new Date(last.getFullYear(), last.getMonth(), last.getDate()).getTime()) / 86_400_000,
    );
    if (days <= 0) return this.translate.instant('LAST_ACTIVITY_TODAY');
    if (days === 1) return this.translate.instant('LAST_ACTIVITY_YESTERDAY');
    return this.translate.instant('LAST_ACTIVITY_DAYS', { count: days });
  }

  /** Inactive for the dashboard's "inactive" number of days or more (Settings › Notifications: 7 unless chosen). */
  lastActivityLate(stats: DashboardClientStats | undefined): boolean {
    if (!stats) return false;
    return inactiveSince(stats.lastActivityAt, this.coachSettingsForInactivity.getInactiveDays());
  }

  private readonly coachSettingsForInactivity = inject(CoachSettingsService);

  getClientProgram(client: any): string {
    return client.currentProgramName || client.lastProgramName || client.program || '';
  }


}
