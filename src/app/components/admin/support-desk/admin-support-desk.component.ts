import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subject, Subscription, takeUntil } from 'rxjs';
import { AuthService } from 'app/config/auth.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { ChatWebsocketService } from 'app/service/chat-websocket.service';
import {
  AdminSupportService, DeskCoach, DeskCounts, DeskDetail, DeskTicket, DeskView, TeamMember, normalizeDeskTicket,
} from 'app/service/admin-support.service';
import {
  SUPPORT_CHAT_MAX, SUPPORT_FILE_MAX, SupportLine, mergeSupportLines, normalizeSupportLine, supportDate,
} from 'app/service/support-chat.service';
import { supportEventKey } from '@shared/components/support-chat/support-chat.component';
import { goBackInApp } from '../../../service/back-navigation.service';

type DeskTab = 'waiting' | 'in_progress' | 'closed';

/** After one hour, a waiting request shows in red. */
const LATE_AFTER_MS = 60 * 60 * 1000;

/**
 * Admin › Support (2027-01-02): the coaches' requests. « À prendre » (oldest first), « En cours » (mine first, then the
 * others'), « Terminées ». A request opened shows the coach's whole thread, his card, and « Prendre en charge »,
 * « Passer à… », « Terminer ». Everything comes live: new requests, the coach's messages, « écrit… », « Vu ».
 */
@Component({
  selector: 'app-admin-support-desk',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, FeatherModule],
  templateUrl: './admin-support-desk.component.html',
  styleUrls: ['./admin-support-desk.component.scss'],
})
export class AdminSupportDeskComponent implements OnInit, OnDestroy {
  private readonly desk = inject(AdminSupportService);
  private readonly ws = inject(ChatWebsocketService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly confirm = inject(ConfirmDialogService);

  readonly tabs: { value: DeskTab; label: string }[] = [
    { value: 'waiting', label: 'ADMIN_SUPPORT.TAB_WAITING' },
    { value: 'in_progress', label: 'ADMIN_SUPPORT.TAB_IN_PROGRESS' },
    { value: 'closed', label: 'ADMIN_SUPPORT.TAB_CLOSED' },
  ];
  readonly max = SUPPORT_CHAT_MAX;

  tab: DeskTab = 'waiting';
  tickets: DeskTicket[] = [];
  counts: DeskCounts | null = null;
  listLoading = false;
  listError = false;
  myId: string | null = null;
  now = Date.now();

  selected: DeskTicket | null = null;
  coach: DeskCoach | null = null;
  coachLastReadAt: string | null = null;
  lines: SupportLine[] = [];
  hasMore = false;
  threadLoading = false;
  loadingOlder = false;
  coachTyping = false;
  team: TeamMember[] = [];
  handOverOpen = false;
  showCard = false;

  text = '';
  file: File | null = null;
  busy = false;
  error: string | null = null;
  readonly urls: Record<string, string> = {};
  private readonly asked = new Set<string>();

  @ViewChild('scroller') scroller?: ElementRef<HTMLElement>;
  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;

  private readonly destroy$ = new Subject<void>();
  private listenedCoach: string | null = null;
  private reloadTimer: ReturnType<typeof setTimeout> | null = null;
  private typingTimer: ReturnType<typeof setTimeout> | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;
  private lastTypingSent = 0;
  private detailSub?: Subscription;

  async ngOnInit(): Promise<void> {
    this.myId = await this.auth.actorId();
    this.desk.counts$.pipe(takeUntil(this.destroy$)).subscribe(counts => (this.counts = counts));
    this.desk.refreshCounts();
    this.desk.listenDesk(event => this.onDeskEvent(event));
    this.ws.reconnected$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.reloadList();
      if (this.selected) this.openTicket(this.selected.id, false);
    });
    this.desk.team().subscribe({ next: team => (this.team = team || []), error: () => undefined });
    this.clock = setInterval(() => (this.now = Date.now()), 30_000);

