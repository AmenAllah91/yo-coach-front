import {CommonModule, NgClass} from '@angular/common';
import {
  AfterViewInit, ApplicationRef,
  ChangeDetectorRef,
  Component, ComponentFactoryResolver, ComponentRef,
  ElementRef, EmbeddedViewRef, EventEmitter, Injector,
  Input, OnDestroy, OnInit, Output,
  inject,
} from '@angular/core';
import {Router, RouterLink} from '@angular/router';
import {TranslateModule, TranslateService} from '@ngx-translate/core';
import {NgbDropdown, NgbDropdownItem, NgbDropdownMenu, NgbDropdownToggle} from '@ng-bootstrap/ng-bootstrap';
import {FormsModule} from '@angular/forms';
import {FeatherModule} from 'angular-feather';
import {InConfiguration, LanguageService} from '../../core';
import {AuthService} from "@config/auth.service";
import {Conversation} from "../../../components/chat/models/conversation";
import {ChatMessage} from "../../../components/chat/models/chat-message";
import {Notification} from "../../../models/notification";
import {ChatPanelComponent} from "../../../components/chat/chat-panel/chat-panel.component";
import {WebsocketService} from "../../../service/websocket.service";
import {CheckinInboxService} from "../../../service/checkin-inbox.service";
import {ChatWebsocketService} from "../../../service/chat-websocket.service";
import {NotificationService} from "../../../service/notification.service";
import {CoachSettingsService} from "../../../service/coach-settings.service";
import {ChatService} from "../../../service/chat.service";
import {getTimeAgo} from "../../../models/notification";
import {Observable, Subject, timer} from "rxjs";
import {takeUntil} from "rxjs/operators";
import {ThemeMode, ThemeModeService} from "../../../core/service/theme-mode.service";
import {CoachSubscriptionStateService} from "../../../service/coach-subscription-state.service";
import {formatMoney} from "../../../service/referral.service";
import { currentLang, isRtlLang } from '@shared/i18n/app-lang';
import { TeamSpaceService } from '../../../service/team-space.service';
import { arabicNotificationMessage, arabicNotificationTitle } from '@shared/i18n/notification-ar';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { SupportService } from 'app/service/support.service';
import { SupportChatService, isSupportLink } from 'app/service/support-chat.service';
import { AppFeedbackService } from 'app/service/app-feedback.service';
import { clientLinkTarget, programNotificationTarget } from './program-notification-target';
import { notificationTargetSpace, shownInSpace, unreadBySpace, withoutTeamOwner } from 'app/service/team-notifications';
import { YoMateService } from 'app/service/yomate.service';
import { ShowMeService } from 'app/components/show-me/show-me.service';
import { YoMateMarkComponent } from 'app/components/yomate/yomate-mark.component';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss'],
  standalone: true,
  imports: [
    FeatherModule,
    FormsModule,
    NgbDropdown,
    NgbDropdownToggle,
    NgbDropdownMenu,
    NgbDropdownItem,
    NgClass,
    RouterLink,
    TranslateModule,
    CommonModule,
    YoMateMarkComponent
  ],
  providers: []
})
export class HeaderComponent implements OnInit, OnDestroy, AfterViewInit {
  public config!: InConfiguration;
  flagvalue: string | string[] | undefined = "assets/images/flags/french.jpg";
  countryName: string | string[] = [];
  langStoreValue?: string;
  defaultFlag?: string;
  userId = sessionStorage.getItem('userId');
  urlPhoto: string;
  gender: string;
  @Output() toggleSideBar = new EventEmitter<void>();
  @Output() sidebarToggle = new EventEmitter<void>();
  @Input() sidebarOpen = true;

  constructor(
    private cdRef: ChangeDetectorRef,
    public elementRef: ElementRef,
    protected authService: AuthService,
    public languageService: LanguageService,
    private translate: TranslateService,
    private chatwsService: ChatWebsocketService,
    private componentFactoryResolver: ComponentFactoryResolver,
    private injector: Injector,
    private appRef: ApplicationRef,
    private webSocketService: WebsocketService,
    private notificationService: NotificationService,
    private router: Router,
    private chatService: ChatService,
    private coachSettingsService: CoachSettingsService,
    public themeMode: ThemeModeService,
    private subscriptionState: CoachSubscriptionStateService,
    public teamSpace: TeamSpaceService,
  ) {
const lang = localStorage.getItem('lang') || 'fr';
this.translate.use(lang);}

