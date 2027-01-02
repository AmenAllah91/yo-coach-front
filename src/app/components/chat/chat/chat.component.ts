import {
  Component, OnInit, AfterViewChecked,
  ViewChild, ElementRef, HostListener, OnDestroy, Input, OnChanges, SimpleChanges, forwardRef, NgZone,
  Output, EventEmitter, HostBinding, inject
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FeatherModule } from 'angular-feather';
import { AutoMessageItemDto, AutoMessageSequenceDto, AutoMessageSequenceRequest, ChatBroadcastResult, ChatSearchHit, ChatService, newRequestId } from '../../../service/chat.service';
import { TeamSpaceService } from '../../../service/team-space.service';
import { ChatWebsocketService } from '../../../service/chat-websocket.service';
import { UsersService } from '../../../service/users.service';
import { ClientService } from '../../../service/client.service';
import { Conversation } from '../models/conversation';
import { ChatMessage } from '../models/chat-message';
import { ProfilClientComponent } from '../../clients/profil-client/profil-client.component';
import { Subject, Observable, take, takeUntil, forkJoin, merge, of } from 'rxjs';
import { switchMap, catchError, debounceTime, distinctUntilChanged, filter, finalize, map, tap } from 'rxjs/operators';
import { environment } from '@env/environment';
import { ChatUnreadService } from '../../../service/chat-unread.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CoachSettingsService, WORKING_DAY_KEYS, formatWorkingHours } from '../../../service/coach-settings.service';
import { DocumentService } from '../../../service/document.service';
import { VideoCallService } from '../../../service/video-call.service';
import { CallKind, CallManagerService } from '../../../service/call-manager.service';
import { arLocaleOr, enOrAr, intlLocale } from '@shared/i18n/app-lang';

import { displayFullName } from '@shared/models/display-name';
import { YoMateService } from '../../../service/yomate.service';
import { SupportService } from '../../../service/support.service';
import { SupportChatService } from '../../../service/support-chat.service';
import { canGoBackInApp, goBackInApp } from '../../../service/back-navigation.service';
/** {@code active}: an active client of the coach (from the contacts list); people added from conversations have none. */
export interface Client { id: string; name: string; avatar: string; active?: boolean; }
export interface Member { id: string; name: string; avatar: string; }
type AutoMessageSequence = AutoMessageSequenceDto;
type ChatUiMessageType = 'TEXT' | 'VOICE' | 'DOCUMENT' | 'CALL';

/** A "call started" message offers "join the call" for this long (a call rarely lasts longer). */
const CALL_JOINABLE_MS = 2 * 60 * 60 * 1000;
/** Conversations read per page (« See more » reads the next one). */
const CONVERSATIONS_PAGE_SIZE = 100;
/** A voice message stops by itself after 5 minutes. */
const MAX_VOICE_SECONDS = 5 * 60;


/** Last page of messages of each conversation (this session): reopening a conversation shows it at once. */
const MESSAGES_SNAPSHOT = new Map<string, ChatMessage[]>();
/** Last conversation list of the connected user (names and avatars included), this session. */
const CHAT_LIST_SNAPSHOT = new Map<string, { conversations: Conversation[]; contacts: Client[] }>();

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule, forwardRef(() => ProfilClientComponent)],
  templateUrl: './chat.component.html',
  styleUrls: ['./chat.component.scss'],
})
export class ChatComponent implements OnInit, OnChanges, AfterViewChecked, OnDestroy {
  /** 2026-12-27: tells the floating Fenko button that a writing box is at the bottom (it moves up, small). */
  private readonly fenko = inject(YoMateService);
  private readonly support = inject(SupportService);
  /** « Support YoCoach » (2027-01-02): the row pinned on top of a coach's conversations, with the answers not read. */
  readonly supportChat = inject(SupportChatService);
  onConversationAvatarError(conversation: Conversation): void {
    conversation.avatar = '';
  }

  /** A client photo that does not load shows the same round placeholder as a client without one. */
  onClientAvatarError(client: Client): void {
    client.avatar = '';
  }


  @ViewChild('messagesContainer') private msgContainer!: ElementRef<HTMLElement>;

  @Input() embeddedMode = false;
  @Input() embeddedClientId = '';
  @Input() embeddedCoachId = '';
  /** Coach "client view" preview: the conversation as the client sees it, read only, without the coach tools. */
  @Input() clientPreview = false;
  /**
   * Header chat panel: the same chat in a narrow floating card, one column at a time (list, then conversation),
   * with its own bar (open the full page, close).
   */
  @HostBinding('class.chat-host--panel')
  @Input() panelMode = false;
  /** Panel opened on a conversation (a message notification): opened once the list is loaded. */
  @Input() panelConversationId: string | null = null;
  /** Panel opened on a client (« Send message » of the profile): their private conversation, started if needed. */
  @Input() panelClientId: string | null = null;
  @Output() panelClosed = new EventEmitter<void>();
  @Output() panelExpanded = new EventEmitter<Conversation | null>();

  /** Message written by the person whose view is shown (the client in the preview). */
  isOwnMessage(message: { senderId?: string; senderRole?: string | null } | null | undefined): boolean {
    const viewer = this.clientPreview ? this.embeddedClientId : this.currentUserId;
    if (!message) return false;
    // Team of coaches (TEAM-10): a message of an assistant is on the coach side, for the head coach and his team.
    if (!this.clientPreview && message.senderRole === 'ASSISTANT' && !this.isClientViewer()) return true;
    return message.senderId === viewer;
  }

  /** The account looking is a client (its own chat), not a coach or an assistant of the team. */
  private isClientViewer(): boolean {
    try {
      const roles: string[] = JSON.parse(sessionStorage.getItem('roles') || '[]');
      return roles.includes('ROLE_CLIENT') && !roles.includes('ROLE_COACH');
    } catch {
      return false;
    }
  }


  // ── Responsive ────────────────────────────────────────────────────────────
  isMobile = false;
  showList = true;

  /** Width of the chat card from which the conversation (phone width) and the client profile fit side by side. */
  private static readonly PROFILE_SIDE_BY_SIDE_MIN_WIDTH = 880;

  /** Whether "Show client" is offered: the chat card is wide enough for the conversation and the profile. */
  profileFits = false;

  @ViewChild('chatRoot', { static: true }) private chatRootRef?: ElementRef<HTMLElement>;
  private chatRootObserver?: ResizeObserver;

  // ── Sidebar search ────────────────────────────────────────────────────────
  searchTerm = '';
  filteredConversationsCache: Conversation[] = [];

  // ── Selected conversation + message input ─────────────────────────────────
  selectedConv: Conversation | null = null;
  selectedConvMembers: Member[] = [];
  showAllMembers = false;
  messageText = '';
  messageError = '';
  private scrollPending = false;
  displayMessages: any[] = [];

  /** Messages are read newest first: page 0 is the end of the conversation, the next pages are older. */
  private static readonly MESSAGES_PAGE_SIZE = 50;
  private messagesPage = 0;
  private messagesHasMore = true;
  loadingOlderMessages = false;
  /** The reader is at (or near) the bottom: new messages and late images keep the view there. */
  private stickToBottom = true;
  /** Scroll height before older messages were prepended: the view is put back on the same message once rendered. */
  private restoreScrollFromHeight: number | null = null;
  private optimisticMessageSeq = 0;
  private composerDispatchLocked = false;
  private readonly voicePlaybackRequests = new Set<string>();
  private readonly voicePlaybackRetryCounts = new Map<string, number>();
  private readonly voiceObjectUrls = new Set<string>();
  private readonly imageObjectUrls = new Set<string>();
  private readonly imagePlaybackRequests = new Set<string>();
  previewImageUrl = '';
  previewImageName = '';
  readonly maxMessageLength = 5_000;
  readonly maxAttachmentSize = 20 * 1024 * 1024;
  private attachmentErrorTimer?: ReturnType<typeof setTimeout>;

