import { CommonModule, Location } from '@angular/common';
import { ShowMeHintComponent } from 'app/components/show-me/show-me-hint.component';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subscription, firstValueFrom } from 'rxjs';
import { AuthService } from '../../config/auth.service';
import { ClientService } from '../../service/client.service';
import { TeamApiService, TeamFollowUp, TeamInvite, TeamMember, TeamView } from '../../service/team-api.service';
import { TeamLevel, TeamModule, TeamScope, moduleLevel } from '../../service/team-space.service';
import { TeamHistoryComponent } from './team-history.component';
import { goBackInApp } from '../../service/back-navigation.service';
import { intlLocale } from '../../shared/i18n/app-lang';
import { FollowUpChip, FollowUpLine, followUpLine, hasFollowUp } from './team-follow-up';

const MODULES: TeamModule[] = ['TRAINING', 'NUTRITION', 'TRACKING', 'PHOTOS', 'CHAT', 'NOTES'];
const LEVELS: TeamLevel[] = ['NONE', 'READ', 'EDIT'];

/**
 * The levels a new invitation starts with (Équipe 2026-12-29, audit 11): private notes and messages in « Lecture »,
 * the rest in « Modification ». PHOTOS goes with TRACKING, as everywhere else.
 */
const INVITE_DEFAULT: Record<TeamModule, TeamLevel> = {
  TRAINING: 'EDIT', NUTRITION: 'EDIT', TRACKING: 'EDIT', PHOTOS: 'EDIT', CHAT: 'READ', NOTES: 'READ',
};

/** Ready-made access, then adjusted module by module (spec, « Accès par module »). */
const PROFILES: Record<string, Record<TeamModule, TeamLevel>> = {
  FULL: { TRAINING: 'EDIT', NUTRITION: 'EDIT', TRACKING: 'EDIT', PHOTOS: 'EDIT', CHAT: 'EDIT', NOTES: 'EDIT' },
  NUTRITION: { TRAINING: 'READ', NUTRITION: 'EDIT', TRACKING: 'READ', PHOTOS: 'READ', CHAT: 'EDIT', NOTES: 'EDIT' },
  TRAINER: { TRAINING: 'EDIT', NUTRITION: 'READ', TRACKING: 'READ', PHOTOS: 'READ', CHAT: 'EDIT', NOTES: 'EDIT' },
};

interface ClientChoice {
  id: string;
  name: string;
}

interface Draft {
  memberId: string | null;
  email: string;
  firstName: string;
  lastName: string;
  scope: TeamScope;
  assignedClientIds: string[];
  permissions: Record<TeamModule, TeamLevel>;
  /** « Peut modifier la bibliothèque » (2026-12-24): Non unless the head coach says so. */
  libraryEdit: boolean;
}

/** The modules that have a library: programs and exercises, nutrition, check-ins and habits. */
const LIBRARY_MODULES: TeamModule[] = ['TRAINING', 'NUTRITION', 'TRACKING'];

/**
 * Team of coaches (TEAM-09): the head coach's team page. Same language as the other list pages (page header, table that
 * becomes cards on a phone, « Actions » menu) and the dashboard drawers for inviting a coach or changing his access.
 */