  ngAfterViewInit(): void {
    this.cdRef.detectChanges();
  }

  showErrorModal = false;
  errorMessage = '';
  showSucessModal=false;
  chatPanelOpen = false;
  private chatPanelRef: ComponentRef<ChatPanelComponent> | null = null;
  conversations: Conversation[] = [];
  unreadConversations = 0;
  notificationsMessages: Notification[] =[];
  notifications: Notification[] = [];
  /**
   * Settings › Notifications (2026-12-09): the switches only stop the alerts (the browser pop-ups here). The bell and the
   * message badges always show what arrived: a coach who wants a quiet phone still sees his unread messages.
   */
  notificationsEnabled = true;
  private notificationPreferences: any = null;
  /** Coach account: the « ? » help button is theirs (support and feedback). */
  isCoach = false;
  /** AFF-22: referral credit of the coach shown in the header ("" when none). */
  referralCredit = '';
  private readonly destroy$ = new Subject<void>();



  handleErrorModalClose() {
    this.showErrorModal = false;
    this.errorMessage = '';
  }

  readonly themeOptions: { mode: ThemeMode; icon: string; label: string }[] = [
    { mode: 'light', icon: 'sun', label: 'THEME_LIGHT' },
    { mode: 'dark', icon: 'moon', label: 'THEME_DARK' },
  ];

  listLang = [
    { text: 'English', flag: 'assets/images/flags/us.jpg', lang: 'en' },
    { text: 'Français', flag: 'assets/images/flags/french.jpg', lang: 'fr' },
    { text: 'العربية', flag: 'assets/images/flags/arabic.svg', lang: 'ar' },
  ];



  /** Feature switches (2026-12-11): the referral credit leaves the header while the referral is turned off. */
  private readonly featureSwitches = inject(FeatureSwitchService);

  /** « ? » (2026-12-20): the same two windows as the account menu at the bottom of the side menu. */
  private readonly support = inject(SupportService);
  /** « Support YoCoach » (2027-01-02): the team's answers not read yet (a count on the « ? »). */
  readonly supportChat = inject(SupportChatService);
  private readonly appFeedback = inject(AppFeedbackService);
  /** 2026-12-27: Fenko opens from its round in the top bar (it used to float bottom right, over the pages). */
  readonly fenko = inject(YoMateService);

  /** Audit 2026-12-28: the Fenko round follows the chat's rule (main layout): no team space, the switch on. */
  get fenkoSwitchedOn(): boolean {
    return !this.teamSpace.isTeamSpace() && this.featureSwitches.isOn('ai.yomate');
  }

  toggleFenko(): void {
    this.fenko.open.set(!this.fenko.open());
  }

  /** « Montre-moi » (2026-12-28): the free guides of the site, top right. */
  private readonly showMe = inject(ShowMeService);

  openGuides(): void {
    void this.showMe.openPanel();
  }

  openSupport(): void {
    this.chatPanelRef?.instance.close();
    this.support.open();
  }

  openFeedback(): void {
    this.appFeedback.open();
  }

  get referralOn(): boolean {
    return this.featureSwitches.loaded() && this.featureSwitches.isOn('feature.referral');
  }