  // Attachments / voice messages
  showAttachmentMenu = false;
  isRecording = false;
  isUploadingAttachment = false;
  pendingDocument: File | null = null;
  attachmentError = '';
  readonly acceptedDocumentExtensions = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp';
  private readonly acceptedDocumentExtensionList = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'jpg', 'jpeg', 'png', 'webp'];
  recordingSeconds = 0;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordingTimer: any = null;

  // ── Client Profile ─────────────────────────────────────────────────────────
  showClientProfile = false;
  /**
   * Client whose profile panel was opened once: the panel (eight requests) is built only then, not each time a
   * conversation opens with the panel closed; it stays built afterwards so closing / reopening reloads nothing.
   */
  profileBuiltFor: string | null = null;

  get selectedClientId(): string {
    if (!this.selectedConv || this.selectedConv.isGroup) return '';

    if (this.currentUserId === this.selectedConv.clientId) {
      return this.selectedConv.coachId || '';
    }

    return this.selectedConv.clientId || '';
  }

  toggleClientProfile(): void {
    if (!this.showClientProfile && !this.profileFits) return;
    this.showClientProfile = !this.showClientProfile;
    if (this.showClientProfile) this.profileBuiltFor = this.selectedClientId || null;

    if (this.showClientProfile && !this.isMobile) {
      this.showList = false;
    }
  }

  /** « ⋮ » of a conversation in the list (2026-12-09): the conversation whose menu is open. */
  menuConversationId: string | null = null;

  /** The client whose file the « ⋮ » opens: one-to-one conversations with a client only (none for a group). */
  clientFileIdOf(conv: Conversation): string {
    if (!conv || conv.isGroup || this.embeddedMode) return '';
    const clientId = conv.clientId || '';
    return clientId && clientId !== this.currentUserId ? clientId : '';
  }

  toggleConversationMenu(conv: Conversation): void {
    this.menuConversationId = this.menuConversationId === conv.id ? null : conv.id;
  }

  openClientFile(clientId: string): void {
    this.menuConversationId = null;
    if (clientId) void this.router.navigate(['/clients/profil-client', clientId]);
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  closeConversationMenu(): void {
    this.menuConversationId = null;
  }

  openClientProfilePage(): void {
    if (this.embeddedMode) {
      return;
    }

    const clientId = this.selectedClientId;

    // 2026-12-25: never the coach himself as a client file (a client's tap on their coach opened a coach page, empty).
    if (!clientId || this.selectedConv?.isGroup || clientId === this.selectedConv?.coachId) {
      return;
    }

    this.router.navigate(['/clients/profil-client', clientId]);
  }

  // ── Modals ────────────────────────────────────────────────────────────────
  showNewChat     = false;
  showSelectClient = false;
  selectClientSearchTerm = '';
  showCreateGroup = false;
  showAutoMessageModal = false;
  showManageAutoMessages = false;
  autoMessageManageSearch = '';
  editingAutoMessage: AutoMessageSequence | null = null;
  autoSequenceName = '';
  autoSequenceDate = '';
  autoSequenceTime = '05:00';
  autoMessageDraft = '';
  autoSequenceMessages: string[] = [];
  autoSequenceItems: AutoMessageItemDto[] = [];
  isUploadingAutoAttachment = false;
  isSavingAutoSequence = false;
  autoSequenceSubmitted = false;
  autoSequenceNameTouched = false;
  autoSequenceDateTouched = false;
  autoSequenceTimeTouched = false;
  autoMessageDraftTouched = false;
  autoSequenceItemTouched: boolean[] = [];
  autoSequenceTimeZone = 'Africa/Tunis';
  private autoSequenceValidationTimer: ReturnType<typeof setInterval> | null = null;
  autoMessagesByConversation: Record<string, AutoMessageSequence[]> = {};

  // ── Create Group state ────────────────────────────────────────────────────
  groupName        = '';
  groupSearchTerm  = '';
  selectedClientIds: string[] = [];
  groupSelectAll   = false;
  allClients: Client[] = [];

  // ── Message to all clients state ──────────────────────────────────────────
  showBroadcast = false;
  broadcastText = '';
  /** false: every active client; true: only the clients ticked below. */
  broadcastPickClients = false;
  broadcastSearchTerm = '';
  broadcastSelectedIds: string[] = [];
  isSendingBroadcast = false;
  broadcastResult: ChatBroadcastResult | null = null;
  broadcastError = '';

  // ── Real data ─────────────────────────────────────────────────────────────
  conversations: Conversation[] = [];
  currentUserId = sessionStorage.getItem('userId') || '';
  unreadCounts = new Map<string, number>();
  private destroy$ = new Subject<void>();

  get isClientUser(): boolean {
    const roles = this.getCurrentRoles();
    return roles.includes('ROLE_CLIENT') && !roles.includes('ROLE_COACH');
  }

  get canCreateChats(): boolean {
    if (this.clientPreview) return false;
    const roles = this.getCurrentRoles();
    return roles.includes('ROLE_COACH') || roles.includes('ROLE_ADMIN');
  }

  get currentAutoSequences(): AutoMessageSequence[] {
    if (!this.selectedConv) return [];
    return (this.autoMessagesByConversation[this.selectedConv.id] || [])
      .filter((sequence) => sequence.status !== 'COMPLETED' && (sequence.status !== 'CANCELLED' || this.isStoppedSequence(sequence)));
  }

  /** Scheduled messages still to be sent (the strip counts them). */
  get activeAutoSequenceCount(): number {
    return this.currentAutoSequences.filter((sequence) => !this.isStoppedSequence(sequence)).length;
  }

  /** Stopped by YoCoach (not by the coach): shown with the reason, never edited. */
  isStoppedSequence(sequence: AutoMessageSequence | null | undefined): boolean {
    return !!sequence && sequence.status === 'CANCELLED' && !!sequence.stoppedReason;
  }

  stoppedSequenceLabel(sequence: AutoMessageSequence): string {
    return this.translate.instant(sequence.stoppedReason === 'CLIENT_NOT_COACHED' ? 'AUTO_MESSAGE_STOPPED_CLIENT' : 'AUTO_MESSAGE_STOPPED');
  }

  get filteredAutoSequences(): AutoMessageSequence[] {
    const term = this.autoMessageManageSearch.trim().toLowerCase();
    if (!term) return this.currentAutoSequences;
    return this.currentAutoSequences.filter((sequence) =>
      sequence.name.toLowerCase().includes(term) ||
      this.formatAutoSequenceSchedule(sequence).toLowerCase().includes(term)
    );
  }

  get conversationTimeline(): any[] {
    const messages = this.displayMessages.map((message: any) => ({
      kind: 'message',
      at: this.getTimelineTime(message.createdAtRaw),
      message,
    }));

    const autoSequences = this.currentAutoSequences.map((sequence) => ({
      kind: 'auto-sequence',
      at: this.getTimelineTime(sequence.createdAt),
      sequence,
    }));

    return [...messages, ...autoSequences].sort((a, b) => a.at - b.at);
  }

  constructor(
    private chatService: ChatService,
    private userService: UsersService,
    private clientService: ClientService,
    private wsService: ChatWebsocketService,
    private chatUnreadService: ChatUnreadService,
    private coachSettingsService: CoachSettingsService,
    private documentService: DocumentService,
    private videoCallService: VideoCallService,
    private calls: CallManagerService,
    private router: Router,
    private translate: TranslateService,
    private zone: NgZone,
    private teamSpace: TeamSpaceService
  ) {}

  // ── Team of coaches: what an assistant may do in the chat ─────────────────
  /** Working in a head coach's team (an assistant). */
  get inTeamSpace(): boolean {
    return !this.clientPreview && this.teamSpace.isTeamSpace();
  }

  /**
   * Coach tools refused to an assistant by the server (message to all, groups, scheduled messages): hidden in a team
   * space, and never read in the background (the refusal showed « Access not granted » at each opening).
   */
  get canUseCoachTools(): boolean {
    return this.canCreateChats && !this.inTeamSpace;
  }

  /** An assistant with the chat in read only: no writing field, no call buttons. */
  get chatReadOnly(): boolean {
    return this.inTeamSpace && !this.teamSpace.canEdit('CHAT');
  }

  // ── Calls (voice and video) ───────────────────────────────────────────────
  /** Whether the call buttons are shown (calls turned on server-side). */
  videoCallEnabled = false;

  /** Header buttons: the backend joins the call in progress, or starts a new one (invite, ringing, push). */
  startCall(kind: CallKind): void {
    if (!this.selectedConv?.id) return;
    this.calls.start(this.selectedConv.id, kind, this.selectedConv.name || '');
  }

  /** "Join the call" on a call message: a token only, nothing posted (no new invite, no ringing). */
  joinCall(message: { callKind?: CallKind } | null | undefined): void {
    if (!this.selectedConv?.id) return;
    this.calls.join(this.selectedConv.id, message?.callKind === 'audio' ? 'audio' : 'video', this.selectedConv.name || '');
  }

  /** The server starts a call message with 📞 / 📹 (for the list and the notifications); the bubble draws its own icon. */
  callLabel(text: string | null | undefined): string {
    return (text || '').replace(/^\s*(?:📞|📹)\uFE0F?\s*/u, '');
  }

  /** Group header on one line, for the narrow Messages bubble and a phone: "You, Sami Trabelsi, Test Client 1". */
  get selectedConvMembersLine(): string {
    const you = this.translate.instant('CHAT_YOU');
    const own = this.selectedConvMembers.filter(m => m.id === this.currentUserId).map(() => you);
    const others = this.selectedConvMembers.filter(m => m.id !== this.currentUserId).map(m => m.name);
    return [...own, ...others].join(', ');
  }

  /** A recent "call started" message, while calls are available. */
  canJoinCall(message: { type?: string; createdAtRaw?: string } | null | undefined): boolean {
    if (!this.videoCallEnabled || !message || message.type !== 'CALL') return false;
    const sentAt = Date.parse(message.createdAtRaw || '');
    return Number.isNaN(sentAt) || Date.now() - sentAt < CALL_JOINABLE_MS;
  }

  goBack(): void {
    goBackInApp('/');
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['embeddedClientId'] || changes['embeddedCoachId']) && this.embeddedMode) {
      this.tryOpenEmbeddedConversation();
    }
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  ngOnInit(): void {
    this.fenko.composersOnPage.update((n) => n + 1);
    this.checkMobile();
    this.watchChatWidth();
    this.videoCallService.isEnabled().pipe(takeUntil(this.destroy$)).subscribe((enabled) => this.videoCallEnabled = enabled);
    if (this.clientLayout) {
      const tree = this.router.parseUrl(this.router.url);
      this.clientWantsCoach = !!tree.queryParams['coach'];
      this.pendingDraft = String(tree.queryParams['draft'] || '').slice(0, this.maxMessageLength) || null;
      if (this.clientWantsCoach || this.pendingDraft) {
        delete tree.queryParams['coach'];
        delete tree.queryParams['draft'];
        void this.router.navigateByUrl(tree, { replaceUrl: true });
      }
    }
    // The list shows as soon as the conversations and the contacts are here (names and avatars from the contacts);
    // only the missing people and the coaches' public photos are completed afterwards, in the background.
    // Back on the chat in this session: the last list is shown and the conversation opened at once, then refreshed.
    const known = this.embeddedMode ? undefined : CHAT_LIST_SNAPSHOT.get(this.currentUserId);
    if (known) {
      this.conversations = known.conversations;
      this.conversationsLoaded = true;
      this.filteredConversationsCache = known.conversations;
      this.allClients = known.contacts;
      this.subscribeToAllConversations(known.conversations);
      if (!this.openPanelConversation() && !this.openRequestedConversation()) {
        this.openExpandedConversation();
        this.openDefaultClientConversation();
      }
    }
    forkJoin({
      convs: this.loadConversations(),
      // The contacts serve the coach (new chat, names); a client only talks with their coach.
      users: this.canCreateChats ? this.loadUserSuggestions() : of(null)
    }).pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.enrichConversationsInBackground(); // also adds the people missing from the contacts
      this.tryOpenEmbeddedConversation();
      // A link (notification, Home) whose conversation was not in the last list: looked for now in the fresh one.
      if (this.requestedConversationId || this.requestedClientId) { this.resolveRequestedConversation(); return; }
      if (known && !this.panelConversationId && !this.panelClientId) return; // already opened from the last list
      if (this.openPanelConversation()) return;
      if (known) return;
      if (this.openRequestedConversation()) return;
      this.openExpandedConversation();
      this.openDefaultClientConversation();
    });

    // Audit 2026-12-25 (14): a link to another conversation while Messages is already open (Home, a notification)
    // only changes the address: the page did not react.
    if (!this.embeddedMode && !this.panelMode) {
      this.router.events
        .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd), takeUntil(this.destroy$))
        .subscribe(() => {
          if (this.conversationsLoaded) this.openRequestedConversation();
        });
    }

    // Search in the text of the messages (2 characters at least), once the typing pauses.
    this.searchInput$
      .pipe(debounceTime(300), map(term => term.trim()), distinctUntilChanged(),
        switchMap(term => {
          if (term.length < 2 || this.clientPreview) return of(null);
          this.searchingMessages = true;
          return this.chatService.searchMessages(term, 30).pipe(catchError(() => of([] as ChatSearchHit[])));
        }),
        takeUntil(this.destroy$))
      .subscribe(hits => {
        this.searchingMessages = false;
        if (!hits) { this.searchHits = []; return; }
        // A client only sees the conversations of their coach in the list: the others are left out.
        const known = this.isClientUser ? new Set(this.conversations.map(c => c.id)) : null;
        this.searchHits = known ? hits.filter(hit => known.has(hit.conversationId)) : hits;
      });

    // 2026-12-27: « Vu » and « en train d'écrire » of the open conversation.
    this.wsService.live$
      .pipe(takeUntil(this.destroy$))
      .subscribe((event) => this.onLiveEvent(event));

    this.wsService.messages$
      .pipe(takeUntil(this.destroy$))
      .subscribe((msg) => {
        if (!msg) return;
        if (msg.senderId) this.stopTyping(msg.conversationId, msg.senderId);
        // Équipe 2026-12-29: an assistant's message ends his « écrit… » (kept under his own id, not the head coach's).
        const author = msg.senderName?.trim();
        if (author) this.typingNames.forEach((name, id) => { if (name === author) this.stopTyping(msg.conversationId, id); });

        const targetIdx = this.conversations.findIndex(c => c.id === msg.conversationId);
        if (targetIdx !== -1) {
          const target = this.conversations[targetIdx];
          const preview = this.normalizeMessageType(msg.type) === 'VOICE'
            ? '🎤 Voice message'
            : this.normalizeMessageType(msg.type) === 'DOCUMENT'
              ? `📎 ${msg.attachmentName || 'Document'}`
              : (msg.content || '');
          const isOpen = this.conversationOnScreen(msg.conversationId);
          const fromOther = !this.isOwnMessage(msg);
          const updated = {
            ...target,
            lastMessage: preview,
            lastMessageAt: msg.createdAt,
            unreadCount: (!isOpen && fromOther)
              ? (target.unreadCount || 0) + 1
              : target.unreadCount || 0
          } as Conversation;
          // Audit 2026-12-25: the conversation that just got a message goes to the top of the list.
          this.conversations = [updated, ...this.conversations.filter((_, index) => index !== targetIdx)];
        }

        if (!msg || !this.selectedConv || msg.conversationId !== this.selectedConv.id) return;
        this.upsertDisplayMessage(msg);
        this.updateConversationPreview(msg);
        // A message of a scheduled sequence may just have been sent: refreshed once for a burst of messages.
        this.scheduleAutoMessagesRefresh(this.selectedConv.id);
        // A reader who scrolled up to older messages is not pulled down by someone else's message.
        this.scrollPending = this.stickToBottom || msg.senderId === this.currentUserId;
      });

    // Messages sent while the connection was down: the latest page is read again (the subscription alone misses them).
    this.wsService.reconnected$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.selectedConv?.id) this.loadMessages(this.selectedConv.id, false);
      });

    // Keep conversation previews in sync when another component updates the active
    // conversation (for example `ConversationMessagesComponent` updates its
    // `selectedConversation.lastMessage`). Subscribe to the shared selected
    // conversation stream and apply preview updates to the conversations list.
    this.chatService.selectedConversation$
      .pipe(takeUntil(this.destroy$))
      .subscribe((sharedConv) => {
        if (!sharedConv) return;
        try {
          const keyOfShared = this.getConversationUniqueKey(sharedConv as Conversation);
          const idx = this.conversations.findIndex(c => this.getConversationUniqueKey(c) === keyOfShared);
          if (idx !== -1) {
            // update lastMessage (and keep other fields intact)
            this.conversations[idx] = {
              ...this.conversations[idx],
              lastMessage: (sharedConv as Conversation).lastMessage || this.conversations[idx].lastMessage
            } as Conversation;
            // trigger change detection by replacing the array reference
            this.conversations = [...this.conversations];
          }
        } catch (e) {
          // defensive: do not break on unexpected data
          console.error('Error syncing shared conversation preview');
        }
      });

    this.chatService.conversationRefresh$
      .pipe(debounceTime(250), takeUntil(this.destroy$))
      .subscribe((conversationId) => {
        if (this.selectedConv?.id === conversationId) {
          this.loadMessages(conversationId);
        }
      });

    // Follow unread state tracked from the (reliable) notification system
    this.chatUnreadService.unreadCounts$
      .pipe(takeUntil(this.destroy$))
      .subscribe(counts => {
        this.unreadCounts = counts;
        this.reloadListForUnknownConversations(counts);
      });

  }

  ngAfterViewChecked(): void {
    if (this.restoreScrollFromHeight !== null) {
      const el = this.msgContainer?.nativeElement;
      const previousHeight = this.restoreScrollFromHeight;
      this.restoreScrollFromHeight = null;
      if (el) el.scrollTop += el.scrollHeight - previousHeight;
    }
    if (this.scrollPending) {
      this.scrollPending = false;
      requestAnimationFrame(() => {
        this.scrollToBottom();
        setTimeout(() => {
          this.scrollToBottom();
          // Nothing to scroll (short conversation): the older page is fetched without waiting for a scroll.
          const el = this.msgContainer?.nativeElement;
          if (el && el.scrollHeight <= el.clientHeight) this.loadOlderMessages();
        }, 0);
      });
    }
  }

  /** The conversation scroll: remembers whether the reader is at the bottom; near the top, the older page is loaded. */
  onMessagesScroll(): void {
    const el = this.msgContainer?.nativeElement;
    if (!el) return;
    this.stickToBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (el.scrollTop < 80) this.loadOlderMessages();
  }

  /** An image bubble just got its picture: the view stays at the bottom if the reader was there. */
  onMessageImageLoaded(): void {
    if (this.stickToBottom) this.scrollPending = true;
  }

  ngOnDestroy(): void {
    this.fenko.composersOnPage.update((n) => Math.max(0, n - 1));
    if (!this.embeddedMode && this.conversations.length) {
      CHAT_LIST_SNAPSHOT.set(this.currentUserId, { conversations: this.conversations, contacts: this.allClients });
    }
    clearTimeout(this.autoMessagesRefreshTimer);
    this.clearTyping();
    this.stopAutoSequenceValidationClock();
    this.chatService.notifyConversationOpened(null);
    this.cancelVoiceRecording();
    this.destroy$.next();
    this.destroy$.complete();
    if (this.attachmentErrorTimer) clearTimeout(this.attachmentErrorTimer);
    this.voiceObjectUrls.forEach(url => URL.revokeObjectURL(url));
    this.voiceObjectUrls.clear();
    this.imageObjectUrls.forEach(url => URL.revokeObjectURL(url));
    this.imageObjectUrls.clear();
    this.chatRootObserver?.disconnect();
  }

  /** The chat card's width (window, app menu opened or closed): "Show client" only when the profile fits beside. */
  private watchChatWidth(): void {
    const root = this.chatRootRef?.nativeElement;
    if (!root || typeof ResizeObserver === 'undefined') return;
    this.chatRootObserver = new ResizeObserver((entries) => {
      const width = entries[entries.length - 1]?.contentRect.width ?? 0;
      // 0: the page is hidden, nothing to change.
      if (!width) return;
      const fits = width >= ChatComponent.PROFILE_SIDE_BY_SIDE_MIN_WIDTH;
      if (fits === this.profileFits) return;
      this.zone.run(() => {
        this.profileFits = fits;
        // Too narrow now: the profile closes, the conversation takes the whole card again.
        if (!fits) this.showClientProfile = false;
      });
    });
    this.chatRootObserver.observe(root);
  }

  @HostListener('window:resize')
  onResize(): void { this.checkMobile(); }

  private checkMobile(): void { this.isMobile = this.panelMode || window.innerWidth < 768; }

  private scrollToBottom(): void {
    try {
      const el = this.msgContainer?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    } catch {}
  }

  // ── Load Conversations ────────────────────────────────────────────────────
  /** Conversations as stored: shown at once, named from the contacts list (see enrichConversationsInBackground). */
  /** Conversation ids with unread messages that the list did not have when it was last read again. */
  private unknownConversationsAsked = new Set<string>();

  /**
   * Messages audit 2026-12-25 (moyen 2): a new client who writes for the first time has a conversation the page does
   * not know (the live connection only listens to the known ones): it showed only after a reload of the page. The
   * unread messages come from the notifications (checked every 5 s): one of an unknown conversation reads the list again,
   * once per conversation.
   */
  private reloadListForUnknownConversations(counts: Map<string, number>): void {
    if (!this.conversationsLoaded) return;
    const known = new Set(this.conversations.map(c => c.id));
    const unknown = [...counts.entries()]
      .filter(([id, count]) => count > 0 && !!id && !known.has(id) && !this.unknownConversationsAsked.has(id))
      .map(([id]) => id);
    if (!unknown.length) return;
    unknown.forEach(id => this.unknownConversationsAsked.add(id));
    this.loadConversations().pipe(takeUntil(this.destroy$)).subscribe(() => this.enrichConversationsInBackground());
  }

  /** Last page of conversations read (« See more » reads the next one), and whether there are older ones. */
  private conversationsPage = 0;
  conversationsHasMore = false;
  loadingMoreConversations = false;
  /** The list was read from the server in this visit (not only the last list of the session). */
  private listFromServer = false;

  private hasMorePages(pageDto: { totalPages?: number; number?: number; content?: unknown[] } | null, page: number, size: number): boolean {
    if (!pageDto) return false;
    if (typeof pageDto.totalPages === 'number') return (pageDto.number ?? page) + 1 < pageDto.totalPages;
    return (pageDto.content?.length || 0) >= size;
  }

  private loadConversations(): Observable<any> {
    return this.chatService.getConversations(0, CONVERSATIONS_PAGE_SIZE).pipe(
      takeUntil(this.destroy$),
      tap((pageDto) => {
        // Names and avatars already known (last list) are kept until the background enrichment refreshes them.
        const previous = new Map(this.conversations.map((conv) => [conv.id, conv]));
        const uniqueConvs = this.dedupeConversations(pageDto.content || []).map((conv) => {
          const before: any = previous.get(conv.id);
          return before ? ({ ...conv, name: conv.name || before.name, avatar: (conv as any).avatar || before.avatar } as Conversation) : conv;
        });
        // The older pages already opened with « See more » stay in the list.
        const freshIds = new Set(uniqueConvs.map((conv) => conv.id));
        const older = this.conversationsPage > 0 ? this.conversations.filter((conv) => !freshIds.has(conv.id)) : [];
        if (this.conversationsPage === 0) this.conversationsHasMore = this.hasMorePages(pageDto, 0, CONVERSATIONS_PAGE_SIZE);
        this.conversations = this.dedupeConversations([...uniqueConvs, ...older]);
        this.filteredConversationsCache = this.conversations;
        this.conversationsLoaded = true;
        this.listFromServer = true;
        this.subscribeToAllConversations(uniqueConvs);
      }),
      catchError((err) => {
        console.error('Error loading conversations:', err?.status);
        // A failed refresh keeps the list already shown.
        if (!this.conversations.length) {
          this.conversations = [];
          this.filteredConversationsCache = [];
        }
        this.conversationsLoaded = true;
        return of(null);
      })
    );
  }

  /**
   * Audit 2026-12-25: beyond 100 conversations the older ones could not be reached. « See more » reads the next page
   * (added at the end of the list). Emits whether a page was added.
   */
  private loadNextConversationsPage(): Observable<boolean> {
    if (!this.conversationsHasMore) return of(false);
    const nextPage = this.conversationsPage + 1;
    return this.chatService.getConversations(nextPage, CONVERSATIONS_PAGE_SIZE).pipe(
      takeUntil(this.destroy$),
      map((pageDto) => {
        const content = this.dedupeConversations(pageDto?.content || []);
        this.conversationsPage = nextPage;
        this.conversationsHasMore = content.length > 0 && this.hasMorePages(pageDto, nextPage, CONVERSATIONS_PAGE_SIZE);
        const known = new Set(this.conversations.map((conv) => conv.id));
        const added = content.filter((conv) => !known.has(conv.id));
        if (added.length) {
          this.conversations = this.dedupeConversations([...this.conversations, ...added]);
          this.filteredConversationsCache = this.conversations;
          this.subscribeToAllConversations(added);
        }
        return content.length > 0;
      }),
      catchError(() => of(false))
    );
  }

  loadMoreConversations(): void {
    if (this.loadingMoreConversations || !this.conversationsHasMore) return;
    this.loadingMoreConversations = true;
    this.loadNextConversationsPage()
      .pipe(finalize(() => { this.loadingMoreConversations = false; }))
      .subscribe((added) => { if (added) this.enrichConversationsInBackground(); });
  }

  /**
   * A conversation by its id: in the list, else read from the server (GET /api/chat/conversations/{id}) and added to
   * the list; null when it cannot be opened (not a member, deleted group, network).
   */
  private findConversation(conversationId: string): Observable<Conversation | null> {
    const found = this.conversations.find((conv) => conv.id === conversationId);
    if (found) return of(found);
    return this.chatService.getConversation(conversationId).pipe(
      takeUntil(this.destroy$),
      map((conv) => {
        if (!conv?.id) return null;
        // A client sees only the conversations with their coach (same rule as the list).
        if (this.isClientUser) {
          const mine = conv.isGroup ? !!conv.memberIds?.includes(this.currentUserId) : conv.clientId === this.currentUserId;
          if (!mine) return null;
        }
        const already = this.conversations.find((item) => item.id === conv.id);
        if (already) return already;
        this.conversations = this.dedupeConversations([...this.conversations, conv]);
        this.filteredConversationsCache = this.conversations;
        this.subscribeToAllConversations([conv]);
        return this.conversations.find((item) => item.id === conv.id) || conv;
      }),
      catchError(() => of(null))
    );
  }

  /**
   * Names and avatars: from the contacts already loaded when possible (no request per conversation); the other people,
   * and a coach's public photo (seen by a client), are fetched in the background and patched in as they arrive.
   */
  private enrichConversationsInBackground(): void {
    const contacts = new Map(this.allClients.map((client) => [client.id, client]));
    const toFetch: Conversation[] = [];
    const named = this.conversations.map((conv) => {
      if (conv.isGroup) return conv;
      const otherId = this.currentUserId === conv.clientId ? conv.coachId : conv.clientId;
      const contact = otherId ? contacts.get(otherId) : undefined;
      if (contact && otherId !== conv.coachId) return { ...conv, name: contact.name, avatar: contact.avatar || '' } as Conversation;
      if (otherId) toFetch.push(conv);
      return contact ? { ...conv, name: contact.name } as Conversation : conv;
    });
    this.conversations = named;
    this.filteredConversationsCache = named;

    merge(...toFetch.map((conv) => this.enrichConversation({ ...conv })))
      .pipe(takeUntil(this.destroy$))
      .subscribe((enriched) => {
        this.patchConversation(enriched);
        // The person was not in the contacts: added now (no second request for them).
        const otherId = this.currentUserId === enriched.clientId ? enriched.coachId : enriched.clientId;
        if (otherId && otherId !== this.currentUserId && enriched.name && !this.allClients.some((client) => client.id === otherId)) {
          this.allClients = [...this.allClients, { id: otherId, name: enriched.name, avatar: enriched.avatar || '' } as Client];
        }
      });
  }

  private patchConversation(enriched: Conversation): void {
    const patch = (list: Conversation[]) => list.map((conv) => conv.id === enriched.id
      ? { ...conv, name: enriched.name || conv.name, avatar: enriched.avatar ?? conv.avatar } as Conversation
      : conv);
    this.conversations = patch(this.conversations);
    this.filteredConversationsCache = patch(this.filteredConversationsCache);
    if (this.selectedConv?.id === enriched.id) {
      this.selectedConv = { ...this.selectedConv, name: enriched.name || this.selectedConv.name, avatar: enriched.avatar ?? this.selectedConv.avatar } as Conversation;
    }
  }

  private enrichConversation(conv: Conversation): Observable<Conversation> {
    if (conv.isGroup) return of(conv);
    let otherUserId = '';
    if (this.currentUserId === conv.clientId) {
      otherUserId = conv.coachId;
    } else if (this.currentUserId === conv.coachId) {
      otherUserId = conv.clientId;
    }
    if (!otherUserId) return of(conv);

    const coachPhoto$ = otherUserId === conv.coachId
      ? this.coachSettingsService.getConfigForCoach(conv.coachId, true).pipe(
          switchMap(settings => {
            const profile = settings.publicProfile;
            const storedUrl = profile.photoVisible ? profile.photoUrl?.trim() : '';
            return storedUrl
              ? this.documentService.refreshStoredFileUrl(storedUrl).pipe(catchError(() => of('')))
              : of('');
          }),
          catchError(() => of('')),
        )
      : of(null);

    return forkJoin({
      user: this.userService.getUserById(otherUserId, true, true), // background: no full-screen loader nor error toast
      coachPhoto: coachPhoto$,
    }).pipe(
      map(({ user, coachPhoto }) => {
        conv.name = displayFullName(user.firstName, user.lastName);
        if (otherUserId === conv.coachId) {
          // Never fall back to a folder/user avatar for a coach: it may point
          // to a different object. Use the exact configured public photo only.
          conv.avatar = coachPhoto || '';
        } else if (user.avatarUrl === 'not found') {
          conv.avatar = '';
        } else {
          conv.avatar = user.avatarUrl || '';
        }
        return conv;
      }),
      catchError(() => of(conv))
    );
  }

  private dedupeConversations(conversations: Conversation[]): Conversation[] {
    const seen = new Set<string>();

    return conversations.filter((conv) => {
      const key = this.getConversationUniqueKey(conv);

      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    });
  }

  private getConversationUniqueKey(conv: Conversation): string {
    if (conv.isGroup) {
      return `group:${conv.id}`;
    }

    const participantIds = [conv.clientId, conv.coachId].filter(Boolean).sort();
    return participantIds.length
      ? `private:${participantIds.join(':')}`
      : `private:${conv.id}`;
  }

  private findExistingPrivateConversation(clientId: string): Conversation | undefined {
    return this.conversations.find((conv) =>
      !conv.isGroup &&
      ((conv.clientId === clientId && conv.coachId === this.currentUserId) ||
       (conv.clientId === this.currentUserId && conv.coachId === clientId))
    );
  }

  private subscribeToAllConversations(convs: Conversation[]): void {
    for (const conv of convs) {
      if (conv.id) this.wsService.subscribeToConversation(conv.id);
    }
  }

  /** Every contact was read (all the pages): « Message to all » can show the exact count. */
  allClientsComplete = false;

  private toClient(user: any): Client {
    return {
      id: user.id,
      name: displayFullName(user.firstName, user.lastName),
      avatar: user.avatarUrl && user.avatarUrl !== 'not found' ? user.avatarUrl : '',
      active: !user.clientStatus || String(user.clientStatus).toUpperCase() === 'ACTIVE'
    };
  }

  /**
   * The contacts (the coach's clients). Audit 2026-12-25: only the first 100 were read, so « Message to all » and the
   * groups could not offer the others. The first page is shown at once; the next ones are added in the background.
   */
  private loadUserSuggestions(): Observable<any> {
    const size = 100;
    return this.userService.getUsersSuggestions(0, size).pipe(
      takeUntil(this.destroy$),
      tap((res) => {
        this.allClients = (res.content || []).map((user: any) => this.toClient(user));
        const more = this.hasMorePages(res, 0, size);
        this.allClientsComplete = !more;
        if (more) this.loadOtherContactPages(1, size);
      }),
      catchError((err) => {
        console.error('Error loading user suggestions:', err?.status);
        return of(null);
      })
    );
  }

  private loadOtherContactPages(page: number, size: number): void {
    // At most 50 pages (5 000 clients): a wrong page count never loops.
    if (page > 50) { this.allClientsComplete = true; return; }
    this.userService.getUsersSuggestions(page, size).pipe(takeUntil(this.destroy$)).subscribe({
      next: (res) => {
        const known = new Set(this.allClients.map((client) => client.id));
        const added = (res.content || []).map((user: any) => this.toClient(user)).filter((client: Client) => !known.has(client.id));
        if (added.length) this.allClients = [...this.allClients, ...added];
        if (added.length && this.hasMorePages(res, page, size)) this.loadOtherContactPages(page + 1, size);
        else this.allClientsComplete = true;
      },
      error: () => { /* the clients read so far stay */ }
    });
  }


  private tryOpenEmbeddedConversation(): void {
    if (!this.embeddedMode || !this.embeddedClientId || !this.embeddedCoachId) {
      return;
    }

    this.showList = false;
    this.showClientProfile = false;

    const existing = this.conversations.find((conv) =>
      !conv.isGroup &&
      ((conv.clientId === this.embeddedClientId && conv.coachId === this.embeddedCoachId) ||
       (conv.clientId === this.embeddedCoachId && conv.coachId === this.embeddedClientId))
    );

    if (existing) {
      if (this.selectedConv?.id !== existing.id) {
        this.selectConversation(existing);
      }
      return;
    }

    this.chatService
      .createConversation({
        coachId: this.embeddedCoachId,
        clientId: this.embeddedClientId,
      })
      .pipe(
        switchMap((conversation) => this.enrichConversation(conversation)),
        takeUntil(this.destroy$),
        catchError((error) => {
          console.error('Error opening embedded chat conversation:', error);
          return of(null);
        })
      )
      .subscribe((conversation) => {
        if (!conversation) return;

        const already = this.conversations.some((item) =>
          item.id === conversation.id ||
          this.getConversationUniqueKey(item) === this.getConversationUniqueKey(conversation)
        );
        if (!already) {
          this.conversations = this.dedupeConversations([conversation, ...this.conversations]);
          this.filteredConversationsCache = this.conversations;
        }

        this.selectConversation(conversation);
      });
  }

  /**
   * Links of the coach dashboard: ?conversationId= opens that conversation, ?clientId= the existing private
   * conversation with that client (or starts it). The parameters are then removed from the address.
   */
  /** The conversation the header panel was opened on, once it is in the list (then forgotten). */
  private openPanelConversation(): boolean {
    if (this.panelMode && this.panelClientId) return this.openPanelClient();
    if (!this.panelMode || !this.panelConversationId) return false;
    const target = this.conversations.find((conv) => conv.id === this.panelConversationId);
    if (target) {
      this.panelConversationId = null;
      this.selectConversation(target);
      return true;
    }
    // Audit 2026-12-25 (14): not in the first page (an older conversation, a new client): looked for further.
    if (!this.listFromServer) return false;
    const wanted = this.panelConversationId;
    this.panelConversationId = null;
    this.findConversation(wanted).pipe(takeUntil(this.destroy$)).subscribe((conv) => {
      if (conv) {
        this.enrichConversationsInBackground();
        this.selectConversation(conv);
      }
    });
    return true;
  }

  /** Before the full list is loaded, only an existing conversation is opened; it is started afterwards. */
  private openPanelClient(): boolean {
    const clientId = this.panelClientId!;
    // « Répondre » on a client's note (calendar): the quote waits in the field of the conversation opened.
    const draft = this.chatService.takePanelDraft();
    if (draft) this.pendingDraft = draft.slice(0, this.maxMessageLength);
    const existing = this.findExistingPrivateConversation(clientId);
    if (existing) {
      this.panelClientId = null;
      this.selectConversation(existing);
      return true;
    }
    if (!this.conversationsLoaded) return false;
    this.panelClientId = null;
    const client = this.allClients.find((item) => String(item.id) === String(clientId));
    this.startPrivateChat(client ?? ({ id: clientId } as Client));
    return true;
  }

  /** Conversation (or client) asked by the link that opened Messages, until it is found. */
  private requestedConversationId: string | null = null;
  private requestedClientId: string | null = null;
  private lastRequestKey = '';
  private lastRequestAt = 0;

  /**
   * Audit 2026-12-25 (14): the link is remembered, then removed from the address. A conversation missing from the last
   * list of the session (the page opened it before the fresh list came, then gave up) is looked for in the fresh list
   * and its next pages; a client without a conversation gets one.
   */
  private openRequestedConversation(): boolean {
    if (this.embeddedMode || this.panelMode) return false;
    const tree = this.router.parseUrl(this.router.url);
    const conversationId = tree.queryParams['conversationId'];
    const clientId = tree.queryParams['clientId'];
    if (!conversationId && !clientId) return false;
    // The same link seen twice (the end of the first navigation comes after the page opened it): handled once.
    const key = `${conversationId || ''}|${clientId || ''}`;
    if (key === this.lastRequestKey && Date.now() - this.lastRequestAt < 3000) return true;
    this.lastRequestKey = key;
    this.lastRequestAt = Date.now();
    if (this.isClientUser) this.clientOpenedDirectly = true;

    this.requestedConversationId = conversationId ? String(conversationId) : null;
    this.requestedClientId = !conversationId && clientId ? String(clientId) : null;

    delete tree.queryParams['conversationId'];
    delete tree.queryParams['clientId'];
    void this.router.navigateByUrl(tree, { replaceUrl: true });

    this.resolveRequestedConversation();
    return true;
  }

  private resolveRequestedConversation(): void {
    const conversationId = this.requestedConversationId;
    const clientId = this.requestedClientId;
    if (!conversationId && !clientId) return;

    const target = conversationId
      ? this.conversations.find((conv) => conv.id === conversationId)
      : this.findExistingPrivateConversation(clientId!);
    if (target) {
      this.requestedConversationId = null;
      this.requestedClientId = null;
      this.selectConversation(target);
      return;
    }
    // Only the last list of the session so far: the fresh list decides (see ngOnInit).
    if (!this.listFromServer) return;
    this.requestedConversationId = null;
    this.requestedClientId = null;

    if (conversationId) {
      this.findConversation(conversationId).pipe(takeUntil(this.destroy$)).subscribe((conv) => {
        if (!conv) return;
        this.enrichConversationsInBackground();
        this.selectConversation(conv);
      });
      return;
    }
    if (this.isClientUser) return;
    const client = this.allClients.find((item) => String(item.id) === String(clientId));
    this.startPrivateChat(client ?? ({ id: clientId } as Client));
  }

  private openExpandedConversation(): void {
    if (this.embeddedMode || this.panelMode) return;

    this.chatService.selectedConversation$
      .pipe(take(1), takeUntil(this.destroy$))
      .subscribe((conversation) => {
        if (!conversation) return;

        const match = this.conversations.find(item => item.id === conversation.id);
        if (match) {
          this.selectConversation(match);
        }
      });
  }

  // ── Conversations ─────────────────────────────────────────────────────────
  private openDefaultClientConversation(): void {
    if (this.embeddedMode || !this.isClientUser || this.selectedConv) return;
    // Like the mobile app: Messages shows the list; only Home's "Message" (?coach=1) opens the coach conversation.
    if (!this.clientWantsCoach) return;
    this.clientWantsCoach = false;
    this.clientOpenedDirectly = true;

    const coachConversation = this.conversations.find((conv) =>
      !conv.isGroup &&
      conv.clientId === this.currentUserId &&
      !!conv.coachId
    );

    if (coachConversation) {
      this.selectConversation(coachConversation);
      return;
    }

    this.clientService.getClientById(this.currentUserId).pipe(
      take(1),
      switchMap((client: any) => {
        const coachId = client?.coachId || client?.coach?.id || client?.coach?._id;
        if (!coachId) return of(null);

        return this.chatService.createConversation({
          coachId,
          clientId: this.currentUserId,
        }).pipe(
          switchMap((conversation) => this.enrichConversation(conversation)),
          catchError((error) => {
            console.error('Error creating default client conversation:', error);
            return of(null);
          })
        );
      }),
      takeUntil(this.destroy$),
      catchError((error) => {
        console.error('Error loading client coach for chat:', error);
        return of(null);
      })
    ).subscribe((conversation) => {
      if (!conversation || this.selectedConv) return;

      const already = this.conversations.some((item) =>
        item.id === conversation.id ||
        this.getConversationUniqueKey(item) === this.getConversationUniqueKey(conversation)
      );

      if (!already) {
        this.conversations = this.dedupeConversations([conversation, ...this.conversations]);
        this.filteredConversationsCache = this.conversations;
      }

      this.selectConversation(conversation);
    });
  }

  /** A coach's own list (not a client's, not « Voir comme mon client »), while nothing is searched. */
  get showSupportRow(): boolean {
    return !this.clientPreview && !this.embeddedMode && !this.searchTerm.trim() && this.getCurrentRoles().includes('ROLE_COACH');
  }

  /** The support window sits where the Messages bubble is: the bubble closes. */
  openSupport(): void {
    this.support.open();
    if (this.panelMode) this.panelClosed.emit();
  }

  private getCurrentRoles(): string[] {
    try {
      const parsed = JSON.parse(sessionStorage.getItem('roles') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  filteredConversations(): Conversation[] {
    const t = this.searchTerm.trim().toLowerCase();
    if (!t) return this.conversations;
    return this.conversations.filter(c => c.name?.toLowerCase().includes(t));
  }

  // ── Search in the messages (audit 2026-12-25: the search looked at the names only) ──
  private readonly searchInput$ = new Subject<string>();
  searchHits: ChatSearchHit[] = [];
  searchingMessages = false;

  onSearchChange(term: string): void {
    if (term.trim().length < 2) this.searchHits = [];
    this.searchInput$.next(term || '');
  }

  clearSearch(): void {
    this.searchTerm = '';
    this.onSearchChange('');
  }

  /** Name of the conversation of a message found (the list may not have it yet). */
  searchHitConversationName(hit: ChatSearchHit): string {
    return this.conversations.find(conv => conv.id === hit.conversationId)?.name || hit.senderName || '';
  }

  searchHitTime(hit: ChatSearchHit): string {
    return this.formatChatTimestamp(hit.createdAt);
  }

  /** A message found: its conversation opens (looked for in the next pages if needed). */
  openSearchHit(hit: ChatSearchHit): void {
    if (!hit?.conversationId) return;
    this.findConversation(hit.conversationId).pipe(takeUntil(this.destroy$)).subscribe((conv) => {
      if (!conv) return;
      this.enrichConversationsInBackground();
      this.clientOpenedDirectly = false;
      this.selectConversation(conv);
    });
  }

  get convListForDebug(): Conversation[] {
    return this.conversations;
  }

   selectConversation(conv: Conversation): void {
     // Messages audit 2026-12-25 (G3): a voice message being recorded, a chosen file or a typed text belonged to the
     // conversation that was open; they never follow the coach to the next one (the voice went to the wrong client).
     if (this.selectedConv?.id !== conv.id) {
       if (this.isRecording) this.cancelVoiceRecording();
       this.pendingDocument = null;
       this.messageText = '';
       this.messageError = '';
     }
     this.selectedConv = conv;
     this.typingSentAt = 0;
     this.chatService.notifyConversationOpened(conv.id);
     conv.unreadCount = 0;
     this.chatUnreadService.markConversationRead(conv.id);
     const idx = this.conversations.findIndex(c => c.id === conv.id);
     if (idx !== -1) this.conversations = [...this.conversations];
     this.selectedConvMembers = [];
     this.showAllMembers = false;
     // Last messages seen in this conversation: shown at once, the fresh page replaces them.
     const knownMessages = MESSAGES_SNAPSHOT.get(conv.id) || [];
     this.displayMessages = [...knownMessages].reverse().map((msg: ChatMessage) => this.mapMessageToUi(msg));
     if (knownMessages.length) this.scrollPending = true;
     this.messagesPage = 0;
     this.messagesHasMore = true;
     this.loadingOlderMessages = false;
     this.stickToBottom = true;
     this.wsService.subscribeToConversation(conv.id);
     this.loadMessages(conv.id);
     this.loadConversationReads(conv);
     this.loadCoachWorkingHours(conv);
     // Scheduled messages are a coach tool: a client never sees them, an assistant of the team is refused them.
     if (this.canUseCoachTools) this.loadAutoMessageSequences(conv.id);
     this.groupPanelOpen = false;
     if (conv.isGroup && conv.memberIds?.length) {
       this.resolveGroupMembers(conv.memberIds);
     }
     if (this.isMobile || this.embeddedMode) this.showList = false;
     if (this.pendingDraft && !this.messageText.trim()) this.messageText = this.pendingDraft;
     this.pendingDraft = null;
   }

   // ── "Mes horaires" of the coach: a calm notice for the client outside them (information only, nothing is blocked) ──
   /** Usual hours of the coach ("Lun – Ven : 09:00 – 18:00, Sam : 09:00 – 12:00"), set only while the coach is away. */
   coachAwayHours: string | null = null;

   private loadCoachWorkingHours(conv: Conversation): void {
     this.coachAwayHours = null;
     if (!conv || conv.isGroup || !conv.coachId || !conv.clientId || this.currentUserId !== conv.clientId) return;
     const convId = conv.id;
     this.coachSettingsService.getWorkingHoursForCoach(conv.coachId).pipe(takeUntil(this.destroy$)).subscribe({
       next: (hours) => {
         if (this.selectedConv?.id !== convId || !hours?.enabled || hours.availableNow !== false) return;
         const lines = formatWorkingHours(hours, day => this.translate.instant(WORKING_DAY_KEYS[day - 1]));
         this.coachAwayHours = lines.join(', ');
       },
       error: () => undefined, // no notice
     });
   }

   private resolveGroupMembers(memberIds: string[]): void {
     const requests = memberIds.map(id =>
       this.userService.getUserById(id, true, true).pipe(
         map(user => ({ id, name: displayFullName(user.firstName, user.lastName), avatar: user.avatarUrl === 'not found' ? '' : user.avatarUrl })),
         catchError(() => of({ id, name: 'Unknown', avatar: '' }))
       )
     );
     forkJoin(requests).pipe(takeUntil(this.destroy$)).subscribe(members => {
       this.selectedConvMembers = members;
       this.displayMessages = this.displayMessages.map((m: any) => ({
         ...m,
         sender: {
           name: m.senderName || this.getUserName(m.senderId),
           avatar: this.getUserAvatar(m.senderId),
           initials: this.getInitials(m.senderId)
         }
       }));
     });
   }

   /**
    * The latest page of the conversation. `opening` (the conversation was just selected): the view goes to the bottom
    * and the older pages start again. Otherwise (reconnection) the messages already shown and the reader's place stay.
    */
   private loadMessages(conversationId: string, opening = true): void {
     // The page-level loader already covered the conversation list. Messages
     // refresh inside the selected conversation without blocking the whole UI.
     this.chatService.getMessages(conversationId, 0, ChatComponent.MESSAGES_PAGE_SIZE, true)
       .pipe(takeUntil(this.destroy$))
       .subscribe({
          next: (pageDto) => {
            if (this.selectedConv?.id !== conversationId) return;
            const content = pageDto.content || [];
            if (opening) this.messagesHasMore = content.length >= ChatComponent.MESSAGES_PAGE_SIZE;
            if (content.length === 0) return;
            MESSAGES_SNAPSHOT.set(conversationId, [...content]);
            const loadedMessages = [...content]
             .reverse()
             .map((msg: ChatMessage) => this.mapMessageToUi(msg));
            const loadedIds = new Set(loadedMessages.map((message: any) => message.id));
            const liveMessages = this.displayMessages.filter((message: any) => !loadedIds.has(message.id));
            this.displayMessages = [...loadedMessages, ...liveMessages]
              .sort((a: any, b: any) => this.getTimelineTime(a.createdAtRaw) - this.getTimelineTime(b.createdAtRaw));
           if (opening || this.stickToBottom) this.scrollPending = true;
         },
         error: (err) => {
           console.error('Error loading messages:', err);
           if (!MESSAGES_SNAPSHOT.has(conversationId)) this.displayMessages = [];
         }
       });
   }

   /** Scrolled to the top: the previous page is prepended and the view stays on the message that was first. */
   loadOlderMessages(): void {
     const conversationId = this.selectedConv?.id;
     if (!conversationId || !this.messagesHasMore || this.loadingOlderMessages) return;
     const nextPage = this.messagesPage + 1;
     this.loadingOlderMessages = true;
     this.chatService.getMessages(conversationId, nextPage, ChatComponent.MESSAGES_PAGE_SIZE, true)
       .pipe(takeUntil(this.destroy$))
       .subscribe({
         next: (pageDto) => {
           this.loadingOlderMessages = false;
           if (this.selectedConv?.id !== conversationId) return;
           const content = pageDto.content || [];
           this.messagesPage = nextPage;
           this.messagesHasMore = content.length >= ChatComponent.MESSAGES_PAGE_SIZE;
           // Messages received since the opening shift the pages: the ones already shown are skipped.
           const shown = new Set(this.displayMessages.map((message: any) => message.id));
           const older = content
             .filter((msg: ChatMessage) => !shown.has(msg.id))
             .reverse()
             .map((msg: ChatMessage) => this.mapMessageToUi(msg));
           if (!older.length) return;
           this.restoreScrollFromHeight = this.msgContainer?.nativeElement?.scrollHeight ?? null;
           this.displayMessages = [...older, ...this.displayMessages];
         },
         error: (err) => {
           this.loadingOlderMessages = false;
           console.error('Error loading older messages:', err);
         }
       });
   }

   private mapMessageToUi(msg: ChatMessage, optimistic = false): any {
     const type = this.normalizeMessageType(msg.type);
     const attachmentUrl = msg.attachmentUrl ? this.resolveFileUrl(msg.attachmentUrl) : '';
     const mapped = {
       id: msg.id,
       uiKey: msg.uiKey || msg.id,
       optimistic,
       deliveryStatus: msg.deliveryStatus || (optimistic ? 'sending' : 'sent'),
       retry: msg.retry,
        senderId: msg.senderId,
        senderRole: msg.senderRole || null,
        senderName: msg.senderName || null,
        text: msg.removed ? this.translate.instant('CHAT_MESSAGE_REMOVED') : (msg.content || ''),
        removed: !!msg.removed,
        type,
        callKind: (msg.type || '').toUpperCase() === 'AUDIO_CALL' ? 'audio' : 'video',
        attachmentUrl,
        playbackUrl: msg.playbackUrl || (type === 'VOICE' && attachmentUrl.startsWith('blob:') ? attachmentUrl : ''),
        imageUrl: type === 'DOCUMENT' && this.isImageAttachment(msg) && attachmentUrl.startsWith('blob:') ? attachmentUrl : '',
        attachmentName: msg.attachmentName || 'Document',
        attachmentType: msg.attachmentType || '',
       attachmentSize: msg.attachmentSize || 0,
       durationSeconds: msg.durationSeconds || 0,
       createdAtRaw: msg.createdAt || '',
       timestamp: this.formatChatTimestamp(msg.createdAt),
       isRead: true,
       sender: {
         // An assistant of the team is named by the server (never the client's name, never a piece of id).
         name: msg.senderName || this.getUserName(msg.senderId),
         avatar: msg.senderRole === 'ASSISTANT' ? '' : this.getUserAvatar(msg.senderId),
         initials: this.getInitials(msg.senderId)
       }
};
      if (type === 'VOICE' && !optimistic && !mapped.playbackUrl) {
        setTimeout(() => this.prepareVoicePlayback(mapped));
      }
      if (type === 'DOCUMENT' && this.isImageAttachment(mapped) && !optimistic) {
        setTimeout(() => this.prepareImagePlayback(mapped));
      }
      return mapped;
    }

   private createOptimisticTextMessage(conversationId: string, content: string): ChatMessage {
     const now = new Date().toISOString();
     this.optimisticMessageSeq += 1;

     return {
       id: `tmp-${Date.now()}-${this.optimisticMessageSeq}`,
       senderId: this.currentUserId,
       content,
       createdAt: now,
       conversationId,
       type: 'TEXT',
     };
   }

   private upsertDisplayMessage(msg: ChatMessage): void {
      const existingIndex = msg.id
        ? this.displayMessages.findIndex((message: any) => !!message.id && message.id === msg.id)
        : -1;
     const mappedMessage = this.mapMessageToUi(msg);

     if (existingIndex !== -1) {
       mappedMessage.uiKey = this.displayMessages[existingIndex].uiKey || mappedMessage.uiKey;
       mappedMessage.playbackUrl = this.displayMessages[existingIndex].playbackUrl || mappedMessage.playbackUrl;
       mappedMessage.imageUrl = this.displayMessages[existingIndex].imageUrl || mappedMessage.imageUrl;
       this.displayMessages = this.displayMessages.map((message: any, index: number) =>
         index === existingIndex ? mappedMessage : message
       );
       this.prepareVoicePlayback(mappedMessage);
       // A websocket/server acknowledgement can replace an optimistic image. Force the
       // persisted copy to be resolved so we never keep a revoked local blob URL.
       this.prepareImagePlayback(mappedMessage, this.isImageAttachment(mappedMessage));
       return;
     }

     const optimisticIndex = this.displayMessages.findIndex((message: any) =>
       message.optimistic &&
       // An assistant of the team writes under its own id (the page works with the head coach's id).
       (message.senderId === msg.senderId || (this.inTeamSpace && msg.senderRole === 'ASSISTANT')) &&
       message.type === this.normalizeMessageType(msg.type) &&
       message.text === (msg.content || '') &&
(!msg.attachmentName || message.attachmentName === msg.attachmentName)
     );

     if (optimisticIndex !== -1) {
       const optimisticMessage = this.displayMessages[optimisticIndex];
       mappedMessage.uiKey = optimisticMessage.uiKey || optimisticMessage.id;
       mappedMessage.playbackUrl = optimisticMessage.playbackUrl || mappedMessage.playbackUrl;
       // Keep the optimistic local blob visible only until the persisted MinIO copy is ready.
       // IMPORTANT: force a reload from the backend once the real message id exists; otherwise
       // the optimistic blob may later be revoked and Angular keeps rendering a dead blob URL.
       mappedMessage.imageUrl = optimisticMessage.imageUrl || optimisticMessage.attachmentUrl || mappedMessage.imageUrl;
       this.displayMessages = this.displayMessages.map((message: any, index: number) =>
         index === optimisticIndex ? mappedMessage : message
       );
       this.prepareVoicePlayback(mappedMessage);
       this.prepareImagePlayback(mappedMessage, this.isImageAttachment(mappedMessage));
       return;
     }

     this.displayMessages = [...this.displayMessages, mappedMessage];
     this.prepareVoicePlayback(mappedMessage);
     this.prepareImagePlayback(mappedMessage);
   }

   /**
    * The answer of the server for a message sent from here: it takes the place of the local copy (« Sending… »),
    * found by its local id. Audit 2026-12-25: for an assistant the sender of the answer is the assistant, not the head
    * coach of the local copy: the copy was never matched, the message showed twice, one stuck on « Sending… ».
    * The live copy (same server id) may have come first: the local copy is then dropped.
    */
   private settleOptimisticMessage(optimisticId: string, saved: ChatMessage): void {
     const optimisticIndex = this.displayMessages.findIndex((message: any) => message.id === optimisticId);
     const alreadyShown = !!saved.id && this.displayMessages.some((message: any) => message.id === saved.id);
     if (optimisticIndex === -1 || alreadyShown) {
       if (optimisticIndex !== -1) {
         this.displayMessages = this.displayMessages.filter((_: any, index: number) => index !== optimisticIndex);
       }
       this.upsertDisplayMessage(saved);
       return;
     }
     const optimisticMessage = this.displayMessages[optimisticIndex];
     const mappedMessage = this.mapMessageToUi(saved);
     mappedMessage.uiKey = optimisticMessage.uiKey || optimisticMessage.id;
     mappedMessage.playbackUrl = optimisticMessage.playbackUrl || mappedMessage.playbackUrl;
     mappedMessage.imageUrl = optimisticMessage.imageUrl || optimisticMessage.attachmentUrl || mappedMessage.imageUrl;
     this.displayMessages = this.displayMessages.map((message: any, index: number) =>
       index === optimisticIndex ? mappedMessage : message
     );
     this.prepareVoicePlayback(mappedMessage);
     this.prepareImagePlayback(mappedMessage, this.isImageAttachment(mappedMessage));
   }

   trackTimelineEntry(_: number, entry: any): string {
     return entry.kind === 'message'
       ? `message-${entry.message.uiKey || entry.message.id}`
       : `sequence-${entry.sequence.id}`;
   }

   prepareVoicePlayback(message: any, force = false): void {
     if (!message || message.type !== 'VOICE' || !message.id || message.id.startsWith('tmp-')) return;
     if (!force && message.playbackUrl && !message.playbackUrl.startsWith('blob:')) return;
     if (this.voicePlaybackRequests.has(message.id)) return;

     this.voicePlaybackRequests.add(message.id);
     this.chatService.getMessagePlaybackUrl(message.id)
       .pipe(takeUntil(this.destroy$))
       .subscribe({
         next: (url) => {
           const oldBlobUrl = message.playbackUrl?.startsWith('blob:') ? message.playbackUrl : '';
           this.displayMessages = this.displayMessages.map((item: any) =>
             item.id === message.id ? { ...item, playbackUrl: url } : item
           );
           if (oldBlobUrl) {
             this.voiceObjectUrls.delete(oldBlobUrl);
             setTimeout(() => URL.revokeObjectURL(oldBlobUrl), 5000);
           }
           this.voicePlaybackRequests.delete(message.id);
           this.voicePlaybackRetryCounts.delete(message.id);
         },
          error: (error) => {
            console.error('Voice playback URL could not be resolved:', error);
            this.voicePlaybackRequests.delete(message.id);
          }
        });
   }

   prepareImagePlayback(message: any, force = false): void {
     if (!message || message.type !== 'DOCUMENT' || !this.isImageAttachment(message) || !message.id || message.id.startsWith('tmp-')) return;
     if (!force && message.imageUrl) return;
     if (this.imagePlaybackRequests.has(message.id)) return;

     this.imagePlaybackRequests.add(message.id);
     message.imageLoadError = false;

     const finish = () => this.imagePlaybackRequests.delete(message.id);
     const applyUrl = (url: string) => {
       if (!url) {
         message.imageLoadError = true;
         finish();
         return;
       }
       this.displayMessages = this.displayMessages.map((item: any) =>
         item.id === message.id ? { ...item, imageUrl: url, imageLoadError: false } : item
       );
       finish();
     };

     // 1) Preferred path: authenticated backend proxy returning the real bytes.
     this.chatService.getMessageAttachmentBlob(message.id)
       .pipe(takeUntil(this.destroy$))
       .subscribe({
         next: (blob) => {
           if (blob && blob.size > 0 && (!blob.type || blob.type.toLowerCase().startsWith('image/'))) {
             const objectUrl = URL.createObjectURL(blob);
             const oldUrl = message.imageUrl?.startsWith('blob:') ? message.imageUrl : '';
             this.displayMessages = this.displayMessages.map((item: any) =>
               item.id === message.id ? { ...item, imageUrl: objectUrl, imageLoadError: false } : item
             );
             if (oldUrl && oldUrl !== objectUrl) setTimeout(() => URL.revokeObjectURL(oldUrl), 1000);
             finish();
             return;
           }
           // Proxy answered, but not with an image -> use fresh presigned URL as fallback.
           this.chatService.getMessageAttachmentUrl(message.id).pipe(takeUntil(this.destroy$)).subscribe({
             next: applyUrl,
             error: (urlError) => { console.error('Image URL fallback failed:', urlError); message.imageLoadError = true; finish(); }
           });
         },
         error: (proxyError) => {
           console.error('Image proxy failed, trying signed URL:', proxyError);
           this.chatService.getMessageAttachmentUrl(message.id).pipe(takeUntil(this.destroy$)).subscribe({
             next: applyUrl,
             error: (urlError) => { console.error('Image URL fallback failed:', urlError); message.imageLoadError = true; finish(); }
           });
         }
       });
   }

   refreshImagePlayback(message: any): void {
     if (!message || !message.id || message.id.startsWith('tmp-')) return;
     const retries = Number(message.imageLoadRetries || 0);
     if (retries >= 1) {
       message.imageLoadError = true;
       message.imageUrl = '';
       return;
     }
     message.imageLoadRetries = retries + 1;
     if (message.imageUrl?.startsWith('blob:')) URL.revokeObjectURL(message.imageUrl);
     message.imageUrl = '';
     this.prepareImagePlayback(message, true);
   }

   refreshVoicePlayback(message: any): void {
     if (!message || message.playbackUrl?.startsWith('blob:')) return;
     const retries = this.voicePlaybackRetryCounts.get(message.id) || 0;
     if (retries >= 1) return;
     this.voicePlaybackRetryCounts.set(message.id, retries + 1);
     message.playbackUrl = '';
     this.prepareVoicePlayback(message, true);
   }

   private normalizeMessageType(type?: string): ChatUiMessageType {
     const value = (type || 'TEXT').toUpperCase();
     if (value === 'VOICE' || value === 'AUDIO') return 'VOICE';
     if (value === 'DOCUMENT' || value === 'DOC' || value === 'FILE') return 'DOCUMENT';
     if (value === 'VIDEO_CALL' || value === 'AUDIO_CALL') return 'CALL';
     return 'TEXT';
   }

   isImageAttachment(item: { attachmentType?: string; attachmentName?: string; attachmentUrl?: string }): boolean {
     const attachmentType = (item.attachmentType || '').toLowerCase();
     const name = (item.attachmentName || item.attachmentUrl || '').toLowerCase();
     return attachmentType.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(name);
   }

   resolveFileUrl(url: string): string {
     if (!url) return '';
     if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) return url;
     return `${environment.baseApiUrl}${url}`;
   }

   formatFileSize(bytes?: number): string {
     if (!bytes) return '';
     if (bytes < 1024) return `${bytes} B`;
     if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
     return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
   }

   formatDuration(seconds?: number): string {
     const total = Math.max(0, Math.round(seconds || 0));
     const min = Math.floor(total / 60);
     const sec = total % 60;
     return `${min}:${String(sec).padStart(2, '0')}`;
   }

   private formatChatTimestamp(date: string | undefined): string {
     if (!date) return '';
     const value = new Date(date);
     if (Number.isNaN(value.getTime())) return '';

     const locale = this.translate.currentLang ? intlLocale(this.translate.currentLang, 'en', 'fr') : navigator.language;
     const time = value.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
     const now = new Date();
     const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
     const messageDay = new Date(value.getFullYear(), value.getMonth(), value.getDate());
     const dayDifference = Math.round((today.getTime() - messageDay.getTime()) / 86_400_000);

     if (dayDifference === 0) return time;
     if (dayDifference === 1) return `${this.translate.instant('YESTERDAY')}, ${time}`;
     return `${value.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })}, ${time}`;
   }

   private getUserName(userId: string): string {
     if (userId === this.currentUserId) return 'You';
     if (this.selectedConv?.isGroup) {
       const member = this.selectedConvMembers.find(m => m.id === userId);
       return member ? member.name : userId.slice(0, 8);
     }
     const conv = this.selectedConv;
     if (!conv) return userId || 'Unknown';
     return conv.name || userId || 'Unknown';
   }

   private getUserAvatar(userId: string): string {
     if (userId === this.currentUserId) return '';
     if (this.selectedConv?.isGroup) {
       const member = this.selectedConvMembers.find(m => m.id === userId);
       return member ? member.avatar : '';
     }
     const conv = this.selectedConv;
     if (!conv) return '';
     return conv.avatar || '';
   }

   private getInitials(userId: string): string {
     const name = this.getUserName(userId);
     return name.split(' ').slice(0, 2).map((n: string) => n[0]).join('').toUpperCase() || 'U';
   }

  backToList(): void {
    if (this.embeddedMode) return;
    this.showList = true;
    // Audit 2026-12-25 (n° 25): in the header panel and on a phone the list hides the conversation: it is no longer the
    // one read, its new messages stay unread until it is opened again.
    if (this.isMobile) this.chatService.notifyConversationOpened(null);
  }

  /** The conversation on screen right now (on a phone and in the header panel, the list hides it). */
  private conversationOnScreen(conversationId: string | undefined): boolean {
    return !!conversationId && this.selectedConv?.id === conversationId && !(this.isMobile && this.showList);
  }

  // ── Messages ──────────────────────────────────────────────────────────────
  sendMessage(): void {
    if (!this.selectedConv || this.isRecording || this.composerDispatchLocked) return;

    const content = this.messageText.trim();
    if (content.length > this.maxMessageLength) {
      this.messageError = this.translate.instant('MESSAGE_TOO_LONG');
      return;
    }

    this.composerDispatchLocked = true;
    setTimeout(() => this.composerDispatchLocked = false, 350);

    if (this.pendingDocument) {
      const file = this.pendingDocument;
      this.pendingDocument = null;
      this.messageText = '';
      this.messageError = '';
      this.uploadAttachment(file, 'DOCUMENT', undefined, content);
      return;
    }

    if (!content) return;

    this.messageText = '';
    this.messageError = '';
    const optimisticMessage = this.createOptimisticTextMessage(this.selectedConv.id, content);
    optimisticMessage.deliveryStatus = 'sending';
    optimisticMessage.retry = () => this.dispatchTextMessage(optimisticMessage, content);
    this.displayMessages = [...this.displayMessages, this.mapMessageToUi(optimisticMessage, true)];
    this.dispatchTextMessage(optimisticMessage, content);
    this.updateLocalConversationLastMessage(content, this.selectedConv.id);
    this.scrollPending = true;
  }

  private dispatchTextMessage(optimisticMessage: ChatMessage, content: string): void {
    // Messages audit 2026-12-25 (G4): the message goes to, and shows in, the conversation it was written in, even if
    // another one is open when the answer comes back (or when « Retry » is clicked).
    const conversationId = optimisticMessage.conversationId;
    this.updateDisplayDeliveryStatus(optimisticMessage.id, 'sending');
    this.chatService
      .sendMessage(conversationId, content, this.currentUserId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (savedMessage) => {
          this.updateConversationPreview({ ...savedMessage, conversationId });
          if (this.selectedConv?.id !== conversationId) return;
          this.settleOptimisticMessage(optimisticMessage.id, { ...savedMessage, conversationId });
          this.scrollPending = true;
        },
        error: (err) => {
          console.error('Message send failed, status', err?.status);
          this.updateDisplayDeliveryStatus(optimisticMessage.id, 'failed');
          this.showSendError(err);
        }
      });
  }

  /**
   * Why a message was not sent, when it is worth saying: too many messages at once (HTTP 429), read only access in
   * the team. Otherwise the bubble's « Failed · Retry » is enough.
   */
  private showSendError(err: any): void {
    const code = String(err?.error?.code || '');
    if (err?.status === 429 || code === 'CHAT_TOO_MANY_MESSAGES') {
      this.showAttachmentError(this.translate.instant('CHAT_TOO_MANY_MESSAGES'));
    } else if (code === 'TEAM_MODULE_READ_ONLY') {
      this.showAttachmentError(this.translate.instant('CHAT_READ_ONLY'));
    }
  }

  retryMessage(message: any): void {
    if (message.deliveryStatus !== 'failed' || typeof message.retry !== 'function') return;
    message.retry();
  }

  onMessageTextChange(value: string): void {
    this.messageError = value.trim().length > this.maxMessageLength
      ? this.translate.instant('MESSAGE_TOO_LONG')
      : '';
    this.announceTyping(value);
  }

  // ── 2026-12-27: « Vu » and « en train d'écrire » ─────────────────────────────────────────────────────────────────
  /** When each person of the other side last read the open conversation (ms). */
  private otherReads = new Map<string, number>();
  private readsConversationId: string | null = null;
  /** Who is writing in the open conversation, and when it stops showing. */
  private typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  typingUserIds: string[] = [];
  /** Équipe 2026-12-29: the name sent with « en train d'écrire » by an assistant (key: the assistant's id). */
  private typingNames = new Map<string, string>();
  private typingSentAt = 0;
  private typingConversationId: string | null = null;
  static readonly TYPING_SEND_EVERY_MS = 3_000;
  static readonly TYPING_SHOWN_MS = 6_000;

  private liveFeaturesOn(): boolean {
    return !this.clientPreview && !!this.selectedConv?.id;
  }

  /** The people whose reading counts for « Vu »: the client for the coach and his team; the coach side for a client. */
  private countsForSeen(userId: string): boolean {
    const conv = this.selectedConv;
    if (!conv || !userId || userId === this.currentUserId) return false;
    const coachSide = !this.isClientViewer();
    if (!coachSide) return true;
    return conv.isGroup ? userId !== conv.coachId : userId === conv.clientId;
  }

  private loadConversationReads(conv: Conversation): void {
    this.otherReads = new Map();
    this.readsConversationId = conv.id;
    this.clearTyping();
    if (this.clientPreview || !conv.id) return;
    this.chatService.getConversationReads(conv.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: (reads) => {
        if (this.readsConversationId !== conv.id) return;
        const next = new Map(this.otherReads);
        for (const read of reads) {
          const at = Date.parse(read.readAt);
          if (!read.userId || Number.isNaN(at) || !this.countsForSeen(read.userId)) continue;
          next.set(read.userId, Math.max(at, next.get(read.userId) || 0));
        }
        this.otherReads = next;
      },
      error: () => { /* « Vu » is a comfort: the conversation works without it. */ }
    });
  }

  private onLiveEvent(event: { kind: string; conversationId: string; userId: string; readAt?: string;
                                actorId?: string | null; actorName?: string | null }): void {
    if (!this.liveFeaturesOn() || event.conversationId !== this.selectedConv?.id) return;
    // Équipe 2026-12-29: an assistant types as the head coach (`userId`); `actorId` says who it is. The head coach sees
    // his assistant typing; nobody sees himself.
    const typist = event.kind === 'TYPING' && event.actorId ? event.actorId : event.userId;
    const self = sessionStorage.getItem('actorId') || this.currentUserId;
    if (typist === self || (typist === event.userId && event.userId === this.currentUserId)) return;
    if (event.kind === 'READ') {
      const at = Date.parse(event.readAt || '');
      if (Number.isNaN(at) || !this.countsForSeen(event.userId)) return;
      const next = new Map(this.otherReads);
      next.set(event.userId, Math.max(at, next.get(event.userId) || 0));
      this.otherReads = next;
      this.stopTyping(event.conversationId, event.userId);
    } else if (event.kind === 'TYPING') {
      if (event.actorName?.trim()) this.typingNames.set(typist, event.actorName.trim());
      clearTimeout(this.typingTimers.get(typist));
      this.typingTimers.set(typist, setTimeout(() => this.stopTyping(event.conversationId, typist),
        ChatComponent.TYPING_SHOWN_MS));
      if (!this.typingUserIds.includes(typist)) this.typingUserIds = [...this.typingUserIds, typist];
      if (this.stickToBottom) this.scrollPending = true;
    }
  }

  private stopTyping(conversationId: string | undefined, userId: string): void {
    if (conversationId && conversationId !== this.selectedConv?.id) return;
    clearTimeout(this.typingTimers.get(userId));
    this.typingTimers.delete(userId);
    if (this.typingUserIds.includes(userId)) this.typingUserIds = this.typingUserIds.filter((id) => id !== userId);
  }

  private clearTyping(): void {
    this.typingTimers.forEach((timer) => clearTimeout(timer));
    this.typingTimers.clear();
    this.typingUserIds = [];
  }

  private announceTyping(value: string): void {
    const convId = this.selectedConv?.id;
    if (!convId || this.clientPreview || this.chatReadOnly || !value?.trim()) return;
    const now = Date.now();
    if (this.typingConversationId === convId && now - this.typingSentAt < ChatComponent.TYPING_SEND_EVERY_MS) return;
    this.typingConversationId = convId;
    this.typingSentAt = now;
    this.chatService.sendTyping(convId).pipe(takeUntil(this.destroy$)).subscribe({ error: () => { /* a comfort only */ } });
  }

  /** « Vu », « Vu par 2 » (group), or '' while nobody of the other side read it. */
  seenLabel(message: { createdAtRaw?: string; deliveryStatus?: string } | null | undefined): string {
    if (!this.liveFeaturesOn() || !message || message.deliveryStatus === 'sending' || message.deliveryStatus === 'failed') return '';
    const sentAt = Date.parse(message.createdAtRaw || '');
    if (Number.isNaN(sentAt) || !this.otherReads.size) return '';
    let readers = 0;
    // A second of margin: the server's clock and the message's time are written apart.
    this.otherReads.forEach((at) => { if (at + 1_000 >= sentAt) readers++; });
    if (!readers) return '';
    if (this.selectedConv?.isGroup) return this.ct(`Seen by ${readers}`, `Vu par ${readers}`);
    return this.ct('Seen', 'Vu');
  }

  /** « Sami écrit… », « Sami et Ines écrivent… ». */
  typingLabel(): string {
    if (!this.liveFeaturesOn() || !this.typingUserIds.length) return '';
    const names = this.typingUserIds.map((id) => {
      const name = this.typingNames.get(id) || this.getUserName(id);
      return (name || '').split(' ')[0] || name;
    });
    if (names.length === 1) return this.ct(`${names[0]} is typing…`, `${names[0]} écrit…`);
    return this.ct(`${names.slice(0, 2).join(' and ')} are typing…`, `${names.slice(0, 2).join(' et ')} écrivent…`);
  }

  private updateDisplayDeliveryStatus(id: string, deliveryStatus: 'sending' | 'failed'): void {
    this.displayMessages = this.displayMessages.map((message: any) =>
      message.id === id ? { ...message, deliveryStatus } : message
    );
  }

  toggleAttachmentMenu(): void {
    this.showAttachmentMenu = !this.showAttachmentMenu;
  }

  onDocumentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';

    if (!file || !this.selectedConv) return;

    this.showAttachmentMenu = false;

    if (!this.isAcceptedDocument(file)) {
      this.pendingDocument = null;
      this.showAttachmentError(this.translate.instant('CHAT_FILE_FORMAT_NOT_ACCEPTED'));
      return;
    }

    if (file.size > this.maxAttachmentSize) {
      this.pendingDocument = null;
      this.showAttachmentError(this.translate.instant('FILE_TOO_LARGE'));
      return;
    }

    this.attachmentError = '';
    this.pendingDocument = file;
  }

  removePendingDocument(): void {
    this.pendingDocument = null;
    if (this.attachmentErrorTimer) clearTimeout(this.attachmentErrorTimer);
    this.attachmentError = '';
  }

  private showAttachmentError(message: string): void {
    if (this.attachmentErrorTimer) clearTimeout(this.attachmentErrorTimer);
    this.attachmentError = message;
    this.attachmentErrorTimer = setTimeout(() => {
      this.attachmentError = '';
      this.attachmentErrorTimer = undefined;
    }, 4_000);
  }

  private isAcceptedDocument(file: File): boolean {
    const extension = this.getFileExtension(file.name);
    return this.acceptedDocumentExtensionList.includes(extension);
  }

  private getFileExtension(fileName: string): string {
    return (fileName.split('.').pop() || '').toLowerCase();
  }

  async toggleVoiceRecording(): Promise<void> {
    if (this.isRecording) {
      this.stopVoiceRecording();
      return;
    }

    if (!this.selectedConv) return;
    const conversationId = this.selectedConv.id;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Messages audit 2026-12-25 (G3): the coach changed conversation while the microphone was being asked.
      if (this.selectedConv?.id !== conversationId) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.recordedChunks = [];
      this.mediaRecorder = new MediaRecorder(stream);
      this.recordingSeconds = 0;
      this.isRecording = true;

      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          this.recordedChunks.push(event.data);
        }
      };

      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: this.mediaRecorder?.mimeType || 'audio/webm' });
        const file = new File([blob], `voice-${Date.now()}.webm`, { type: blob.type });
        const duration = this.recordingSeconds;
        this.cleanupRecording();
        // Messages audit 2026-12-25 (G3): only into the conversation it was recorded for.
        if (this.selectedConv?.id !== conversationId) return;
        this.uploadAttachment(file, 'VOICE', duration);
      };

      this.recordingTimer = setInterval(() => {
        this.recordingSeconds += 1;
        // Audit 2026-12-25: 5 minutes at most; the voice message then stops and is sent.
        if (this.recordingSeconds >= MAX_VOICE_SECONDS) this.stopVoiceRecording();
      }, 1000);

      this.mediaRecorder.start();
    } catch (err: any) {
      console.error('Microphone unavailable:', err?.name);
      this.cleanupRecording();
      // Audit 2026-12-25: a refused microphone said nothing.
      const refused = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
      this.showAttachmentError(this.translate.instant(refused ? 'CHAT_MIC_DENIED' : 'CHAT_MIC_UNAVAILABLE'));
    }
  }

  // ── Client layout: same as the mobile ConversationListScreen / ConversationMessagesScreen ──────────────
  clientFilter: 'ALL' | 'UNREAD' | 'GROUPS' = 'ALL';
  /** False until the first list answer: the client list shows a spinner instead of "No conversations". */
  conversationsLoaded = false;
  /** Opened on a conversation (Home "Message", a notification link): going back leaves the page. */
  private clientOpenedDirectly = false;
  clientWantsCoach = false;
  /** Text prepared by the link that opened the chat (a check-in's "Reply"): put in the field of the first conversation opened. */
  private pendingDraft: string | null = null;

  get clientLayout(): boolean { return this.isClientUser && !this.embeddedMode && !this.panelMode; }
  private get fr(): boolean { return this.translate.currentLang?.startsWith('fr') ?? false; }
  ct(en: string, fr: string): string { return this.fr ? fr : enOrAr(en); }

  clientUnreadCount(conv: Conversation): number {
    return Math.max(this.unreadCounts.get(conv.id) || 0, conv.unreadCount || 0);
  }

  get clientUnreadConversations(): number {
    return this.conversations.filter(conv => this.clientUnreadCount(conv) > 0).length;
  }

  get clientSubtitle(): string {
    const n = this.clientUnreadConversations;
    if (n > 0) return this.fr ? `${n} conversation${n === 1 ? '' : 's'} non lue${n === 1 ? '' : 's'}` : enOrAr(`${n} unread conversation${n === 1 ? '' : 's'}`);
    return this.ct('Your coach and your groups', 'Votre coach et vos groupes');
  }

  get clientConversations(): Conversation[] {
    return this.filteredConversations().filter(conv =>
      this.clientFilter === 'UNREAD' ? this.clientUnreadCount(conv) > 0 : this.clientFilter === 'GROUPS' ? conv.isGroup : true);
  }

  clientName(conv: Conversation | null): string {
    const name = (conv?.name || '').trim();
    if (!name) return this.ct('Unknown', 'Inconnu');
    return name.split(' ').map(word => word.split('-').map(part => part ? part[0].toUpperCase() + part.slice(1) : part).join('-')).join(' ');
  }

  clientInitials(name: string | undefined | null): string {
    const words = (name || '').trim().split(/\s+/).filter(Boolean);
    return words.length ? words.slice(0, 2).map(word => word[0].toUpperCase()).join('') : '?';
  }

  /** "14:05", "Yesterday", "Oct 3" or "Oct 3 2025" (mobile _buildMetaLine). */
  clientTimeLabel(conv: Conversation): string {
    const msgs = conv.messages || [];
    const raw = msgs.length ? msgs[msgs.length - 1].createdAt : conv.lastMessageAt;
    const date = raw ? new Date(raw) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    const days = this.daysAgo(date);
    if (days === 0) return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    if (days === 1) return this.ct('Yesterday', 'Hier');
    const label = `${new Intl.DateTimeFormat(this.fr ? 'fr-FR' : arLocaleOr('en-US'), { month: 'short' }).format(date).replace('.', '')} ${date.getDate()}`;
    return date.getFullYear() === new Date().getFullYear() ? label : `${label} ${date.getFullYear()}`;
  }

  clientMembersLabel(conv: Conversation): string {
    const n = conv.memberIds?.length || 0;
    return n > 0 ? `${n} ${this.ct(n === 1 ? 'member' : 'members', n === 1 ? 'membre' : 'membres')}` : '';
  }

  private daysAgo(date: Date): number {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    return Math.round((today - day) / 86_400_000);
  }

  clientOpen(conv: Conversation): void {
    conv.unreadCount = 0;
    this.clientOpenedDirectly = false;
    this.selectConversation(conv);
  }

  clientBack(): void {
    // Équipe 2026-12-29: opened from outside (notification, e-mail, reload): the list of conversations, never another site.
    if (this.clientOpenedDirectly && canGoBackInApp()) { goBackInApp('/'); return; }
    this.selectedConv = null;
    this.displayMessages = [];
    this.chatService.notifyConversationOpened(null);
  }

  /** Date label shown above the first message of each day (mobile _buildDateSeparator). */
  clientDaySeparator(index: number): string {
    const entries = this.conversationTimeline;
    const current = entries[index];
    if (!current || current.kind !== 'message') return '';
    const at = new Date(current.at || current.message.createdAtRaw);
    if (Number.isNaN(at.getTime())) return '';
    const previous = index > 0 ? entries[index - 1] : null;
    if (previous) {
      const before = new Date(previous.at);
      if (before.getFullYear() === at.getFullYear() && before.getMonth() === at.getMonth() && before.getDate() === at.getDate()) return '';
    }
    const days = this.daysAgo(at);
    if (days === 0) return this.ct('Today', "Aujourd'hui");
    if (days === 1) return this.ct('Yesterday', 'Hier');
    return new Intl.DateTimeFormat(this.fr ? 'fr-FR' : arLocaleOr('en-US'), at.getFullYear() === new Date().getFullYear()
      ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }).format(at);
  }

  /** Enter sends, Shift+Enter adds a line. */
  clientEnter(event: KeyboardEvent): void {
    if (event.shiftKey) return;
    event.preventDefault();
    this.sendMessage();
  }

  clientMessageTime(message: any): string {
    const date = message?.createdAtRaw ? new Date(message.createdAtRaw) : null;
    return date && !Number.isNaN(date.getTime()) ? `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}` : '';
  }

  clientDelivery(message: any): string {
    return message?.deliveryStatus === 'sending' ? this.ct('Sending', 'Envoi…')
      : message?.deliveryStatus === 'failed' ? this.ct('Failed', 'Échec') : (this.seenLabel(message) || this.ct('Sent', 'Envoyé'));
  }

  // --- Helpers for conversation preview / unread state used by sidebar template ---
  getLastMessageText(conv: Conversation): string {
    try {
      const msgs = conv.messages || [];
      if (msgs.length > 0) {
        msgs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        return this.localizedPreview(msgs[msgs.length - 1].content || '');
      }
      // fallback to server-provided lastMessage string
      return this.localizedPreview(conv.lastMessage || '');
    } catch (e) {
      console.error('getLastMessageText error', e);
      return conv.lastMessage || '';
    }
  }

  /** The server writes the preview of a voice message in English (« 🎤 Voice message »): shown in the page's language. */
  private localizedPreview(text: string): string {
    if (text === '🎤 Voice message') return `🎤 ${this.ct('Voice message', 'Message vocal')}`;
    if (text === '📎 Document') return `📎 ${this.ct('Document', 'Document')}`;
    return text;
  }

  isConversationUnread(conv: Conversation): boolean {
    try {
      const fromNotifications = (this.unreadCounts.get(conv.id) || 0) > 0;
      if (fromNotifications) return true;

      if (conv.unreadCount != null && conv.unreadCount > 0) return true;

      const msgs = conv.messages || [];
      if (msgs.length === 0) return false;
      msgs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      const last = msgs[msgs.length - 1];
      return !!(last && last.senderId && last.senderId !== this.currentUserId);
    } catch (e) {
      console.error('isConversationUnread error', e);
      return false;
    }
  }

  getConversationTimestamp(conv: Conversation): string {
    try {
      const msgs = conv.messages || [];
      if (msgs.length > 0) {
        msgs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        return this.formatChatTimestamp(msgs[msgs.length - 1].createdAt);
      }
      // fallback if server provided a timestamp-like field
      // try to use conv['timestamp'] if present
      return this.formatChatTimestamp(conv.lastMessageAt);
    } catch (e) {
      return '';
    }
  }

  stopVoiceRecording(): void {
    if (!this.mediaRecorder || !this.isRecording) return;
    this.mediaRecorder.stop();
    this.mediaRecorder.stream.getTracks().forEach(track => track.stop());
  }

  cancelVoiceRecording(): void {
    if (this.mediaRecorder && this.isRecording) {
      this.mediaRecorder.onstop = null;
      this.mediaRecorder.stop();
      this.mediaRecorder.stream.getTracks().forEach(track => track.stop());
    }
    this.cleanupRecording();
  }

  private cleanupRecording(): void {
    this.isRecording = false;
    this.mediaRecorder = null;
    this.recordedChunks = [];
    if (this.recordingTimer) {
      clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }
  }

  private uploadAttachment(file: File, type: 'VOICE' | 'DOCUMENT', durationSeconds?: number, content?: string): void {
    if (!this.selectedConv) return;

    if (file.size > this.maxAttachmentSize) {
      this.showAttachmentError(this.translate.instant('FILE_TOO_LARGE'));
      return;
    }

    const optimisticId = `tmp-${Date.now()}-${++this.optimisticMessageSeq}`;
    const objectUrl = URL.createObjectURL(file);
    if (type === 'VOICE') this.voiceObjectUrls.add(objectUrl);
    const optimisticMessage: ChatMessage = {
      id: optimisticId,
      uiKey: optimisticId,
      senderId: this.currentUserId,
      content: content || '',
      createdAt: new Date().toISOString(),
      conversationId: this.selectedConv.id,
      type,
      attachmentUrl: objectUrl,
      playbackUrl: type === 'VOICE' ? objectUrl : undefined,
      attachmentName: file.name,
      attachmentType: file.type,
      attachmentSize: file.size,
      durationSeconds,
      deliveryStatus: 'sending',
    };
    optimisticMessage.retry = () => this.dispatchAttachment(optimisticMessage, file, type, durationSeconds, content);
    this.displayMessages = [...this.displayMessages, this.mapMessageToUi(optimisticMessage, true)];
    this.scrollPending = true;
    this.dispatchAttachment(optimisticMessage, file, type, durationSeconds, content);
  }

  private dispatchAttachment(optimisticMessage: ChatMessage, file: File, type: 'VOICE' | 'DOCUMENT', durationSeconds?: number, content?: string): void {
    // Messages audit 2026-12-25 (G4): bound to the conversation of the file, not to the one open when it ends.
    const conversationId = optimisticMessage.conversationId;
    this.updateDisplayDeliveryStatus(optimisticMessage.id, 'sending');

    this.chatService
      .uploadAttachment(
        conversationId,
        this.currentUserId,
        type,
        file,
        durationSeconds,
        content
      )
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (savedMessage) => {
          const normalizedMessage: ChatMessage = {
            ...savedMessage,
            type: savedMessage.type || type,
            attachmentName: savedMessage.attachmentName || file.name,
            attachmentType: savedMessage.attachmentType || file.type,
            attachmentSize: savedMessage.attachmentSize || file.size,
            conversationId,
          };
          this.updateConversationPreview(normalizedMessage);
          if (this.selectedConv?.id === conversationId) {
            this.settleOptimisticMessage(optimisticMessage.id, normalizedMessage);
            this.scrollPending = true;
          }
          if (type !== 'VOICE' && !this.isImageAttachment(normalizedMessage) && optimisticMessage.attachmentUrl?.startsWith('blob:')) {
            URL.revokeObjectURL(optimisticMessage.attachmentUrl);
          }
        },
        error: (err) => {
          console.error('Attachment upload failed, status', err?.status);
          this.updateDisplayDeliveryStatus(optimisticMessage.id, 'failed');
          if (err?.status === 429 || err?.error?.code === 'CHAT_TOO_MANY_MESSAGES' || err?.error?.code === 'TEAM_MODULE_READ_ONLY') {
            this.showSendError(err);
            return;
          }
          const serverMessage = typeof err?.error === 'string'
            ? err.error
            : (err?.error?.error || err?.error?.message || err?.error?.detail);
          if (serverMessage) this.showAttachmentError(serverMessage);
        }
      });
  }

  private updateConversationPreview(msg: ChatMessage): void {
    const type = this.normalizeMessageType(msg.type);
    const preview = type === 'VOICE'
      ? '🎤 Voice message'
      : type === 'DOCUMENT'
        ? `📎 ${msg.attachmentName || 'Document'}`
        : (msg.content || '');

    this.updateLocalConversationLastMessage(preview, msg.conversationId);
  }

  private updateLocalConversationLastMessage(content: string, conversationId: string | undefined): void {
    if (!conversationId) return;

    const idx = this.conversations.findIndex(c => c.id === conversationId);
    if (idx !== -1) {
      const updated = {
        ...this.conversations[idx],
        lastMessage: content,
        lastMessageAt: new Date().toISOString(),
      };
      // The most recent conversation first.
      this.conversations = [updated, ...this.conversations.filter((_, index) => index !== idx)];
    }
  }

  // ── Modals navigation ─────────────────────────────────────────────────────
  openNewChatModal(): void {
    if (!this.canCreateChats) return;

    this.showNewChat = true;
    this.showCreateGroup = false;
    this.showSelectClient = false;
  }

  closeModals(): void {
    if (this.isSendingBroadcast) return;
    this.showNewChat = false;
    this.showSelectClient = false;
    this.showCreateGroup = false;
    this.showBroadcast = false;
    this._resetGroupForm();
    this._resetBroadcastForm();
    this.selectClientSearchTerm = '';
  }

  goToSelectClient(): void {
    this.showNewChat = false;
    this.showSelectClient = true;
    this.selectClientSearchTerm = '';
  }

  goToCreateGroup(): void {
    this.showNewChat = false;
    this.showCreateGroup = true;
    this._resetGroupForm();
  }

  backToNewChat(): void {
    if (this.isSendingBroadcast) return;
    this.showCreateGroup = false;
    this.showSelectClient = false;
    this.showBroadcast = false;
    this.showNewChat = true;
    this._resetGroupForm();
    this._resetBroadcastForm();
  }

  goToBroadcast(): void {
    this.showNewChat = false;
    this.showBroadcast = true;
    this._resetBroadcastForm();
  }

  startPrivateChat(client: Client): void {
    const existingConversation = this.findExistingPrivateConversation(client.id);

    if (existingConversation) {
      this.selectConversation(existingConversation);
      this.closeModals();
      return;
    }

    const request = { coachId: this.currentUserId, clientId: client.id };
    this.chatService.createConversation(request).pipe(
      takeUntil(this.destroy$),
      switchMap((conv: Conversation) => this.enrichConversation(conv))
    ).subscribe({
      next: (conv: Conversation) => {
        const existingAfterCreate = this.findExistingPrivateConversation(client.id);
        const conversationToOpen = existingAfterCreate || conv;

        if (!existingAfterCreate) {
          this.conversations = this.dedupeConversations([conv, ...this.conversations]);
          this.filteredConversationsCache = this.conversations;
        }

        this.selectConversation(conversationToOpen);
        this.closeModals();
      },
      error: (err) => console.error('Error creating conversation:', err)
    });
  }

  // ── Private Chat ──────────────────────────────────────────────────────────
  filteredSelectClients(): Client[] {
    const t = this.selectClientSearchTerm.trim().toLowerCase();
    if (!t) return this.allClients;
    return this.allClients.filter(c => c.name.toLowerCase().includes(t));
  }

  // ── Create Group ──────────────────────────────────────────────────────────
  filteredGroupClients(): Client[] {
    const t = this.groupSearchTerm.trim().toLowerCase();
    return t ? this.allClients.filter(c => c.name.toLowerCase().includes(t)) : this.allClients;
  }

  isClientSelected(id: string): boolean {
    return this.selectedClientIds.includes(id);
  }

  toggleClient(id: string): void {
    if (this.isClientSelected(id)) {
      this.selectedClientIds = this.selectedClientIds.filter(x => x !== id);
      this.groupSelectAll = false;
    } else {
      this.selectedClientIds = [...this.selectedClientIds, id];
      if (this.selectedClientIds.length === this.allClients.length) {
        this.groupSelectAll = true;
      }
    }
  }

  handleGroupSelectAll(): void {
    if (this.groupSelectAll) {
      this.selectedClientIds = [];
      this.groupSelectAll = false;
    } else {
      this.selectedClientIds = this.allClients.map(c => c.id);
      this.groupSelectAll = true;
    }
  }

  getClientFirstName(id: string): string {
    const client = this.allClients.find(c => c.id === id);
    return client ? client.name.split(' ')[0] : '';
  }

  /** Audit 2026-12-25 (15): a double click made two groups; a failure said nothing. */
  isCreatingGroup = false;
  groupError = '';

  createGroup(): void {
    if (this.isCreatingGroup || !this.groupName.trim() || this.selectedClientIds.length < 2) return;
    this.isCreatingGroup = true;
    this.groupError = '';

    this.chatService.createGroupConversation({
      name: this.groupName.trim(),
      memberIds: [this.currentUserId, ...this.selectedClientIds]
    }).pipe(takeUntil(this.destroy$), finalize(() => { this.isCreatingGroup = false; })).subscribe({
      next: (newConv) => {
        this.conversations = this.dedupeConversations([newConv, ...this.conversations]);
        this.filteredConversationsCache = this.conversations;
        this.wsService.subscribeToConversation(newConv.id);
        this.selectConversation(newConv);
        this.closeModals();
      },
      error: (err) => {
        console.error('Error creating group, status', err?.status);
        this.groupError = this.serverErrorText(err, 'CHAT_GROUP_CREATE_FAILED');
      }
    });
  }

  private _resetGroupForm(): void {
    if (this.isCreatingGroup) return;
    this.groupName       = '';
    this.groupSearchTerm = '';
    this.selectedClientIds = [];
    this.groupSelectAll  = false;
    this.groupError = '';
  }

  /**
   * The reason given by the server for a refusal when there is one (`message`), else the translated fallback.
   * A team refusal and a server error (5xx) always get the fallback (never a technical text).
   */
  private serverErrorText(err: any, fallbackKey: string): string {
    const status = Number(err?.status || 0);
    const code = String(err?.error?.code || '');
    if (code.startsWith('TEAM_')) return this.translate.instant('CHAT_TEAM_REFUSED');
    if (status === 0) return this.translate.instant('CHAT_NETWORK_ERROR');
    const message = typeof err?.error === 'string' ? err.error : (err?.error?.message || err?.error?.detail || err?.error?.error);
    if (status >= 400 && status < 500 && typeof message === 'string' && message.trim() && message.length < 300) return message.trim();
    return this.translate.instant(fallbackKey);
  }

  // ── Manage a group (the coach of the group): rename, add / remove a client, delete ──
  groupPanelOpen = false;
  groupRename = '';
  groupAddClientId = '';
  groupBusy = false;
  groupManageError = '';
  confirmGroupDelete = false;

  /** The coach who made the group manages it (an assistant of the team is refused by the server). */
  get canManageSelectedGroup(): boolean {
    const conv = this.selectedConv;
    return !!conv && conv.isGroup && this.canUseCoachTools && !this.embeddedMode
      && (!conv.coachId || conv.coachId === this.currentUserId);
  }

  /** The members of the group that can be removed: the clients, never the coach. */
  get removableGroupMembers(): Member[] {
    const coachId = this.selectedConv?.coachId || this.currentUserId;
    const resolved = new Map(this.selectedConvMembers.map(member => [member.id, member]));
    return (this.selectedConv?.memberIds || [])
      .filter(id => id && id !== coachId && id !== this.currentUserId)
      .map(id => resolved.get(id) || { id, name: this.allClients.find(c => c.id === id)?.name || '…', avatar: '' });
  }

  /** Clients that can be added: the coach's contacts not in the group yet. */
  get groupAddableClients(): Client[] {
    const members = new Set(this.selectedConv?.memberIds || []);
    return this.allClients.filter(client => !members.has(client.id));
  }

  openGroupPanel(): void {
    if (!this.canManageSelectedGroup) return;
    this.groupPanelOpen = true;
    this.groupRename = this.selectedConv?.name || '';
    this.groupAddClientId = '';
    this.groupManageError = '';
    this.confirmGroupDelete = false;
  }

  closeGroupPanel(): void {
    if (this.groupBusy) return;
    this.groupPanelOpen = false;
    this.confirmGroupDelete = false;
  }

  /** The group as the server returned it: the list, the header and the members follow. */
  private applyGroupUpdate(updated: Conversation | null | undefined): void {
    const current = this.selectedConv;
    if (!current) return;
    const merged = { ...current, ...(updated || {}), avatar: current.avatar, isGroup: true, messages: current.messages } as Conversation;
    this.conversations = this.conversations.map(conv => conv.id === merged.id ? { ...conv, name: merged.name, memberIds: merged.memberIds } as Conversation : conv);
    this.filteredConversationsCache = this.conversations;
    this.selectedConv = merged;
    if (merged.memberIds?.length) this.resolveGroupMembers(merged.memberIds);
  }

  saveGroupName(): void {
    const conv = this.selectedConv;
    const name = this.groupRename.trim();
    if (!conv || !name || name === conv.name || this.groupBusy) return;
    this.runGroupAction(this.chatService.renameGroup(conv.id, name), (updated) => this.applyGroupUpdate(updated ?? { ...conv, name }));
  }

  addGroupMember(): void {
    const conv = this.selectedConv;
    const clientId = this.groupAddClientId;
    if (!conv || !clientId || this.groupBusy) return;
    this.runGroupAction(this.chatService.addUserToConversation(conv, clientId), (updated) => {
      this.groupAddClientId = '';
      this.applyGroupUpdate(updated ?? { ...conv, memberIds: [...(conv.memberIds || []), clientId] });
    });
  }

  removeGroupMember(member: Member): void {
    const conv = this.selectedConv;
    if (!conv || !member?.id || this.groupBusy) return;
    this.runGroupAction(this.chatService.removeGroupMember(conv.id, member.id), (updated) =>
      this.applyGroupUpdate(updated ?? { ...conv, memberIds: (conv.memberIds || []).filter(id => id !== member.id) }));
  }

  /** First click asks to confirm; the second deletes (the group leaves the list of everyone). */
  deleteGroup(): void {
    const conv = this.selectedConv;
    if (!conv || this.groupBusy) return;
    if (!this.confirmGroupDelete) { this.confirmGroupDelete = true; return; }
    this.runGroupAction(this.chatService.deleteGroup(conv.id), () => {
      this.conversations = this.conversations.filter(item => item.id !== conv.id);
      this.filteredConversationsCache = this.conversations;
      MESSAGES_SNAPSHOT.delete(conv.id);
      this.groupPanelOpen = false;
      this.confirmGroupDelete = false;
      this.selectedConv = null;
      this.displayMessages = [];
      this.chatService.notifyConversationOpened(null);
      if (this.isMobile) this.showList = true;
    });
  }

  private runGroupAction<T>(request: Observable<T>, done: (result: T) => void): void {
    this.groupBusy = true;
    this.groupManageError = '';
    request.pipe(takeUntil(this.destroy$), finalize(() => { this.groupBusy = false; })).subscribe({
      next: (result) => done(result),
      error: (err) => {
        console.error('Group change failed, status', err?.status);
        this.groupManageError = this.serverErrorText(err, 'CHAT_GROUP_CHANGE_FAILED');
      }
    });
  }

  // ── Message to all clients ────────────────────────────────────────────────
  /** The coach's active clients (archived, paused and not-yet-joined ones never receive it). */
  get broadcastClients(): Client[] {
    return this.allClients.filter(c => c.active === true);
  }

  /** Every page of contacts read: the count of « all » is exact. */
  get broadcastAllCountKnown(): boolean {
    return this.allClientsComplete;
  }

  filteredBroadcastClients(): Client[] {
    const t = this.broadcastSearchTerm.trim().toLowerCase();
    return t ? this.broadcastClients.filter(c => c.name.toLowerCase().includes(t)) : this.broadcastClients;
  }

  get broadcastRecipientCount(): number {
    return this.broadcastPickClients ? this.broadcastSelectedIds.length : this.broadcastClients.length;
  }

  isBroadcastSelected(id: string): boolean {
    return this.broadcastSelectedIds.includes(id);
  }

  toggleBroadcastClient(id: string): void {
    this.broadcastSelectedIds = this.isBroadcastSelected(id)
      ? this.broadcastSelectedIds.filter(x => x !== id)
      : [...this.broadcastSelectedIds, id];
  }

  setBroadcastPickClients(pick: boolean): void {
    this.broadcastPickClients = pick;
    this.broadcastSearchTerm = '';
  }

  canSendBroadcast(): boolean {
    const text = this.broadcastText.trim();
    return !this.isSendingBroadcast
      && text.length > 0
      && this.broadcastText.length <= this.maxMessageLength
      && (this.broadcastPickClients ? this.broadcastSelectedIds.length > 0 : this.broadcastClients.length > 0);
  }

  /**
   * One sending = one requestId: a click again on « Send » after a network failure (same text, same people) reuses it,
   * so the server never sends twice; it gives back the result of the first sending.
   */
  private broadcastRequestId = '';
  private broadcastRequestKey = '';

  sendBroadcast(): void {
    if (!this.canSendBroadcast()) return;
    const content = this.broadcastText.trim();
    const clientIds = this.broadcastPickClients ? [...this.broadcastSelectedIds] : null;
    const key = JSON.stringify([content, clientIds]);
    if (key !== this.broadcastRequestKey || !this.broadcastRequestId) {
      this.broadcastRequestKey = key;
      this.broadcastRequestId = newRequestId();
    }
    this.dispatchBroadcast(content, clientIds, this.broadcastRequestId);
  }

  /** « Retry » after a sending with failures: only the clients it did not reach, as a new sending. */
  retryBroadcast(): void {
    const failed = this.broadcastResult?.failedClientIds || [];
    const content = this.broadcastText.trim();
    if (this.isSendingBroadcast || !failed.length || !content) return;
    this.broadcastRequestKey = '';
    this.dispatchBroadcast(content, [...failed], newRequestId());
  }

  get canRetryBroadcast(): boolean {
    return !!this.broadcastResult && this.broadcastResult.failed > 0 && !!this.broadcastResult.failedClientIds?.length;
  }

  private dispatchBroadcast(content: string, clientIds: string[] | null, requestId: string): void {
    this.isSendingBroadcast = true;
    this.broadcastError = '';
    this.chatService.broadcastToClients({ content, clientIds, requestId }).pipe(
      takeUntil(this.destroy$),
      finalize(() => { this.isSendingBroadcast = false; })
    ).subscribe({
      next: (result) => {
        // A retry adds to what the first sending reached.
        const previous = clientIds && this.broadcastResult ? this.broadcastResult : null;
        this.broadcastResult = previous ? {
          sent: previous.sent + (result?.sent || 0),
          skipped: previous.skipped + (result?.skipped || 0),
          failed: result?.failed || 0,
          failedClientIds: result?.failedClientIds || [],
        } : result;
        // The new private conversations (and the last message of the others) appear in the list.
        this.loadConversations().pipe(takeUntil(this.destroy$)).subscribe(() => this.enrichConversationsInBackground());
      },
      error: (err) => {
        this.broadcastError = err?.status === 429 || err?.error?.code === 'CHAT_TOO_MANY_MESSAGES'
          ? this.translate.instant('CHAT_TOO_MANY_MESSAGES')
          : this.translate.instant('BROADCAST_ERROR');
      }
    });
  }

  private _resetBroadcastForm(): void {
    this.broadcastText = '';
    this.broadcastPickClients = false;
    this.broadcastSearchTerm = '';
    this.broadcastSelectedIds = [];
    this.broadcastResult = null;
    this.broadcastError = '';
    this.broadcastRequestId = '';
    this.broadcastRequestKey = '';
  }

  private readonly autoMessagesLoading = new Set<string>();
  private autoMessagesRefreshTimer?: ReturnType<typeof setTimeout>;

  private scheduleAutoMessagesRefresh(conversationId: string): void {
    clearTimeout(this.autoMessagesRefreshTimer);
    this.autoMessagesRefreshTimer = setTimeout(() => this.loadAutoMessageSequences(conversationId), 1500);
  }

  /** One read at a time per conversation (opening a conversation could ask the same list twice). */
  private loadAutoMessageSequences(conversationId: string): void {
    if (this.autoMessagesLoading.has(conversationId)) return;
    this.autoMessagesLoading.add(conversationId);
    this.chatService
      .getAutoMessageSequences(conversationId, true)
      .pipe(takeUntil(this.destroy$), finalize(() => this.autoMessagesLoading.delete(conversationId)))
      .subscribe({
        next: (sequences) => {
          this.autoMessagesByConversation = {
            ...this.autoMessagesByConversation,
            [conversationId]: sequences || [],
          };
        },
        error: (err) => {
          console.error('Error loading auto message sequences:', err);
          this.autoMessagesByConversation = {
            ...this.autoMessagesByConversation,
            [conversationId]: [],
          };
        }
      });
  }

  /** Why the scheduled message was refused (the reason of the server, audit 2026-12-25). */
  autoSequenceError = '';

  /** The refusal of a scheduled message, in the page's language for the known codes. */
  private autoMessageErrorText(err: any, fallbackKey: string): string {
    const code = String(err?.error?.code || '');
    const known: Record<string, string> = {
      AUTO_MESSAGE_DATE_PAST: 'AUTO_MESSAGE_ERROR_DATE_PAST',
      AUTO_MESSAGE_CONVERSATION_CLOSED: 'AUTO_MESSAGE_ERROR_CONVERSATION_CLOSED',
    };
    if (known[code]) return this.translate.instant(known[code]);
    if (err?.status === 429 || code === 'CHAT_TOO_MANY_MESSAGES') return this.translate.instant('CHAT_TOO_MANY_MESSAGES');
    return this.serverErrorText(err, fallbackKey);
  }

  openAutoMessageModal(sequence?: AutoMessageSequence): void {
    if (!this.canUseCoachTools) return;
    if (sequence && this.isStoppedSequence(sequence)) return;
    if (!this.selectedConv) return;

    this.showManageAutoMessages = false;
    this.showAutoMessageModal = true;
    this.editingAutoMessage = sequence || null;
    this.resolveAutoSequenceClientTimeZone(sequence);
    this.startAutoSequenceValidationClock();

    if (sequence) {
      this.autoSequenceName = sequence.name;
      this.autoSequenceDate = sequence.date;
      this.autoSequenceTime = sequence.time;
      this.autoSequenceItems = this.getAutoSequenceItems(sequence).map((item) => ({ ...item }));
      this.autoSequenceItemTouched = this.autoSequenceItems.map(() => false);
      this.autoSequenceMessages = this.autoSequenceItems.map(item => item.content).filter(Boolean);
      this.autoMessageDraft = '';
      return;
    }

    this.resetAutoMessageForm();
  }

  closeAutoMessageModal(): void {
    this.showAutoMessageModal = false;
    this.editingAutoMessage = null;
    this.stopAutoSequenceValidationClock();
    this.resetAutoMessageForm();
  }

  openManageAutoMessages(): void {
    if (!this.canUseCoachTools) return;
    if (!this.selectedConv) return;
    this.showAutoMessageModal = false;
    this.showManageAutoMessages = true;
    this.autoMessageManageSearch = '';
  }

  closeManageAutoMessages(): void {
    this.showManageAutoMessages = false;
    this.autoMessageManageSearch = '';
  }

  addAutoSequenceMessage(): void {
    this.autoMessageDraftTouched = true;
    const message = this.autoMessageDraft.trim();
    if (!message || message.length > this.maxMessageLength || this.autoSequenceItems.length >= 3) return;

    this.autoSequenceItems = [...this.autoSequenceItems, { type: 'TEXT', content: message }];
    this.autoSequenceItemTouched = [...this.autoSequenceItemTouched, false];
    this.autoSequenceMessages = this.autoSequenceItems.map(item => item.content).filter(Boolean);
    this.autoMessageDraft = '';
    this.autoMessageDraftTouched = false;
  }

  removeAutoSequenceMessage(index: number): void {
    this.autoSequenceItems = this.autoSequenceItems.filter((_, i) => i !== index);
    this.autoSequenceItemTouched = this.autoSequenceItemTouched.filter((_, i) => i !== index);
    this.autoSequenceMessages = this.autoSequenceItems.map(item => item.content).filter(Boolean);
  }

  onAutoSequenceTextChanged(): void {
    this.autoSequenceMessages = this.autoSequenceItems.map(item => item.content).filter(Boolean);
  }

  deleteAutoMessageSequence(sequence: AutoMessageSequence, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();

    if (!this.selectedConv) return;

    const conversationId = this.selectedConv.id;
    // Removed at once; put back if the server refuses.
    const before = this.autoMessagesByConversation[conversationId] || [];
    this.autoMessagesByConversation = {
      ...this.autoMessagesByConversation,
      [conversationId]: before.filter(item => item.id !== sequence.id),
    };
    this.chatService
      .deleteAutoMessageSequence(sequence.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        error: (err) => {
          console.error('Error deleting auto message sequence, status', err?.status);
          this.autoMessagesByConversation = { ...this.autoMessagesByConversation, [conversationId]: before };
          this.autoSequenceError = this.autoMessageErrorText(err, 'AUTO_MESSAGE_DELETE_FAILED');
        }
      });
  }

  onAutoAttachmentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';

    if (!file || this.autoSequenceItems.length >= 3) return;

    if (!this.isAcceptedDocument(file)) {
      this.showAttachmentError(this.translate.instant('CHAT_FILE_FORMAT_NOT_ACCEPTED'));
      return;
    }
    if (file.size > this.maxAttachmentSize) {
      this.showAttachmentError(this.translate.instant('FILE_TOO_LARGE'));
      return;
    }

    this.attachmentError = '';
    this.uploadAutoAttachment(file);
  }

  private uploadAutoAttachment(file: File): void {
    if (this.autoSequenceItems.length >= 3) return;

    this.isUploadingAutoAttachment = true;
    this.chatService
      .uploadAutoMessageAttachment(file)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (item) => {
          this.isUploadingAutoAttachment = false;
          this.autoSequenceItems = [...this.autoSequenceItems, item];
          this.autoSequenceItemTouched = [...this.autoSequenceItemTouched, false];
          this.autoSequenceMessages = this.autoSequenceItems.map(sequenceItem => sequenceItem.content).filter(Boolean);
        },
        error: (err) => {
          this.isUploadingAutoAttachment = false;
          console.error('Auto message attachment upload failed, status', err?.status);
          this.showAttachmentError(this.autoMessageErrorText(err, 'AUTO_MESSAGE_FILE_FAILED'));
        }
      });
  }

  saveAutoMessageSequence(): void {
    this.autoSequenceSubmitted = true;
    this.autoSequenceNameTouched = true;
    this.autoSequenceDateTouched = true;
    this.autoSequenceTimeTouched = true;
    this.autoSequenceItemTouched = this.autoSequenceItems.map(() => true);

    if (!this.selectedConv || !this.canSaveAutoSequence() || this.isSavingAutoSequence) return;

    this.isSavingAutoSequence = true;
    this.autoSequenceError = '';
    const conversationId = this.selectedConv.id;
    const request: AutoMessageSequenceRequest = {
      conversationId,
      name: this.autoSequenceName.trim(),
      date: this.autoSequenceDate,
      time: this.autoSequenceTime,
      timeZone: this.autoSequenceTimeZone,
      messages: this.autoSequenceItems.map(item => item.content).filter(Boolean),
      items: [...this.autoSequenceItems],
    };

    const save$ = this.editingAutoMessage
      ? this.chatService.updateAutoMessageSequence(this.editingAutoMessage.id, request)
      : this.chatService.createAutoMessageSequence(request);

    save$
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (saved) => {
          this.isSavingAutoSequence = false;
          this.closeAutoMessageModal();
          // The saved sequence comes back from the server: shown at once, no second request.
          if (saved?.id) {
            const current = this.autoMessagesByConversation[conversationId] || [];
            const exists = current.some(item => item.id === saved.id);
            this.autoMessagesByConversation = {
              ...this.autoMessagesByConversation,
              [conversationId]: exists ? current.map(item => (item.id === saved.id ? saved : item)) : [...current, saved],
            };
          } else {
            this.loadAutoMessageSequences(conversationId);
          }
        },
        error: (err) => {
          this.isSavingAutoSequence = false;
          console.error('Error saving auto message sequence, status', err?.status);
          this.autoSequenceError = this.autoMessageErrorText(err, 'AUTO_MESSAGE_SAVE_FAILED');
        }
      });
  }

  canSaveAutoSequence(): boolean {
    return !!(
      this.selectedConv &&
      !this.isSavingAutoSequence &&
      !this.getAutoSequenceNameError() &&
      !this.getAutoSequenceDateError() &&
      !this.getAutoSequenceTimeError() &&
      !this.getAutoSequenceItemsError() &&
      this.autoSequenceItems.length >= 1 &&
      this.autoSequenceItems.length <= 3
    );
  }

  getAutoSequenceNameError(): string {
    return this.autoSequenceName.trim() ? '' : 'Sequence name is required.';
  }

  getAutoSequenceDateError(): string {
    if (!this.autoSequenceDate) return 'Date is required.';
    const today = this.getNowInClientTimeZone().date;
    return this.autoSequenceDate < today ? 'Date cannot be in the past.' : '';
  }

  getAutoSequenceTimeError(): string {
    if (!this.autoSequenceTime) return 'Time is required.';
    if (!this.autoSequenceDate || this.getAutoSequenceDateError()) return '';
    const now = this.getNowInClientTimeZone();
    const selected = `${this.autoSequenceDate}T${this.autoSequenceTime}`;
    const current = `${now.date}T${now.time}`;
    return selected <= current ? 'Choose a future date and time.' : '';
  }

  getAutoSequenceItemsError(): string {
    if (this.autoSequenceItems.length < 1) return 'Add at least 1 message.';
    if (this.autoSequenceItems.length > 3) return 'A sequence can contain up to 3 messages.';
    for (const item of this.autoSequenceItems) {
      if (item.type === 'TEXT') {
        const content = item.content ?? '';
        if (!content.trim()) return 'Message cannot be empty.';
        if (content.trim().length > this.maxMessageLength) return 'Message cannot exceed 5000 characters.';
      }
      if (item.attachmentSize != null && item.attachmentSize > this.maxAttachmentSize) {
        return 'File is too large. Maximum size is 20 MB.';
      }
    }
    return '';
  }

  getAutoSequenceItemError(index: number): string {
    const item = this.autoSequenceItems[index];
    if (!item || item.type !== 'TEXT') return '';
    const content = item.content ?? '';
    if (!content.trim()) return 'Message cannot be empty.';
    if (content.trim().length > this.maxMessageLength) return 'Message cannot exceed 5000 characters.';
    return '';
  }

  getAutoMessageDraftError(): string {
    if (!this.autoMessageDraftTouched) return '';
    if (!this.autoMessageDraft.trim()) return 'Message cannot be empty.';
    if (this.autoMessageDraft.trim().length > this.maxMessageLength) return 'Message cannot exceed 5000 characters.';
    return '';
  }

  getAutoSequenceMinDate(): string {
    return this.getNowInClientTimeZone().date;
  }

  private startAutoSequenceValidationClock(): void {
    this.stopAutoSequenceValidationClock();
    // Keep the button/error state correct even when the form stays open while
    // the selected client-local time crosses into the past. setInterval runs
    // inside Angular's zone, so each tick triggers change detection.
    this.autoSequenceValidationTimer = setInterval(() => {
      if (!this.showAutoMessageModal) {
        this.stopAutoSequenceValidationClock();
        return;
      }
      // No mutation is required: the template calls the validation getters.
      // Touch the time field once the selected instant becomes invalid so the
      // required exact error is shown directly under Time.
      if (this.autoSequenceDate && this.autoSequenceTime && this.getAutoSequenceTimeError()) {
        this.autoSequenceTimeTouched = true;
      }
    }, 15_000);
  }

  private stopAutoSequenceValidationClock(): void {
    if (this.autoSequenceValidationTimer) {
      clearInterval(this.autoSequenceValidationTimer);
      this.autoSequenceValidationTimer = null;
    }
  }

  private getNowInClientTimeZone(): { date: string; time: string } {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.autoSequenceTimeZone || 'Africa/Tunis',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });
    const parts = formatter.formatToParts(now).reduce((acc: Record<string, string>, part) => {
      if (part.type !== 'literal') acc[part.type] = part.value;
      return acc;
    }, {});
    return {
      date: `${parts['year']}-${parts['month']}-${parts['day']}`,
      time: `${parts['hour']}:${parts['minute']}`
    };
  }

  /**
   * Time zone of the date and time typed for a scheduled message (audit 2026-11-30).
   * A message being edited keeps the zone it was saved with: the browser's zone used to replace it, so a message made
   * on the phone (Tunis) for 09:00 and saved unchanged from a computer set to Paris in summer went out at 08:00.
   * A new one uses the client's zone when known, else Tunis (as the phone app and the server), never the browser's.
   */
  private resolveAutoSequenceClientTimeZone(sequence?: AutoMessageSequence): void {
    if (sequence?.timeZone && this.isValidTimeZone(sequence.timeZone)) {
      this.autoSequenceTimeZone = sequence.timeZone;
      return;
    }
    this.autoSequenceTimeZone = 'Africa/Tunis';
    const clientId = this.selectedConv?.clientId;
    const conversationId = this.selectedConv?.id;
    if (!clientId) return;
    this.userService.getUserById(clientId, true, true).pipe(take(1)).subscribe({
      next: (user: any) => {
        const candidate = user?.timeZone || user?.timezone || user?.zoneId || user?.zone;
        // Only for the form still open on the same conversation (the answer may come after it was closed).
        if (!this.showAutoMessageModal || this.selectedConv?.id !== conversationId) return;
        if (candidate && this.isValidTimeZone(candidate)) this.autoSequenceTimeZone = candidate;
      },
      error: () => { /* Tunis stays */ }
    });
  }

  private isValidTimeZone(zone: string): boolean {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(new Date());
      return true;
    } catch {
      return false;
    }
  }

  getAutoSequenceItems(sequence: AutoMessageSequence): AutoMessageItemDto[] {
    if (sequence.items?.length) {
      return sequence.items;
    }
    return (sequence.messages || []).map((message) => ({ type: 'TEXT', content: message }));
  }

  formatAutoSequenceSchedule(sequence: AutoMessageSequence): string {
    const date = sequence.date ? new Date(`${sequence.date}T00:00:00`) : null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let label = sequence.date;
    if (date && !isNaN(date.getTime())) {
      const diffDays = Math.round((date.getTime() - today.getTime()) / 86400000);
      if (diffDays === 0) label = 'Today';
      else if (diffDays === 1) label = 'Tomorrow';
      else label = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    }

    return `${label} - ${sequence.time}`;
  }

  formatAutoSequenceStatus(sequence: AutoMessageSequence): string {
    if (this.isStoppedSequence(sequence)) return this.stoppedSequenceLabel(sequence);
    const value = sequence.status || 'ACTIVE';
    return value.charAt(0) + value.slice(1).toLowerCase();
  }

  private getTimelineTime(value?: string): number {
    if (!value) return 0;
    const numericValue = Number(value);
    const time = !Number.isNaN(numericValue) && /^\d+(\.\d+)?$/.test(String(value))
      ? (numericValue < 1_000_000_000_000 ? numericValue * 1000 : numericValue)
      : new Date(value).getTime();
    return Number.isNaN(time) ? 0 : time;
  }

  private resetAutoMessageForm(): void {
    this.autoSequenceName = '';
    this.autoSequenceDate = '';
    this.autoSequenceTime = '05:00';
    this.autoMessageDraft = '';
    this.autoSequenceMessages = [];
    this.autoSequenceItems = [];
    this.autoSequenceItemTouched = [];
    this.isUploadingAutoAttachment = false;
    this.isSavingAutoSequence = false;
    this.autoSequenceSubmitted = false;
    this.autoSequenceNameTouched = false;
    this.autoSequenceDateTouched = false;
    this.autoSequenceTimeTouched = false;
    this.autoMessageDraftTouched = false;
    this.autoSequenceError = '';
  }

  // ── Pictures of the scheduled messages ────────────────────────────────────
  /**
   * Audit 2026-12-25: the picture of a scheduled message was an <img> on the stable link of the server, which needs
   * the person's token: it always showed broken. The file is read with the token, shown from the browser's memory.
   */
  private readonly scheduledThumbs = new Map<string, string>();
  private readonly scheduledThumbsLoading = new Set<string>();
  private readonly scheduledThumbsFailed = new Set<string>();

  scheduledThumb(item: AutoMessageItemDto): string {
    const link = item?.attachmentUrl || '';
    if (!link) return '';
    if (link.startsWith('blob:') || link.startsWith('data:')) return link;
    const known = this.scheduledThumbs.get(link);
    if (known) return known;
    if (!this.scheduledThumbsLoading.has(link) && !this.scheduledThumbsFailed.has(link)) {
      this.scheduledThumbsLoading.add(link);
      this.chatService.getStoredFileBlob(link).pipe(takeUntil(this.destroy$)).subscribe({
        next: (blob) => {
          this.scheduledThumbsLoading.delete(link);
          if (!blob || !blob.size) { this.scheduledThumbsFailed.add(link); return; }
          const url = URL.createObjectURL(blob);
          this.imageObjectUrls.add(url);
          this.scheduledThumbs.set(link, url);
        },
        error: () => {
          this.scheduledThumbsLoading.delete(link);
          this.scheduledThumbsFailed.add(link);
        }
      });
    }
    return '';
  }

  scheduledThumbFailed(item: AutoMessageItemDto): boolean {
    return !!item?.attachmentUrl && this.scheduledThumbsFailed.has(item.attachmentUrl);
  }

  openImagePreview(msg: any, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (!msg || !this.isImageAttachment(msg)) return;

    const open = (url: string) => {
      this.previewImageUrl = url;
      this.previewImageName = msg.attachmentName || 'Image';
    };

    if (msg.imageUrl) {
      open(msg.imageUrl);
      return;
    }

    if (msg.id && !msg.id.startsWith('tmp-')) {
      this.chatService.getMessageAttachmentBlob(msg.id)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (blob) => {
            const objectUrl = URL.createObjectURL(blob);
            this.displayMessages = this.displayMessages.map((item: any) =>
              item.id === msg.id ? { ...item, imageUrl: objectUrl } : item
            );
            open(objectUrl);
          },
          error: (error) => console.error('Image preview could not be opened:', error)
        });
      return;
    }

    if (msg.attachmentUrl?.startsWith('blob:')) open(msg.attachmentUrl);
  }

  closeImagePreview(): void {
    this.previewImageUrl = '';
    this.previewImageName = '';
  }

  downloadDocument(msg: any, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();

    const attachmentUrl = msg?.attachmentUrl || '';
    if (!attachmentUrl) {
      console.error('Document download failed: missing attachmentUrl', msg);
      return;
    }

    const fileName = msg?.attachmentName || this.extractFileNameFromUrl(attachmentUrl) || 'document';

    this.chatService.downloadAttachment(attachmentUrl, fileName).subscribe({
      next: (blob) => {
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(blobUrl);
      },
      error: (err) => {
        console.error('Document download failed:', err);

        // Messages audit 2026-12-25 (G2): the link of a message is never opened as is (it could name another site,
        // made to look like YoCoach). The file opens through the server only, or the person is told it failed.
        this.showAttachmentError(this.translate.instant('CHAT_DOCUMENT_OPEN_FAILED'));
      }
    });
  }

  private extractFileNameFromUrl(url: string): string {
    if (!url) return '';
    const cleanUrl = url.split('?')[0];
    const parts = cleanUrl.split('/').filter(Boolean);
    return decodeURIComponent(parts[parts.length - 1] || 'document');
  }
}