@Component({
  selector: 'app-team',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule, TeamHistoryComponent, ShowMeHintComponent],
  templateUrl: './team.component.html',
  styleUrls: ['./team.component.scss'],
})
export class TeamComponent implements OnInit, OnDestroy {
  team: TeamView | null = null;
  clients: ClientChoice[] = [];
  draft: Draft | null = null;
  error = '';
  draftError = '';
  busy = false;
  readonly modules = MODULES;
  readonly levels = LEVELS;
  /** Same icons as the menu of the app. */
  readonly moduleIcons: Record<TeamModule, string> = {
    TRAINING: 'dumbbell', NUTRITION: 'apple', TRACKING: 'clipboard-list', PHOTOS: 'camera', CHAT: 'message-square',
    NOTES: 'file-text',
  };
  /** Member whose « Actions » menu is open. */
  menuFor: string | null = null;
  clientSearch = '';
  @ViewChild('emailField') private emailField?: ElementRef<HTMLInputElement>;
  ownerId: string | null = null;
  /** TEAM-16: the history opened on one client (« See the history » of a client's page). */
  historyClientId: string | null = null;
  /** Équipe 2026-12-29: the history opened on one person (?historyPerson=). */
  historyActorId: string | null = null;
  /**
   * Équipe 2026-12-29: the follow-up of each assistant (GET /api/team/follow-up), read when the page opens and after
   * each change of the team. null while reading or when it failed: the page then works as before.
   */
  followUp: TeamFollowUp | null = null;
  /** The line of each member, by member id: built once per reading (stable for the template). */
  private followUpLines = new Map<string, FollowUpLine>();
  private followUpRequest = 0;
  private langChange?: Subscription;
  @ViewChild(TeamHistoryComponent) private history?: TeamHistoryComponent;
  @ViewChild(TeamHistoryComponent, { read: ElementRef }) private historyElement?: ElementRef<HTMLElement>;
  /** Read again by the history after a change made on this page. */
  version = 0;
  /** The app's own question window (2026-12-09), instead of the browser's. */
  private readonly confirmDialog = inject(ConfirmDialogService);
  /** The form as it opened: a change since then is not closed by Escape or a click beside it without asking. */
  private draftStart = '';
  /** The « close without saving? » question is open. */
  private askingClose = false;

  constructor(public api: TeamApiService, private auth: AuthService, private clientService: ClientService,
              private translate: TranslateService, private route: ActivatedRoute, private location: Location) {}

  get activeCount(): number {
    return this.team?.members.filter((m) => m.status === 'ACTIVE').length ?? 0;
  }

  /** Invitations still waiting for an answer: an expired one is not counted (audit équipe 2026-12-28). */
  get invitedCount(): number {
    return this.team?.members.filter((m) => m.status === 'INVITED' && !this.isExpired(m)).length ?? 0;
  }

  /**
   * An invitation past its date (audit équipe 2026-12-28): shown « Expirée », no longer « Invité » (pending); « Renvoyer »
   * gives it a new date. The server stops counting it in the seats.
   */
  isExpired(member: TeamMember): boolean {
    if (member.status !== 'INVITED' || !member.invitationExpiresAt) return false;
    const end = Date.parse(member.invitationExpiresAt);
    return Number.isFinite(end) && end < Date.now();
  }

  /** The badge of a member: his status, or « Expirée » for an invitation past its date. */
  statusOf(member: TeamMember): string {
    return this.isExpired(member) ? 'EXPIRED' : member.status;
  }

  /** The follow-up line of an active or suspended member, once read; null otherwise (nothing is shown). */
  followUpOf(member: TeamMember): FollowUpLine | null {
    return hasFollowUp(member) ? this.followUpLines.get(member.id) ?? null : null;
  }

  byKind(_index: number, chip: FollowUpChip): string {
    return chip.kind;
  }

  /** « Voir ce qu'a fait Sami »: his first name, or what names him on the page. */
  firstNameOf(member: TeamMember): string {
    return member.firstName?.trim() || this.nameOf(member);
  }

  /**
   * « Voir ce qu'a fait … »: the history below, on this person only, brought into view. The heading takes the focus,
   * so that a keyboard or a screen reader follows.
   */
  showWork(member: TeamMember): void {
    if (!member.userId) return;
    this.history?.showPerson(member.userId);
    const section = this.historyElement?.nativeElement;
    if (!section) return;
    const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    section.querySelector<HTMLElement>('#team-history-title')?.focus({ preventScroll: true });
  }

  get filteredClients(): ClientChoice[] {
    const term = this.clientSearch.trim().toLowerCase();
    return term ? this.clients.filter((c) => c.name.toLowerCase().includes(term)) : this.clients;
  }