    const ticketId = this.route.snapshot.queryParamMap.get('ticket');
    if (ticketId) this.openTicket(ticketId, true);
    else this.loadList();
  }

  ngOnDestroy(): void {
    this.desk.stopDesk();
    if (this.listenedCoach) this.desk.stopThread(this.listenedCoach);
    if (this.clock) clearInterval(this.clock);
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    if (this.typingTimer) clearTimeout(this.typingTimer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  back(): void { goBackInApp('/admin/dashboard'); }

  // ── The list ───────────────────────────────────────────────────────────────
  setTab(tab: DeskTab): void {
    if (this.tab === tab) return;
    this.tab = tab;
    this.loadList();
  }

  loadList(): void {
    this.listLoading = true;
    this.listError = false;
    this.desk.list(this.tab as DeskView).subscribe({
      next: list => {
        // « En cours »: mine first (the server gives the latest activity first).
        this.tickets = this.tab === 'in_progress'
          ? [...list.filter(t => this.isMine(t)), ...list.filter(t => !this.isMine(t))]
          : list;
        this.listLoading = false;
      },
      error: () => {
        this.listLoading = false;
        this.listError = true;
      },
    });
  }

  private reloadList(): void {
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => {
      this.loadList();
      this.desk.refreshCounts();
    }, 300);
  }

  tabCount(tab: DeskTab): number | null {
    if (!this.counts) return null;
    if (tab === 'waiting') return this.counts.waiting;
    if (tab === 'in_progress') return this.counts.inProgress;
    return null;
  }

  isMine(ticket: DeskTicket | null): boolean {
    return !!ticket && !!this.myId && ticket.assigneeId === this.myId;
  }

  /** « 12 min », « 2 h 05 », « 3 j ». */
  since(iso?: string | null): string {
    if (!iso) return '';
    const minutes = Math.max(0, Math.floor((this.now - new Date(iso).getTime()) / 60_000));
    if (minutes < 1) return this.translate.instant('ADMIN_SUPPORT.JUST_NOW');
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h ${String(minutes % 60).padStart(2, '0')}`;
    return `${Math.floor(hours / 24)} j`;
  }

  isLate(ticket: DeskTicket): boolean {
    return ticket.status === 'WAITING' && !!ticket.waitingSince && this.now - new Date(ticket.waitingSince).getTime() > LATE_AFTER_MS;
  }

  ratingFace(rating?: number | null): string {
    return rating === 3 ? '😀' : rating === 2 ? '🙂' : rating === 1 ? '🙁' : '';
  }

  // ── One request ────────────────────────────────────────────────────────────
  openTicket(ticketId: string, switchTab = true): void {
    this.detailSub?.unsubscribe();
    this.error = null;
    this.handOverOpen = false;
    this.detailSub = this.desk.detail(ticketId).subscribe({
      next: detail => {
        const coachChanged = this.selected?.coachId !== detail.ticket.coachId;
        this.applyDetail(detail);
        if (switchTab) {
          const tab: DeskTab = detail.ticket.status === 'WAITING' ? 'waiting'
            : detail.ticket.status === 'IN_PROGRESS' ? 'in_progress' : 'closed';
          if (tab !== this.tab || !this.tickets.length) {
            this.tab = tab;
            this.loadList();
          }
        }
        if (coachChanged || !this.lines.length) this.loadThread();
        this.listenTo(detail.ticket.coachId);
        this.router.navigate([], { queryParams: { ticket: ticketId }, replaceUrl: true });
        if (detail.ticket.unreadForSupport > 0 && this.canWrite) this.desk.read(ticketId);
      },
      error: () => (this.error = 'ADMIN_SUPPORT.ERROR_LOAD'),
    });
  }

  closeDetail(): void {
    if (this.listenedCoach) this.desk.stopThread(this.listenedCoach);
    this.listenedCoach = null;
    this.selected = null;
    this.coach = null;
    this.lines = [];
    this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  private applyDetail(detail: DeskDetail): void {
    if (this.selected?.coachId !== detail.ticket.coachId) {
      this.lines = [];
      this.text = '';
      this.file = null;
      this.coachTyping = false;
    }
    this.selected = detail.ticket;
    this.coach = detail.coach;
    this.coachLastReadAt = detail.coachLastReadAt ?? null;
  }

  private loadThread(): void {
    if (!this.selected) return;
    const coachId = this.selected.coachId;
    this.threadLoading = true;
    this.desk.messages(coachId).subscribe({
      next: page => {
        if (this.selected?.coachId !== coachId) return;
        this.lines = page.messages;
        this.hasMore = page.hasMore;
        this.threadLoading = false;
        this.scrollToBottom();
      },
      error: () => {
        this.threadLoading = false;
        this.error = 'ADMIN_SUPPORT.ERROR_LOAD';
      },
    });
  }

  loadOlder(): void {
    const el = this.scroller?.nativeElement;
    if (!this.selected || this.loadingOlder || !el) return;
    this.loadingOlder = true;
    const height = el.scrollHeight;
    this.desk.messages(this.selected.coachId, this.lines[0]?.createdAt).subscribe({
      next: page => {
        this.lines = mergeSupportLines(this.lines, page.messages);
        this.hasMore = page.hasMore;
        this.loadingOlder = false;
        requestAnimationFrame(() => (el.scrollTop += el.scrollHeight - height));
      },
      error: () => (this.loadingOlder = false),
    });
  }

  private listenTo(coachId: string): void {
    if (this.listenedCoach === coachId) return;
    if (this.listenedCoach) this.desk.stopThread(this.listenedCoach);
    this.listenedCoach = coachId;
    this.desk.listenThread(coachId, event => this.onThreadEvent(coachId, event));
  }

  private onDeskEvent(event: any): void {
    if (event?.kind !== 'TICKET' || !event.ticket?.id) return;
    const ticket = normalizeDeskTicket(event.ticket);
    if (this.selected?.id === ticket.id) this.selected = ticket;
    this.reloadList();
  }

  private onThreadEvent(coachId: string, event: any): void {
    if (this.selected?.coachId !== coachId) return;
    switch (event?.kind) {
      case 'MESSAGE': {
        if (!event.message?.id) return;
        const line = normalizeSupportLine(event.message);
        const near = this.nearBottom();
        this.lines = mergeSupportLines(this.lines, [line]);
        if (line.authorRole === 'COACH') {
          this.coachTyping = false;
          if (this.selected && this.isMine(this.selected)) this.desk.read(this.selected.id);
        }
        if (near || line.authorId === this.myId) this.scrollToBottom();
        return;
      }
      case 'TYPING':
        if (event.side !== 'COACH') return;
        this.coachTyping = true;
        if (this.typingTimer) clearTimeout(this.typingTimer);
        this.typingTimer = setTimeout(() => (this.coachTyping = false), 4000);
        if (this.nearBottom()) this.scrollToBottom();
        return;
      case 'READ':
        if (event.side === 'COACH' && event.at != null) this.coachLastReadAt = supportDate(event.at);
        return;
    }
  }

  // ── The thread ─────────────────────────────────────────────────────────────
  eventKey(line: SupportLine): string {
    return supportEventKey(line);
  }

  eventParams(line: SupportLine): Record<string, string> {
    return {
      name: line.authorName || this.translate.instant('SUPPORT_CHAT.TEAM'),
      date: new Date(line.createdAt).toLocaleDateString(this.locale(), { day: 'numeric', month: 'long' }),
    };
  }

  /** The lines of the team read by the coach: « Vu » under the last one. */
  seen(line: SupportLine): boolean {
    if (line.authorRole !== 'SUPPORT' || !this.coachLastReadAt) return false;
    const last = [...this.lines].reverse().find(l => l.authorRole === 'SUPPORT');
    return last?.id === line.id && this.coachLastReadAt >= line.createdAt;
  }

  /** The lines of the request open (the thread also shows the coach's older requests, paler). */
  inSelected(line: SupportLine): boolean {
    return !this.selected || line.ticketId === this.selected.id;
  }

  dayLabel(index: number): string | null {
    const date = new Date(this.lines[index].createdAt);
    if (index > 0 && new Date(this.lines[index - 1].createdAt).toDateString() === date.toDateString()) return null;
    return date.toLocaleDateString(this.locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  }

  time(line: SupportLine): string {
    return new Date(line.createdAt).toLocaleTimeString(this.locale(), { hour: '2-digit', minute: '2-digit' });
  }

  fileUrlOf(line: SupportLine): string | null {
    if (!line.hasAttachment) return null;
    if (this.urls[line.id]) return this.urls[line.id];
    if (!this.asked.has(line.id)) {
      this.asked.add(line.id);
      this.desk.fileUrl(line.id).subscribe({ next: url => (this.urls[line.id] = url), error: () => undefined });
    }
    return null;
  }

  sizeLabel(bytes?: number | null): string {
    if (!bytes) return '';
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  }

  platformLabel(platform?: string | null): string {
    return platform === 'IOS' ? 'iPhone' : platform === 'ANDROID' ? 'Android' : platform === 'WEB' ? this.translate.instant('ADMIN_SUPPORT.WEB') : '';
  }

  // ── Actions ────────────────────────────────────────────────────────────────
  /** Writing is for the person who has the request, or anyone while nobody has it (it takes it). */
  get canWrite(): boolean {
    const t = this.selected;
    return !!t && (t.status !== 'IN_PROGRESS' || this.isMine(t));
  }

  get otherTeam(): TeamMember[] {
    return this.team.filter(member => member.id !== this.myId);
  }

  take(): void {
    if (!this.selected || this.busy) return;
    this.run(this.desk.take(this.selected.id, false), ticket => this.afterChange(ticket));
  }

  async takeOver(): Promise<void> {
    if (!this.selected || this.busy) return;
    const ok = await this.confirm.ask({
      title: 'ADMIN_SUPPORT.TAKE_OVER',
      text: this.translate.instant('ADMIN_SUPPORT.TAKE_OVER_CONFIRM', { name: this.selected.assigneeName || '' }),
      confirm: 'ADMIN_SUPPORT.TAKE_OVER',
      icon: 'user-check',
    });
    if (!ok || !this.selected) return;
    this.run(this.desk.take(this.selected.id, true), ticket => this.afterChange(ticket));
  }

  handOver(member: TeamMember): void {
    if (!this.selected || this.busy) return;
    this.handOverOpen = false;
    this.run(this.desk.handOver(this.selected.id, member.id), ticket => this.afterChange(ticket));
  }

  async finish(): Promise<void> {
    if (!this.selected || this.busy) return;
    const ok = await this.confirm.ask({
      title: 'ADMIN_SUPPORT.FINISH',
      text: 'ADMIN_SUPPORT.FINISH_CONFIRM',
      confirm: 'ADMIN_SUPPORT.FINISH',
      icon: 'check-circle',
    });
    if (!ok || !this.selected) return;
    this.run(this.desk.close(this.selected.id), ticket => this.afterChange(ticket));
  }

  private afterChange(ticket: DeskTicket): void {
    this.selected = ticket;
    this.reloadList();
  }

  onInput(): void {
    this.error = null;
    if (!this.selected || !this.text.trim() || !this.canWrite) return;
    const now = Date.now();
    if (now - this.lastTypingSent < 3000) return;
    this.lastTypingSent = now;
    this.desk.typing(this.selected.id);
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.send();
    }
  }

  pickFile(): void {
    this.fileInput?.nativeElement.click();
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    if (file.size > SUPPORT_FILE_MAX) {
      this.error = 'SUPPORT_CHAT.FILE_TOO_BIG';
      return;
    }
    this.file = file;
  }

  get canSend(): boolean {
    return this.canWrite && !this.busy && (!!this.text.trim() || !!this.file) && this.text.length <= this.max;
  }

  send(): void {
    if (!this.selected || !this.canSend) return;
    const text = this.text.trim();
    const file = this.file;
    const request = file ? this.desk.sendFile(this.selected.id, file, text) : this.desk.send(this.selected.id, text);
    this.run(request, line => {
      this.text = '';
      this.file = null;
      this.lines = mergeSupportLines(this.lines, [line]);
      this.scrollToBottom();
      // The first answer takes the request: the buttons follow.
      if (this.selected && !this.isMine(this.selected)) this.openTicket(this.selected.id, false);
      this.reloadList();
    });
  }

  private run<T>(request: import('rxjs').Observable<T>, done: (value: T) => void): void {
    this.busy = true;
    this.error = null;
    request.subscribe({
      next: value => {
        this.busy = false;
        done(value);
      },
      error: (error: HttpErrorResponse) => {
        this.busy = false;
        // The server answers the code as plain text (« SUPPORT_TAKEN_BY_OTHER »).
        const code = typeof error?.error === 'string' ? error.error : String(error?.error?.message || error?.error?.error || '');
        this.error = code.includes('SUPPORT_TAKEN_BY_OTHER') ? 'ADMIN_SUPPORT.ERROR_TAKEN'
          : code.includes('SUPPORT_TICKET_NOT_CURRENT') ? 'ADMIN_SUPPORT.ERROR_NOT_CURRENT'
          : code.includes('SUPPORT_TICKET_CLOSED') ? 'ADMIN_SUPPORT.ERROR_CLOSED'
          : error?.status === 429 ? 'SUPPORT_CHAT.TOO_MANY'
          : 'ADMIN_SUPPORT.ERROR';
        if (this.selected) this.openTicket(this.selected.id, false);
      },
    });
  }

  private nearBottom(): boolean {
    const el = this.scroller?.nativeElement;
    return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 100;
  }

  private scrollToBottom(): void {
    requestAnimationFrame(() => {
      const el = this.scroller?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  private locale(): string {
    const lang = this.translate.currentLang || 'fr';
    return lang === 'ar' ? 'ar-TN' : lang === 'en' ? 'en-GB' : 'fr-FR';
  }
}