  ngOnInit() {
    this.authService.extractRoles().then((roles) => {
      this.isCoach = roles.includes('ROLE_COACH');
      if (!this.isCoach) return;
      this.subscriptionState.states$
        .pipe(takeUntil(this.destroy$))
        .subscribe((state) => {
          const amount = Number(state?.referralCreditAvailable ?? 0);
          this.referralCredit = amount > 0 ? formatMoney(amount, state?.referralCreditCurrency ?? 'TND') : '';
        });
      this.coachSettingsService.configChanges$
        .pipe(takeUntil(this.destroy$))
        .subscribe((config) => this.applyNotificationSetting(config.notifications));
      this.coachSettingsService.loadConfig(true).subscribe({
        error: () => this.applyNotificationSetting({ enabled: true }),
      });
    });

    const savedLang = localStorage.getItem('lang')?localStorage.getItem('lang'):'fr';
    const langItem = this.listLang.find(item => item.lang===savedLang) ?? this.listLang[1];
    this.setLanguage(langItem.text,langItem.lang,langItem.flag)
    this.langStoreValue = localStorage.getItem('lang') as string;
    const val = this.listLang.filter((x) => x.lang === this.langStoreValue);
    this.countryName = val.map((element) => element.text);
    if (val.length === 0) {
      if (this.flagvalue === undefined) {
        this.defaultFlag = 'assets/images/flags/french.jpg';
      }
    } else {
      this.flagvalue = val.map((element) => element.flag);
    }
    this.getMessagesNotifs();
    timer(5000, 5000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.getMessagesNotifs());
    this.webSocketService.notification$.pipe(takeUntil(this.destroy$)).subscribe((data) => {
      // A check-in sent: the menu badge and the dashboard follow at once (even with this notification type hidden).
      if (data?.notificationType === 'CHECK_IN_SUBMITTED' && this.isCoach) {
        this.injector.get(CheckinInboxService).checkInSubmitted();
      }
      if (!data) return;

      setTimeout(() => {
        const notif = new Notification(data);
        this.notifications = [notif, ...this.notifications.filter(item => item.id !== notif.id)];
        if (this.notificationTypeEnabled(notif.notificationType)
            && typeof window.Notification !== 'undefined' && window.Notification.permission === 'granted') {
          const browserNotification = new window.Notification(this.notificationTitle(notif) || 'YoCoach', {
            body: this.notificationMessage(notif) || '',
          });
          browserNotification.onclick = () => {
            window.focus();
            // 2026-12-25: opened like a click in the list (a meal plan on Nutrition, an overdue day on that day).
            this.openNotification(notif);
            browserNotification.close();
          };
        }
        if (notif.notificationType === 'PUSH_NOTIF_MESSAGE') {
          this.chatService.requestConversationRefresh(notif.entityId);
          if (this.readIfShown(notif)) return;
        }

        this.syncMessageNotifications();

        this.cdRef.detectChanges();
      }, 0);
    });

    this.chatwsService.messages$.pipe(takeUntil(this.destroy$)).subscribe((msg: ChatMessage) => {
      if (!msg) return;
      const conv = this.conversations.find(c => c.id === msg.conversationId);
      if (conv) {
        // update last message preview
        conv.lastMessage = msg.content;
        // update timestamp if present on message
        try { (conv as any).timestamp = msg.createdAt || (conv as any).timestamp; } catch {}
        // if the incoming message was sent by someone else, increment unreadCount
        const currentUserId = sessionStorage.getItem('userId');
        if (msg.senderId && msg.senderId !== currentUserId) {
          conv.unreadCount = (conv.unreadCount || 0) + 1;
        }
      }
      this.getMessagesNotifs();
    });

    this.chatService.conversationOpened$
      .pipe(takeUntil(this.destroy$))
      .subscribe(conversationId => {
        if (conversationId) this.markConversationNotificationsRead(conversationId);
      });

    this.chatService.panelClient$
      .pipe(takeUntil(this.destroy$))
      .subscribe(clientId => this.openClientConversation(clientId));

  }

  /**
   * Language picked in the menu. Going to or from Arabic reloads the page: the date pipes (LOCALE_ID) and the
   * Material components read the direction once, when the app starts.
   */
  chooseLanguage(item: { text: string; lang: string; flag: string }): void {
    const wasRtl = isRtlLang(this.langStoreValue);
    this.setLanguage(item.text, item.lang, item.flag);
    if (wasRtl !== isRtlLang(item.lang)) window.location.reload();
  }

  setLanguage(text: string, lang: string, flag: string) {
    this.countryName = text;
    this.flagvalue = flag;
    this.langStoreValue = lang;
    this.languageService.setLanguage(lang);
    this.translate.use(lang);
    localStorage.setItem('lang', lang);
} logout() {
    this.authService.logout();
  }

  isActive: boolean = false;
  adminPin: string;
  userName: string="";

  toggleRightSidebar(){
    this.toggleSideBar.emit();
  }

  toggleSidebar() {
    this.sidebarToggle.emit();
  }

  onImageError(event: Event): void {
    const imgElement = event.target as HTMLImageElement;
    if(!this.gender || this.gender == 'HOMME')
      imgElement.style.display = 'none';
    else
      imgElement.style.display = 'none';
  }