  /** An invitation needs an address; access changes can always be saved. */
  get canSave(): boolean {
    return !!this.draft && (!!this.draft.memberId || this.draft.email.trim().length > 3);
  }

  goBack(): void {
    goBackInApp('/coach-dashboard');
  }

  byId(_index: number, item: { id: string }): string {
    return item.id;
  }

  nameOf(member: TeamMember): string {
    return `${member.firstName ?? ''} ${member.lastName ?? ''}`.trim() || member.email;
  }

  initials(member: TeamMember): string {
    return this.initialsOf(member.firstName, member.lastName, member.email);
  }

  initialsOf(...parts: (string | null | undefined)[]): string {
    const words = parts.filter((p): p is string => !!p && !!p.trim()).join(' ').split(/[\s@.]+/).filter(Boolean);
    return words.slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';
  }

  /** One of the five pastel tones of the dashboard avatars, stable for an id. */
  tone(id: string | null | undefined): number {
    let hash = 0;
    for (const char of id ?? '') hash = (hash * 31 + char.charCodeAt(0)) | 0;
    return Math.abs(hash) % 5;
  }

  /** The modules the coach was given, in the order of the form. */
  granted(member: TeamMember): { module: TeamModule; level: TeamLevel }[] {
    return MODULES.map((module) => ({ module, level: moduleLevel(member.permissions, module) }))
      .filter((g) => g.level !== 'NONE');
  }

  /** The ready-made profile the access match, if any (highlighted in the form). */
  profileOf(draft: Draft): string | null {
    return Object.keys(PROFILES).find((key) => MODULES.every((m) => PROFILES[key][m] === draft.permissions[m])) ?? null;
  }

  /** The question only makes sense for somebody who writes in at least one module of the library. */
  asksLibrary(draft: Draft): boolean {
    return LIBRARY_MODULES.some((module) => draft.permissions[module] === 'EDIT');
  }

  toggleMenu(id: string, event: Event): void {
    event.stopPropagation();
    this.menuFor = this.menuFor === id ? null : id;
  }

  @HostListener('document:click')
  closeMenu(): void {
    this.menuFor = null;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.draft) void this.requestCloseDraft();
    else this.menuFor = null;
  }

  closeDraft(): void {
    this.draft = null;
    this.draftError = '';
  }

  /** Something typed or chosen since the form opened. */
  get draftChanged(): boolean {
    return !!this.draft && JSON.stringify(this.draft) !== this.draftStart;
  }

  /**
   * Équipe 2026-12-29 (audit 11): Escape or a click beside the form closed it and what was typed was lost. Now it asks
   * first when something changed.
   */
  async requestCloseDraft(): Promise<void> {
    if (!this.draft || this.askingClose || this.busy) return;
    if (!this.draftChanged) {
      this.closeDraft();
      return;
    }
    this.askingClose = true;
    try {
      const close = await this.confirmDialog.ask({
        title: this.draft.memberId ? 'COACH_TEAM_DISCARD_EDIT_TITLE' : 'COACH_TEAM_DISCARD_INVITE_TITLE',
        text: 'COACH_TEAM_DISCARD_TEXT',
        confirm: 'COACH_TEAM_DISCARD_CONFIRM',
        cancel: 'COACH_TEAM_DISCARD_KEEP',
      });
      if (close) this.closeDraft();
    } finally {
      this.askingClose = false;
    }
  }

  /** Assigned clients chosen, but none: the coach would see no client at all. */
  noClientChosen(draft: Draft): boolean {
    return draft.scope === 'ASSIGNED' && !draft.assignedClientIds.length;
  }

  get full(): boolean {
    return !!this.team && this.team.seats.limit !== null && this.team.seats.used >= this.team.seats.limit;
  }

  async ngOnInit(): Promise<void> {
    this.historyClientId = this.route.snapshot.queryParamMap.get('historyClient');
    this.historyActorId = this.route.snapshot.queryParamMap.get('historyPerson');
    // The exact moment of a last visit is written in the language of the app.
    this.langChange = this.translate.onLangChange?.subscribe(() => this.buildFollowUpLines());
    await this.reload();
    const ownerId = await this.auth.extractUserId();
    this.ownerId = ownerId;
    if (!ownerId) return;
    try {
      const list = await firstValueFrom(this.clientService.getActiveClientsForAssignment(ownerId, true));
      this.clients = list.map((c: any) => ({ id: c.id, name: `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.email }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      this.clients = [];
    }
  }

  ngOnDestroy(): void {
    this.langChange?.unsubscribe();
  }

  openInvite(): void {
    this.menuFor = null;
    this.clientSearch = '';
    this.draftError = '';
    this.draft = { memberId: null, email: '', firstName: '', lastName: '', scope: 'ASSIGNED', assignedClientIds: [],
      permissions: { ...INVITE_DEFAULT }, libraryEdit: false };
    this.draftStart = JSON.stringify(this.draft);
    setTimeout(() => this.emailField?.nativeElement.focus());
  }

  openEdit(member: TeamMember): void {
    this.menuFor = null;
    this.clientSearch = '';
    this.draftError = '';
    const permissions = { ...PROFILES['FULL'] };
    for (const module of MODULES) permissions[module] = moduleLevel(member.permissions, module);
    this.draft = { memberId: member.id, email: member.email, firstName: member.firstName, lastName: member.lastName,
      scope: member.scope, assignedClientIds: [...member.assignedClientIds], permissions,
      libraryEdit: member.libraryEdit === true };
    this.draftStart = JSON.stringify(this.draft);
  }

  applyProfile(profile: string): void {
    if (this.draft) this.draft.permissions = { ...PROFILES[profile] };
  }

  toggleClient(id: string): void {
    if (!this.draft) return;
    const list = this.draft.assignedClientIds;
    this.draft.assignedClientIds = list.includes(id) ? list.filter((c) => c !== id) : [...list, id];
  }

  async save(): Promise<void> {
    const draft = this.draft;
    if (!draft || this.busy) return;
    // Équipe 2026-12-29 (audit 11): an invitation with « Clients assignés » and no client is asked once more.
    if (!draft.memberId && this.noClientChosen(draft)) {
      this.busy = true;
      const send = await this.confirmDialog.ask({
        title: 'COACH_TEAM_NO_CLIENT_TITLE',
        text: 'COACH_TEAM_NO_CLIENT_WARNING',
        confirm: 'COACH_TEAM_SEND_INVITE',
        tone: 'primary',
        icon: 'users',
      });
      this.busy = false;
      if (!send || this.draft !== draft) return;
    }
    this.busy = true;
    this.draftError = '';
    try {
      if (draft.memberId) {
        await firstValueFrom(this.api.update(draft.memberId, {
          scope: draft.scope, assignedClientIds: draft.assignedClientIds, permissions: draft.permissions,
          libraryEdit: draft.libraryEdit,
        }));
      } else {
        const invite: TeamInvite = { email: draft.email.trim(), firstName: draft.firstName.trim(), lastName: draft.lastName.trim(),
          scope: draft.scope, assignedClientIds: draft.assignedClientIds, permissions: draft.permissions,
          libraryEdit: draft.libraryEdit };
        await firstValueFrom(this.api.invite(invite));
      }
      this.draft = null;
      await this.reload();
      this.version++;
    } catch (failure: any) {
      this.draftError = TeamComponent.message(failure?.error?.code);
    } finally {
      this.busy = false;
    }
  }

  async remove(member: TeamMember): Promise<void> {
    this.menuFor = null;
    const name = this.nameOf(member);
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.REMOVE_TEAM_MEMBER_TITLE',
      text: 'CONFIRM_ACTION.REMOVE_TEAM_MEMBER_TEXT',
      params: { name },
      confirm: 'REMOVE',
      icon: 'user-x',
    });
    if (!confirmed) return;
    await this.run(this.api.remove(member.id));
  }

  /** Équipe 2026-12-29 (audit 11): « Annuler l'invitation » asks first (the link stops working). */
  async cancelInvite(member: TeamMember): Promise<void> {
    this.menuFor = null;
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.CANCEL_INVITATION_TITLE',
      text: 'CONFIRM_ACTION.CANCEL_INVITATION_TEXT',
      params: { email: member.email },
      confirm: 'COACH_TEAM_CANCEL_INVITE',
      cancel: 'CONFIRM_ACTION.KEEP',
      icon: 'x-circle',
    });
    if (!confirmed) return;
    await this.run(this.api.cancel(member.id));
  }

  /** Équipe 2026-12-29 (audit 11): « Suspendre » asks first (he loses access to the clients at once). */
  async suspend(member: TeamMember): Promise<void> {
    this.menuFor = null;
    const confirmed = await this.confirmDialog.ask({
      title: 'COACH_TEAM_SUSPEND_TITLE',
      text: 'COACH_TEAM_SUSPEND_TEXT',
      params: { name: this.nameOf(member) },
      confirm: 'COACH_TEAM_SUSPEND',
      icon: 'pause-circle',
    });
    if (!confirmed) return;
    await this.run(this.api.suspend(member.id));
  }

  async run(call: import('rxjs').Observable<unknown>): Promise<void> {
    this.menuFor = null;
    this.error = '';
    try {
      await firstValueFrom(call, { defaultValue: undefined });
      await this.reload();
      this.version++;
    } catch (failure: any) {
      this.error = TeamComponent.message(failure?.error?.code);
    }
  }

  private async reload(): Promise<void> {
    void this.loadFollowUp(); // at the same time as the team; never fails
    try {
      // Quiet (Équipe 2026-12-29): the failure is said once, under the list.
      this.team = await firstValueFrom(this.api.team(true));
    } catch {
      this.error = 'COACH_TEAM_ERR_GENERIC';
    }
    this.buildFollowUpLines();
  }

  /**
   * Équipe 2026-12-29: GET /api/team/follow-up. No polling: read when the page opens and after a change of the team.
   * When it fails the lines are not shown, without any message (the page works as before).
   */
  async loadFollowUp(): Promise<void> {
    const request = ++this.followUpRequest;
    let result: TeamFollowUp | null = null;
    try {
      const answer = await firstValueFrom(this.api.followUp());
      result = answer && Array.isArray(answer.members) ? answer : null;
    } catch {
      result = null;
    }
    if (request !== this.followUpRequest) return; // a newer reading was asked meanwhile
    this.followUp = result;
    this.buildFollowUpLines();
  }

  /** One line per active or suspended member found in the follow-up (matched by member id). */
  buildFollowUpLines(): void {
    const lines = new Map<string, FollowUpLine>();
    const now = new Date();
    const format = new Intl.DateTimeFormat(intlLocale(this.translate?.currentLang),
      { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const byId = new Map((this.followUp?.members ?? []).filter((f) => !!f?.memberId).map((f) => [f.memberId, f] as const));
    for (const member of this.team?.members ?? []) {
      const data = byId.get(member.id);
      if (data && hasFollowUp(member)) {
        lines.set(member.id, followUpLine(data, member, this.followUp?.days, now, (date) => format.format(date)));
      }
    }
    this.followUpLines = lines;
  }

  private static message(code: string | undefined): string {
    switch (code) {
      case 'TEAM_SEATS_EXHAUSTED': return 'COACH_TEAM_ERR_SEATS';
      case 'TEAM_MEMBER_EXISTS': return 'COACH_TEAM_ERR_EXISTS';
      case 'TEAM_EMAIL_IS_OWNER': return 'COACH_TEAM_ERR_OWNER';
      case 'TEAM_EMAIL_INVALID': return 'COACH_TEAM_ERR_EMAIL';
      default: return 'COACH_TEAM_ERR_GENERIC';
    }
  }
}