  /**
   * Audit 2026-12-25 (n° 25): a new message is read at once only when its conversation is the one shown right now.
   * Before, any message arriving while the header panel was open was marked read, the other clients' ones too (even
   * with the panel on the list): their unread badge disappeared.
   */
  readIfShown(notif: Notification): boolean {
    if (!notif?.id || !this.chatService.isConversationShown(notif.entityId as string)) return false;
    this.webSocketService.markNotificationsAsSeen([notif.id]);
    notif.seen = true;
    this.syncMessageNotifications();
    return true;
  }

  clearUnreadNotificationsMessages() {
    const ids = this.notificationsMessages
      .filter(n => !n.seen)
      .map(n => n.id);

    if (ids.length === 0) return;
    this.notificationService.markNotificationsAsSeen(ids).subscribe();
    this.notifications.forEach(n => {
      if (ids.includes(n.id)) n.seen = true;
    });
    this.syncMessageNotifications();
  }

  openConversationList() {
    if (this.chatPanelOpen) {
      return;
    }
    // The support window sits at the same place (bottom right): one at a time.
    this.support.close();
    this.openChatPanel();
  }

  getMessagesNotifs() {
    this.notificationService.getMessagesNotifs(this.userId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
      next: (notifications) => {
      const converted = notifications
        .map(n => new Notification(n));
      this.notifications = converted.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      this.notificationsMessages = converted.filter(
        notif => notif.notificationType === 'PUSH_NOTIF_MESSAGE' && this.inThisSpace(notif)
      );
      const notifsMessagesNbr=this.notificationsMessages.filter((notif)=>  notif!=null && notif.seen==false).length;
      this.unreadConversations = notifsMessagesNbr;
      // Audit 2026-12-25 (n° 25): only while it is shown (not behind the list, not in a tab left in the background).
      const activeConversationId = this.chatService.getActiveConversationId();
      if (activeConversationId && this.chatService.isConversationShown(activeConversationId)) {
        this.markConversationNotificationsRead(activeConversationId);
      }
      },
      error: err => console.warn('Notification synchronization unavailable:', err?.status || err)
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private syncMessageNotifications(): void {
    this.notificationsMessages = this.notifications
      .filter(item => item.notificationType === 'PUSH_NOTIF_MESSAGE' && this.inThisSpace(item));
    this.unreadConversations = this.notificationsMessages
      .filter(item => !item.seen).length;
  }

  private applyNotificationSetting(preferences: any): void {
    this.notificationPreferences = preferences || { enabled: true };
    this.notificationsEnabled = this.notificationPreferences.enabled !== false;
    this.cdRef.detectChanges();
  }

  /** A browser pop-up for this notification (the bell and the badges show it in any case). */
  private notificationTypeEnabled(type: string): boolean {
    if (!this.notificationsEnabled) return false;
    const keyByType: Record<string, string> = {
      WORKOUT_COMPLETED: 'workoutCompleted',
      BODY_MEASUREMENTS_UPDATED: 'measurementAdded',
      PROGRESS_ADDED: 'progressPictureAdded',
      PUSH_NOTIF_MESSAGE: 'messageReceived',
      CHECK_IN_SUBMITTED: 'checkInSubmitted',
      PROGRAM_ENDING_SOON: 'programEndingSoon',
    };
    const preferenceKey = keyByType[type];
    return !preferenceKey || this.notificationPreferences?.[preferenceKey] !== false;
  }

  private markConversationNotificationsRead(conversationId: string): void {
    const relatedIds = this.notifications
      .filter(item =>
        !item.seen &&
        item.notificationType === 'PUSH_NOTIF_MESSAGE' &&
        item.entityId === conversationId &&
        !!item.id
      )
      .map(item => item.id as string);

    if (!relatedIds.length) return;

    this.notificationService.markNotificationsAsSeen(relatedIds)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.notifications.forEach(item => {
            if (item.id && relatedIds.includes(item.id)) item.seen = true;
          });
          this.syncMessageNotifications();
          this.cdRef.detectChanges();
        },
        error: err => console.error('Failed to mark conversation notifications as read:', err)
      });
  }

  get unreadNotifications(): Notification[] {
    return this.spaceNotifications.filter(item => !item.seen);
  }

  /**
   * Équipe 2026-12-29 (audit 10): the notifications of the space open in this tab (team-notifications.ts). Before, the
   * bell mixed those of every team.
   */
  get spaceNotifications(): Notification[] {
    return this.notifications.filter(item => this.inThisSpace(item));
  }

  private inThisSpace(item: Notification): boolean {
    return shownInSpace(item.redirectUrl, this.teamSpace.ownerId(), this.teamSpace.me());
  }

  /** The unread notifications of another space, for its line in the space selector (0 for the open one). */
  spaceUnread(ownerId: string | null): number {
    const key = ownerId ?? '';
    if (key === (this.teamSpace.ownerId() ?? '')) return 0;
    return unreadBySpace(this.notifications, this.teamSpace.me()).get(key) ?? 0;
  }

  /** The unread notifications waiting in the other spaces (the dot on the space selector). */
  get otherSpacesUnread(): number {
    const me = this.teamSpace.me();
    if (!me) return 0;
    const spaces: (string | null)[] = [...(me.ownSpace ? [null] : []), ...me.teams.map(team => team.ownerId)];
    return spaces.reduce((total: number, space) => total + this.spaceUnread(space), 0);
  }


  get unreadNotificationCount(): number {
    return this.unreadNotifications.length;
  }

  notificationTime(item: Notification): string {
    const elapsedSeconds = Math.floor((Date.now() - item.createdAt.getTime()) / 1000);
    if (currentLang() === 'ar') {
      // « الآن », « قبل 5 دقائق », « أمس », « قبل 3 أيام »: Arabic words, digits 0-9.
      if (elapsedSeconds < 60) return 'الآن';
      const format = new Intl.RelativeTimeFormat('ar-u-nu-latn', { numeric: 'auto', style: 'short' });
      if (elapsedSeconds < 3600) return format.format(-Math.floor(elapsedSeconds / 60), 'minute');
      if (elapsedSeconds < 86400) return format.format(-Math.floor(elapsedSeconds / 3600), 'hour');
      return format.format(-Math.floor(elapsedSeconds / 86400), 'day');
    }
    if (elapsedSeconds < 60) return "à l'instant";
    return getTimeAgo(item.createdAt)
      .replace('minutes ago', 'min').replace('hours ago', 'h').replace('days ago', 'j');
  }

  /** The server writes notifications in French: in Arabic, shown in Arabic (notification-ar.ts). */
  notificationTitle(item: Notification): string {
    return currentLang() === 'ar' ? arabicNotificationTitle(item.title) : item.title;
  }

  notificationMessage(item: Notification): string {
    return currentLang() === 'ar' ? arabicNotificationMessage(item.message) : item.message;
  }

  notificationIcon(type: string): string {
    const icons: Record<string, string> = {
      TASK_ASSIGNED: 'check-square', TASK_UPDATED: 'edit-3', TASK_ARCHIVED: 'archive',
      TASK_COMPLETED: 'check-circle', TASK_REOPENED: 'rotate-ccw', TASK_COMMENTED: 'message-circle',
      TASK_REMINDER: 'clock', TASK_OVERDUE: 'alert-circle', HABIT_ASSIGNED: 'repeat',
      HABIT_UPDATED: 'edit-3', HABIT_ARCHIVED: 'archive', HABIT_COMPLETED: 'check-circle',
      HABIT_REOPENED: 'rotate-ccw', HABIT_COMMENTED: 'message-circle', HABIT_REMINDER: 'clock', HABIT_OVERDUE: 'alert-circle',
      PUSH_NOTIF_MESSAGE: 'message-square', NEW_LEAD: 'user-plus', CHECK_IN_SUBMITTED: 'clipboard',
      WORKOUT_COMPLETED: 'activity', WORKOUT_MISSED: 'alert-circle', PROGRESS_ADDED: 'trending-up',
      BODY_MEASUREMENTS_UPDATED: 'maximize-2', PROGRAM_ENDING_SOON: 'calendar',
      PROGRAM_ASSIGNED: 'clipboard', PROGRAM_UPDATED: 'edit-3', WORKOUT_DUE_TODAY: 'activity',
      CHECK_IN_DUE: 'check-square', WORKOUT_OVERDUE: 'alert-circle',
      NUTRITION_DAY_OVERDUE: 'calendar', CHECK_IN_OVERDUE: 'alert-circle', CHECK_IN_REVIEWED: 'message-circle',
      JOIN_REQUEST_RECEIVED: 'user-plus', JOIN_REQUEST_ACCEPTED: 'user-check', JOIN_SLOT_AVAILABLE: 'unlock',
      REFERRAL_UPDATE: 'gift'
    };
    return icons[type] || 'bell';
  }

  notificationSourceLabel(source?: string): string {
    const labels: Record<string, string> = {
      FORMULAIRE_CONTACT: currentLang() === 'ar' ? 'من نموذج التواصل' : 'Depuis le formulaire de contact',
      SITE_WEB: currentLang() === 'ar' ? 'من الموقع الإلكتروني' : 'Depuis le site web'
    };
    return source ? labels[source] || '' : '';
  }

  /** Notifications grouped by day (today / yesterday / earlier), newest first. */
  get notificationGroups(): { key: string; items: Notification[] }[] {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);

    const groups = [
      { key: 'NOTIF_GROUP_TODAY', items: [] as Notification[] },
      { key: 'NOTIF_GROUP_YESTERDAY', items: [] as Notification[] },
      { key: 'NOTIF_GROUP_EARLIER', items: [] as Notification[] }
    ];
    [...this.spaceNotifications]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .forEach(item => {
        const time = item.createdAt.getTime();
        const index = time >= startOfToday.getTime() ? 0 : time >= startOfYesterday.getTime() ? 1 : 2;
        groups[index].items.push(item);
      });
    return groups.filter(group => group.items.length);
  }

  /** Colour family of a notification, the same as the dashboard's "À traiter" cards. */
  notificationTone(type: string): 'danger' | 'warning' | 'success' | 'info' {
    if (!type) return 'info';
    if (type === 'WORKOUT_MISSED' || type.endsWith('_OVERDUE')) return 'danger';
    if (type === 'PROGRAM_ENDING_SOON' || type === 'CHECK_IN_DUE' || type === 'WORKOUT_DUE_TODAY'
      || type === 'JOIN_SLOT_AVAILABLE' || type.endsWith('_REMINDER')) return 'warning';
    if (type.endsWith('_COMPLETED') || type === 'PROGRESS_ADDED' || type === 'BODY_MEASUREMENTS_UPDATED'
      || type === 'JOIN_REQUEST_ACCEPTED') return 'success';
    return 'info';
  }

  /** The person behind a notification (photo, else initials). Null when unknown or when it is the coach himself. */
  notificationPerson(item: Notification): { photo?: string; initials?: string } | null {
    if (!item.authorId || item.authorId === this.userId) return null;
    if (item.authorPhoto) return { photo: item.authorPhoto };
    const words = (item.authorName || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    const initials = words.length >= 2 ? `${words[0][0]}${words[1][0]}` : words[0].slice(0, 2);
    return { initials: initials.toUpperCase() };
  }

  markAllNotificationsRead(event: Event): void {
    event.stopPropagation();
    this.markVisibleNotificationsRead();
  }

  markVisibleNotificationsRead(): void {
    const ids = this.unreadNotifications.map(item => item.id).filter(Boolean) as string[];
    if (!ids.length) return;

    this.notifications.forEach(item => {
      if (item.id && ids.includes(item.id)) item.seen = true;
    });
    this.syncMessageNotifications();
    this.cdRef.detectChanges();

    this.notificationService.markNotificationsAsSeen(ids).subscribe({
      error: err => console.error('Failed to mark notifications as read:', err)
    });
  }

  openNotification(item: Notification): void {
    let seen: Observable<unknown> | null = null;
    if (!item.seen && item.id) {
      seen = this.notificationService.markNotificationsAsSeen([item.id]);
      item.seen = true;
      this.syncMessageNotifications();
    }

    // « Support YoCoach » (2027-01-02): the team's answer opens the support window where the coach is (the thread is
    // the account's own, in any space).
    if (isSupportLink(item.redirectUrl)) {
      seen?.subscribe();
      this.openSupport();
      return;
    }

    // Équipe 2026-12-29 (audit 10): a notification of another space opens that space first (the app loads again in it),
    // then its page. Before, it opened in the space in use (wrong clients, or a refusal).
    const current = this.teamSpace.ownerId();
    const space = notificationTargetSpace(item.redirectUrl, current, this.teamSpace.me());
    const switching = space !== current;
    if (!switching) seen?.subscribe();

    if (item.notificationType === 'PUSH_NOTIF_MESSAGE' && item.entityId) {
      if (switching) {
        this.openSpaceAfter(seen, space, `/chat?conversationId=${encodeURIComponent(String(item.entityId))}`);
        return;
      }
      // Audit 2026-12-25 (14): the panel opens on the conversation by its id (it looks beyond the 100 latest ones),
      // even when it is already open (it did nothing then).
      this.openConversationById(String(item.entityId));
      return;
    }

    const target = this.notificationUrl(item);
    if (!target) {
      if (switching) this.openSpaceAfter(seen, space, '/');
      return;
    }
    if (switching) {
      this.openSpaceAfter(seen, space, target);
      return;
    }
    this.router.navigateByUrl(target);
  }

  /** The page a notification opens, without `teamOwner` (the space is chosen before); null when it has none. */
  private notificationUrl(item: Notification): string | null {
    const url = (path: string, queryParams?: Record<string, string>) =>
      this.router.serializeUrl(this.router.createUrlTree([path], { queryParams }));
    if (item.notificationType === 'PROGRAM_ASSIGNED' || item.notificationType === 'PROGRAM_UPDATED') {
      // 2026-12-25: a meal plan opens Nutrition (it opened Workouts).
      const target = programNotificationTarget({ ...item, redirectUrl: withoutTeamOwner(item.redirectUrl) });
      return url(target.path, target.queryParams);
    }
    if ((item.notificationType.startsWith('TASK_') || item.notificationType.startsWith('HABIT_')) && !item.redirectUrl) {
      return url('/tasks', item.entityId ? { itemId: item.entityId } : undefined);
    }
    if (!item.redirectUrl) return null;
    const redirect = withoutTeamOwner(item.redirectUrl);
    // 2026-12-25: a client link of the server (`/client-dashboard?tab=…`) opens the page it means, not Home.
    const clientTarget = clientLinkTarget(redirect);
    if (clientTarget) return url(clientTarget.path, clientTarget.queryParams);
    return redirect || '/';
  }

  /** The space changes once the notification is marked read (the page reloads), or after 1.5 s at most. */
  private openSpaceAfter(seen: Observable<unknown> | null, space: string | null, url: string): void {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      this.teamSpace.open(space, url);
    };
    if (!seen) {
      go();
      return;
    }
    seen.subscribe({ complete: go, error: go });
    setTimeout(go, 1500);
  }

  /**
   * Inside app-root, like the chat page: the app-wide typography of styles.scss (`html body app-root …`) applies
   * to the panel too, so both chats look the same.
   */
  private attachChatPanel(domElem: HTMLElement): void {
    (document.querySelector('app-root') ?? document.body).appendChild(domElem);
  }

  /** An open panel is replaced, so that it shows this conversation. */
  private openConversationById(conversationId: string): void {
    this.chatPanelRef?.instance.close();
    this.openChatPanel(panel => panel.openConversationId(conversationId));
  }

  /** An open panel is replaced, so that it shows this client's conversation. */
  private openClientConversation(clientId: string): void {
    this.chatPanelRef?.instance.close();
    this.openChatPanel(panel => panel.openClient(clientId));
  }

  private openChatPanel(setup?: (panel: ChatPanelComponent) => void): void {
    this.chatPanelOpen = true;
    const factory = this.componentFactoryResolver.resolveComponentFactory(ChatPanelComponent);
    const componentRef = factory.create(this.injector);
    setup?.(componentRef.instance);
    this.chatPanelRef = componentRef;
    this.appRef.attachView(componentRef.hostView);
    const domElem = (componentRef.hostView as EmbeddedViewRef<any>).rootNodes[0] as HTMLElement;
    this.attachChatPanel(domElem);
    componentRef.instance.closed.subscribe(() => {
      this.chatPanelOpen = false;
      if (this.chatPanelRef === componentRef) this.chatPanelRef = null;
      this.appRef.detachView(componentRef.hostView);
      domElem.remove();
      componentRef.destroy();
    });
  }

  protected readonly sessionStorage = sessionStorage;

  /** Team of coaches (TEAM-10): opens another space; the app loads again in it. */
  openSpace(ownerId: string): void {
    this.teamSpace.open(ownerId ? ownerId : null, '/');
  }
}
