import { Component, DestroyRef, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { SupportService } from 'app/service/support.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { requestedSettingsTab } from 'app/components/my-subscription/subscription-page';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  ClientRemindersSettings,
  CoachSettingsConfig,
  CoachSettingsService,
  DemoWorkspaceStatus,
  MyRemindersSettings,
  normalizeDemoWorkspaceStatus,
  DEFAULT_WELCOME_MESSAGE,
  WELCOME_MESSAGE_MAX_LENGTH,
  WorkingHours,
  WORKING_DAY_KEYS,
  formatWorkingHours,
  defaultWorkingHours,
  mealsPerNewDay,
} from 'app/service/coach-settings.service';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { LeavesUnsavedChanges, warnBeforeUnload } from 'app/config/guard/unsaved-changes.guard';
import { LanguageService } from 'app/service/language.service';
import { AuthService } from 'app/config/auth.service';
import { UsersService } from 'app/service/users.service';
import { DocumentService } from 'app/service/document.service';
import { ToastrService } from 'ngx-toastr';
import { PlanBillingTabComponent } from './plan-billing-tab/plan-billing-tab.component';
import { AiConnectTabComponent } from './ai-connect-tab/ai-connect-tab.component';
import { FeatherModule } from 'angular-feather';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { CoachBillingService } from 'app/service/coach-billing.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { enOrAr, isRtlLang } from '@shared/i18n/app-lang';
import { INACTIVE_DAY_CHOICES, MAX_REST_SECONDS, PROGRAM_WEEK_CHOICES } from '@shared/models/coach-defaults';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { tooManyPasswordAttemptsText } from '@shared/password-attempts';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';

type SettingsTab = 'account' | 'publicProfile' | 'password' | 'plan' | 'aiConnect' | 'notifications' | 'automaticMessages' | 'preferences';
/** The tabs saved by the page's one « Enregistrer » (the others have their own actions: billing, ChatGPT / Claude). */
type EditableTab = 'account' | 'publicProfile' | 'preferences' | 'automaticMessages' | 'notifications';

/**
 * 2026-12-26: hidden (Fenko is the only AI shown). 2026-12-28: shown again — the server refuses ChatGPT / Claude until
 * the coach accepts here (AGREEMENT_NEEDED), so a hidden tab blocked the link for every coach. This settings page is the
 * one place where ChatGPT / Claude may be named.
 */
const AI_CONNECT_TAB_SHOWN = true;

const TAB_LABELS: Record<Exclude<SettingsTab, 'password'>, string> = {
  account: 'ACCOUNT',
  publicProfile: 'PUBLIC_PROFILE',
  plan: 'PLAN_AND_BILLING',
  aiConnect: 'AI_CONNECT.TAB',
  preferences: 'PREFERENCES',
  automaticMessages: 'AUTO_MESSAGES',
  notifications: 'NOTIFICATIONS',
};

/** Same links as the phone app's settings (coach_settings_hub_screen.dart, chat_safety.dart). */
export const SETTINGS_HELP = {
  supportEmail: 'yocoach.support@gmail.com',
  privacyUrl: 'https://yo-coach.app/privacy',
  termsUrl: 'https://yo-coach.app/terms',
};

/** One group of settings tabs (one row since 2026-12-11). */
type SettingsTabGroup = { title: string; tabs: { id: SettingsTab; label: string }[] };

@Component({
  selector: 'app-configuration-coachng',
  standalone: true,
  imports: [DeleteDialogComponent, CommonModule, FormsModule, TranslateModule, PlanBillingTabComponent, AiConnectTabComponent, FeatherModule],
  templateUrl: './configuration-coachng.component.html',
  styleUrl: './configuration-coachng.component.scss',
})
export class ConfigurationCoachngComponent implements OnInit, OnDestroy, LeavesUnsavedChanges {
  activeTab: SettingsTab = 'account';
  isClient = false;
  /** MCP lot 4: the "ChatGPT / Claude" tab is for coaches only. */
  isCoach = false;

  // 2026-12-25: names and e-mail come from the account only (they were kept in the browser, so on a shared computer
  // the next person saw the previous account's ones, and a missing last name kept the previous one).
  profile = {
    username: sessionStorage.getItem('username') || '',
    firstName: '',
    lastName: '',
    email: '',
    photoName: '',
  };
  savedProfile = { ...this.profile };

  browserNotificationsEnabled = false;

  // Grouped (2026-12-06): messages, what the clients do, what to watch. Shown in this order.
  emailNotifications = [
    { key: 'messageReceived', label: 'CLIENT_SENDS_MESSAGE', group: 'messages', enabled: true },
    { key: 'workoutCompleted', label: 'CLIENT_COMPLETES_WORKOUT', group: 'activity', enabled: true },
    { key: 'checkInSubmitted', label: 'CLIENT_RESPONDS_CHECK_IN', group: 'activity', enabled: true },
    { key: 'measurementAdded', label: 'CLIENT_ADDS_MEASUREMENT', group: 'activity', enabled: true },
    { key: 'progressPictureAdded', label: 'CLIENT_ADDS_PROGRESS_PICTURE', group: 'activity', enabled: true },
    { key: 'programEndingSoon', label: 'PROGRAMS_FINISHING_NEXT_WEEK', group: 'watch', enabled: true },
    { key: 'clientInactive', label: 'CLIENT_INACTIVE_ALERT', group: 'watch', enabled: true },
  ];
  /** « Un client n'a rien fait depuis [N jours] » (2026-12-09): also the dashboard's and the client list's rule. */
  readonly inactiveDayChoices = INACTIVE_DAY_CHOICES;
  /** « Durée d'un nouveau programme » (2026-12-09): the same choices as the creation windows. */
  readonly programWeekChoices = PROGRAM_WEEK_CHOICES;
  readonly maxRestSeconds = MAX_REST_SECONDS;
  readonly notificationGroups = [
    { id: 'messages', title: 'NOTIF_GROUP_MESSAGES' },
    { id: 'activity', title: 'NOTIF_GROUP_ACTIVITY' },
    { id: 'watch', title: 'NOTIF_GROUP_WATCH' },
  ].map(group => ({ ...group, items: this.emailNotifications.filter(item => item.group === group.id) }));
  passwordFormModel = { oldPassword: '', newPassword: '', confirmPassword: '' };
  passwordError = '';
  passwordSuccess = '';
  isChangingPassword = false;
  showCurrentPassword = false;
  showNewPassword = false;
  showConfirmPassword = false;
  currentPasswordServerError = '';
  passwordFieldTouched = {
    oldPassword: false,
    newPassword: false,
    confirmPassword: false,
  };
  isSavingAccount = false;
  accountServerErrors: Partial<Record<'username' | 'email', string>> = {};
  /**
   * Change of the e-mail address (2026-12-09): it is also the sign-in address, so « Enregistrer » sends a code to the
   * new one and this step (a small window) changes it once the code is typed. Null when no change is waiting.
   */
  emailChange: { email: string; code: string; error: string; notice: string; busy: 'sending' | 'confirming' | null } | null = null;
  emailChangeResendIn = 0;
  private emailChangeTimer: ReturnType<typeof setInterval> | null = null;
  isDeletingAccount = false;
  showDeleteAccountModal = false;
  showRemovePhotoModal = false;

  config: CoachSettingsConfig = this.coachSettingsService.getDefaultConfig();
  savedConfig: CoachSettingsConfig = this.coachSettingsService.getDefaultConfig();

  loading = false;
  saving = false;
  uploadingPublicPhoto = false;
  publicPhotoDisplayUrl = '';
  showSaveSuccessPopup = false;
  showSaveErrorPopup = false;
  isAdmin = false;

  demoLoading = false;
  demoActionLoading: 'generate' | 'reset' | 'remove' | null = null;
  demoStatus: DemoWorkspaceStatus = {
    active: false,
    clientCount: 0,
    workoutProgramCount: 0,
    nutritionProgramCount: 0,
    checkInCount: 0,
    messageCount: 0,
    notificationCount: 0,
  };

  private savePopupTimer: any = null;
  /** The message of the success / error toast (a translation key). */
  popupMessage = 'COACH_SETTINGS_SAVED_SUCCESS_MESSAGE';
  private currentUserId = '';
  /** The account is being deleted: leaving the page asks nothing. */
  private leaving = false;

  readonly help = SETTINGS_HELP;
  private readonly support = inject(SupportService);

  /** « Contacter le support » (2026-12-15): the « Aide » window, without leaving the site. */
  openSupport(): void {
    this.support.open();
  }

  /** One row of tabs, without headings above them (2026-12-11: « My account / How I work / Connections » removed). */
  private allTabGroups = this.buildTabGroups();
  private shownTabGroups: { off: boolean; from: SettingsTabGroup[]; groups: SettingsTabGroup[] } | null = null;

  /** Feature switches (2026-12-11): « ChatGPT / Claude » disappears while the admin turned it off. */
  private readonly featureSwitches = inject(FeatureSwitchService);
  private readonly teamSpace = inject(TeamSpaceService);

  /** The « ChatGPT / Claude » tab (hidden 2026-12-26, shown again 2026-12-28). */
  readonly aiConnectTabShown = AI_CONNECT_TAB_SHOWN;

  /** On for YoCoach, and never in a head coach's team space (the link is the account owner's, refused to assistants). */
  get aiConnectOn(): boolean {
    return this.featureSwitches.isOn('feature.ai_connect') && !this.teamSpace.isTeamSpace();
  }

  /** The tabs shown (the same arrays while nothing changes, so the buttons are not drawn again). */
  get tabGroups(): SettingsTabGroup[] {
    const off = !this.aiConnectOn;
    if (!this.shownTabGroups || this.shownTabGroups.off !== off || this.shownTabGroups.from !== this.allTabGroups) {
      const groups = off
        ? this.allTabGroups.map((group) => ({ ...group, tabs: group.tabs.filter((t) => t.id !== 'aiConnect') }))
        : this.allTabGroups;
      this.shownTabGroups = { off, from: this.allTabGroups, groups };
    }
    return this.shownTabGroups.groups;
  }

  private buildTabGroups(): SettingsTabGroup[] {
    const tab = (id: Exclude<SettingsTab, 'password'>) => ({ id, label: TAB_LABELS[id] });
    if (this.isClient) return [{ title: '', tabs: [tab('account'), tab('preferences')] }];
    const tabs = [
      tab('account'), tab('publicProfile'), tab('plan'),
      tab('preferences'), tab('automaticMessages'), tab('notifications'),
      // « ChatGPT / Claude » (shown again 2026-12-28): the coach accepts here before ChatGPT / Claude can read.
      ...(this.isCoach && AI_CONNECT_TAB_SHOWN ? [tab('aiConnect')] : []),
    ];
    return [{ title: '', tabs }];
  }

  /** « Rappels envoyés à vos clients » (Messages automatiques): one switch each, with what the client receives. */
  readonly clientReminderItems: { key: keyof ClientRemindersSettings; label: string; example: string }[] = [
    { key: 'workoutToday', label: 'CLIENT_REMINDER_WORKOUT_TODAY', example: 'CLIENT_REMINDER_WORKOUT_TODAY_EXAMPLE' },
    { key: 'workoutOverdue', label: 'CLIENT_REMINDER_WORKOUT_OVERDUE', example: 'CLIENT_REMINDER_WORKOUT_OVERDUE_EXAMPLE' },
    { key: 'nutritionOverdue', label: 'CLIENT_REMINDER_NUTRITION_OVERDUE', example: 'CLIENT_REMINDER_NUTRITION_OVERDUE_EXAMPLE' },
    { key: 'checkInOverdue', label: 'CLIENT_REMINDER_CHECK_IN_OVERDUE', example: 'CLIENT_REMINDER_CHECK_IN_OVERDUE_EXAMPLE' },
    { key: 'taskOverdue', label: 'CLIENT_REMINDER_TASK_OVERDUE', example: 'CLIENT_REMINDER_TASK_OVERDUE_EXAMPLE' },
  ];

  toggleClientReminder(key: keyof ClientRemindersSettings): void {
    this.config.clientReminders[key] = !this.config.clientReminders[key];
  }

  /**
   * Client › Préférences › « Mes rappels » (2026-12-09): the reminders this client receives on his phone. Saved with
   * the page's « Enregistrer », like his language and units. Not the coach's « Rappels envoyés à vos clients ».
   */
  readonly myReminderItems: { key: keyof MyRemindersSettings; label: string; hint: string }[] = [
    { key: 'workouts', label: 'MY_REMINDERS_WORKOUTS', hint: 'MY_REMINDERS_WORKOUTS_HINT' },
    { key: 'nutrition', label: 'MY_REMINDERS_NUTRITION', hint: 'MY_REMINDERS_NUTRITION_HINT' },
    { key: 'checkIns', label: 'MY_REMINDERS_CHECK_INS', hint: 'MY_REMINDERS_CHECK_INS_HINT' },
    { key: 'tasks', label: 'MY_REMINDERS_TASKS', hint: 'MY_REMINDERS_TASKS_HINT' },
  ];

  toggleMyReminder(key: keyof MyRemindersSettings): void {
    this.config.myReminders[key] = !this.config.myReminders[key];
  }

  // « Ma présentation »: the choices are shown translated, the values stored stay the server's (English).
  readonly experienceOptions = [
    { value: '< 1 year', label: 'PUBLIC_PROFILE_EXPERIENCE_LESS_1' },
    { value: '1-2 years', label: 'PUBLIC_PROFILE_EXPERIENCE_1_2' },
    { value: '3-5 years', label: 'PUBLIC_PROFILE_EXPERIENCE_3_5' },
    { value: '6-10 years', label: 'PUBLIC_PROFILE_EXPERIENCE_6_10' },
    { value: '10+ years', label: 'PUBLIC_PROFILE_EXPERIENCE_10_PLUS' },
  ];
  readonly coachingTypeOptions = [
    { value: 'Online', label: 'PUBLIC_PROFILE_COACHING_ONLINE' },
    { value: 'In-person', label: 'PUBLIC_PROFILE_COACHING_IN_PERSON' },
    { value: 'Hybrid', label: 'PUBLIC_PROFILE_COACHING_HYBRID' },
  ];

  /** A stored value of the profile, as the coach reads it (an older free value is shown as it is). */
  profileChoiceLabel(value: string | null | undefined): string {
    const known = [...this.experienceOptions, ...this.coachingTypeOptions].find((option) => option.value === value);
    if (known) return known.label;
    return this.publicProfileLanguages.includes(String(value)) ? `PUBLIC_PROFILE_LANGUAGE_${String(value).toUpperCase()}` : String(value ?? '');
  }

  profileLanguagesText(languages: string[]): string {
    return languages.map((language) => this.translate.instant(this.profileChoiceLabel(language))).join(', ');
  }

  private readonly supportedPublicPhotoTypes = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
  ]);
  readonly publicProfileLanguages = ['Arabic', 'English', 'French', 'German', 'Italian', 'Portuguese', 'Spanish', 'Turkish'];

  instagramLink(value: string): string {
    return value?.startsWith('@') ? `https://www.instagram.com/${value.slice(1)}/` : value;
  }

  get publicProfileValidationErrors(): Record<string, string> {
    return this.validatePublicProfile(this.config.publicProfile);
  }

  get publicProfileHasErrors(): boolean {
    return Object.keys(this.publicProfileValidationErrors).length > 0;
  }

  private validatePublicProfile(profile: any): Record<string, string> {
    const errors: Record<string, string> = {};

    const professionalTitle = (profile?.professionalTitle ?? '').trim();
    if (professionalTitle && professionalTitle.length > 100) {
      errors['professionalTitle'] = 'Professional title must be 100 characters or less.';
    }
    if (!professionalTitle && (profile?.professionalTitle ?? '').trim().length === 0 && (profile?.professionalTitle ?? '').length > 0) {
      errors['professionalTitle'] = 'Professional title cannot be only spaces.';
    }

    const bio = (profile?.bio ?? '').trim();
    if (bio.length > 500) {
      errors['bio'] = 'Short bio must not exceed 500 characters.';
    }

    const specialties = (profile?.specialties ?? []) as string[];
    if (specialties.some((value) => value.trim().length > 50)) {
      errors['specialties'] = 'Each specialty must be 50 characters or less.';
    }
    if (specialties.length > 10) {
      errors['specialties'] = 'Specialties must contain 10 or fewer items.';
    }
    const specialtySet = new Set(specialties.map((value) => value.trim().toLowerCase()));
    if (specialties.length !== specialtySet.size) {
      errors['specialties'] = 'Specialties must be unique.';
    }

    const experience = (profile?.experience ?? '').trim();
    if (experience) {
      const value = experience.toLowerCase();
      const validExperienceOptions = new Set([
        '< 1 year',
        '1-2 years',
        '3-5 years',
        '6-10 years',
        '10+ years',
        '0-2 years',
      ]);
      const numericYearsMatch = /^\d+$/.test(value);
      const valueAsNumber = Number(value);
      if (!validExperienceOptions.has(value) && !numericYearsMatch) {
        errors['experience'] = 'Experience must be a whole number from 0 to 80 years or use the provided ranges.';
      }
      if (numericYearsMatch && (!Number.isInteger(valueAsNumber) || valueAsNumber < 0 || valueAsNumber > 80)) {
        errors['experience'] = 'Experience must be between 0 and 80 years.';
      }
    }

    const certifications = (profile?.certifications ?? []) as string[];
    if (certifications.some((value) => value.trim().length > 100)) {
      errors['certifications'] = 'Each certification must be 100 characters or less.';
    }
    if (certifications.length > 10) {
      errors['certifications'] = 'Certifications must contain 10 or fewer items.';
    }
    const certificationSet = new Set(certifications.map((value) => value.trim().toLowerCase()));
    if (certifications.length !== certificationSet.size) {
      errors['certifications'] = 'Certifications must be unique.';
    }

    const languages = (profile?.languages ?? []) as string[];
    if (languages.length > 10) {
      errors['languages'] = 'Languages must contain 10 or fewer items.';
    }
    const languageSet = new Set(languages.map((value) => value.trim().toLowerCase()));
    if (languages.length !== languageSet.size) {
      errors['languages'] = 'Languages must be unique.';
    }
    if (languages.some((value) => !this.publicProfileLanguages.includes(value))) {
      errors['languages'] = 'Select a language from the list.';
    }

    const location = (profile?.location ?? '').trim();
    if (location.length > 100) {
      errors['location'] = 'Location must be 100 characters or less.';
    }

    const coachingType = (profile?.coachingType ?? '').trim();
    if (coachingType && !['Online', 'In-person', 'Hybrid'].includes(coachingType)) {
      errors['coachingType'] = 'Coaching type must be Online, In-person, or Hybrid.';
    }

    const instagram = (profile?.instagramUrl ?? '').trim();
    if (instagram) {
      if (instagram.startsWith('@')) {
        if (!/^@[A-Za-z0-9._]{1,30}$/.test(instagram)) {
          errors['instagramUrl'] = this.translate.instant('PUBLIC_PROFILE_INSTAGRAM_ERROR');
        }
      } else {
        try {
          const url = new URL(instagram);
          if (url.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(url.hostname.toLowerCase()) || url.username || url.password) {
            errors['instagramUrl'] = this.translate.instant('PUBLIC_PROFILE_INSTAGRAM_ERROR');
          }
        } catch {
          errors['instagramUrl'] = this.translate.instant('PUBLIC_PROFILE_INSTAGRAM_ERROR');
        }
        if (instagram.length > 255) {
          errors['instagramUrl'] = 'Instagram URL must be 255 characters or less.';
        }
      }
    }

    const website = (profile?.websiteUrl ?? '').trim();
    if (website) {
      try {
        const url = new URL(website);
        if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
          errors['websiteUrl'] = this.translate.instant('PUBLIC_PROFILE_WEBSITE_ERROR');
        }
      } catch {
        errors['websiteUrl'] = this.translate.instant('PUBLIC_PROFILE_WEBSITE_ERROR');
      }
      if (website.length > 2048) {
        errors['websiteUrl'] = 'Website cannot exceed 2048 characters.';
      }
    }

    return errors;
  }

  private normalizeCollectionValue(value: string): string {
    return value.trim().replace(/\s+/g, ' ');
  }

  constructor(
    private coachSettingsService: CoachSettingsService,
    private languageService: LanguageService,
    private authService: AuthService,
    private usersService: UsersService,
    private documentService: DocumentService,
    private translate: TranslateService,
    private toastr: ToastrService,
    private billing: CoachBillingService,
    private subscriptionState: CoachSubscriptionStateService,
  ) {}

  ngOnInit(): void {
    this.loading = true;
    this.loadCurrentUserProfile();

    this.authService.extractRoles().then((roles) => {
      this.isAdmin = roles.includes('ROLE_ADMIN');
      this.isClient = roles.includes('ROLE_CLIENT') && !roles.includes('ROLE_COACH');
      this.isCoach = roles.includes('ROLE_COACH');
      this.allTabGroups = this.buildTabGroups();
      this.followRequestedTab();
      if (this.isClient) this.clientTheme.ensureLoaded();
      if (!this.isClient) this.loadWorkingHours();
      // A coach: the subscription and the invoices (slow, from YoSales) are asked now, in the background, so the
      // "Plan & Billing" tab shows them at once.
      if (roles.includes('ROLE_COACH') && !this.isAdmin) {
        this.billing.prefetchInvoices();
        this.subscriptionState.getState().subscribe({ error: () => undefined });
      }
    });

    this.loadDemoWorkspaceStatus();

    // Shown at once with the last known settings (kept by the service), then refreshed in the background without the
    // full-screen loader. The fresh copy replaces them only while the coach has changed nothing.
    const cached = this.coachSettingsService.getConfig();
    this.config = this.clone(cached);
    this.savedConfig = this.clone(cached);
    this.refreshPublicPhoto(cached.publicProfile.photoUrl);
    this.syncFormFields();
    this.loading = false;

    this.coachSettingsService.loadConfig(true).subscribe({
      next: (config) => {
        if (this.hasConfigChanges) return;
        const photoChanged = config.publicProfile.photoUrl !== this.config.publicProfile.photoUrl;
        this.config = this.clone(config);
        this.savedConfig = this.clone(config);
        if (photoChanged) this.refreshPublicPhoto(config.publicProfile.photoUrl);
        this.syncFormFields();
      },
      error: () => undefined, // the cached settings stay on screen
    });
  }

  goBack(): void { window.history.back(); }

  private async loadCurrentUserProfile(): Promise<void> {
    const account = await this.authService.getCurrentUserDetails();

    if (account) {
      this.profile.username = account.username || this.profile.username;
      this.profile.firstName = account.firstName || this.profile.firstName;
      this.profile.lastName = account.lastName || this.profile.lastName;
      this.profile.email = account.email || this.profile.email;
      this.savedProfile = { ...this.profile };

      if (account.id) {
        sessionStorage.setItem('userId', account.id);
      }
    }

    const currentUserId = account?.id || sessionStorage.getItem('userId') || '';
    if (!currentUserId) return;
    this.currentUserId = currentUserId;

    this.usersService.getUserById(currentUserId).subscribe({
      next: (user: any) => {
        this.profile.username = user.login || user.username || this.profile.username;
        this.profile.firstName = user.firstName || this.profile.firstName;
        this.profile.lastName = user.lastName || this.profile.lastName;
        this.profile.email = user.email || this.profile.email;
        this.savedProfile = { ...this.profile };
      },
      error: () => undefined,
    });
  }

  // ── One « Enregistrer » for the whole page (2026-12-09) ──
  // Each tab says whether it has changes (a dot on the tab, the bar at the bottom names them); the bar saves them all:
  // the settings, « Mes horaires » (its own address) and the account. The password keeps its own button (an action).
  // The language applies once saved, like everything else.

  readonly editableTabs: EditableTab[] = ['account', 'publicProfile', 'preferences', 'automaticMessages', 'notifications'];

  tabLabel(tab: SettingsTab): string {
    return TAB_LABELS[tab === 'password' ? 'account' : tab];
  }

  private same(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  tabHasChanges(tab: SettingsTab): boolean {
    const now = this.config;
    const saved = this.savedConfig;
    switch (tab) {
      case 'account':
        return this.hasAccountChanges;
      case 'publicProfile':
        return !this.same(now.publicProfile, saved.publicProfile);
      case 'notifications':
        return !this.same(now.notifications, saved.notifications);
      case 'automaticMessages':
        return !this.same(now.welcomeMessage, saved.welcomeMessage)
          || !this.same(now.clientReminders, saved.clientReminders)
          || this.workingHoursChanged;
      case 'preferences':
        // « Mes rappels » is in the client's preferences (the coach never changes it).
        return !this.same([now.defaults, now.workout, now.nutrition, now.quickActions, now.myReminders],
          [saved.defaults, saved.workout, saved.nutrition, saved.quickActions, saved.myReminders]);
      default:
        return false;
    }
  }

  get changedTabs(): EditableTab[] {
    return this.editableTabs.filter((tab) => this.tabHasChanges(tab));
  }

  /** The tabs with something to fix before saving (the bar names them; « Enregistrer » opens the first one). */
  get saveBlockers(): EditableTab[] {
    const blocked: EditableTab[] = [];
    if (this.hasAccountChanges && Object.keys(this.accountValidationErrors).length) blocked.push('account');
    // The server checks the whole profile on every save of the settings.
    if (this.hasConfigChanges && this.publicProfileHasErrors) blocked.push('publicProfile');
    if (this.tabHasChanges('preferences') && this.preferencesHaveErrors) blocked.push('preferences');
    if (this.tabHasChanges('automaticMessages') && (this.welcomeTooLong || !!this.workingHoursProblem)) blocked.push('automaticMessages');
    return blocked;
  }

  /** Leaving the page (link, back, tab closed) with something not saved asks first (unsavedChangesGuard). */
  hasUnsavedChanges(): boolean {
    return !this.leaving && this.changedTabs.length > 0;
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    warnBeforeUnload(event, this);
  }

  cancelAll(): void {
    if (this.saving) return;
    this.config = this.clone(this.savedConfig);
    this.refreshPublicPhoto(this.config.publicProfile.photoUrl);
    this.syncFormFields();
    this.cancelProfile();
    this.workingHours = this.clone(this.savedWorkingHours);
    this.workingHoursError = '';
  }

  saveAll(): void {
    if (this.saving || this.uploadingPublicPhoto) return;
    const tabs = this.changedTabs;
    if (!tabs.length) return;
    const blocked = this.saveBlockers;
    if (blocked.length) {
      this.setActiveTab(blocked[0]);
      return;
    }
    const languageBefore = this.savedConfig.defaults.language;
    const requests: Observable<boolean>[] = [];
    if (this.hasConfigChanges) requests.push(this.saveConfigRequest());
    if (this.workingHoursChanged) requests.push(this.saveWorkingHoursRequest());
    if (this.hasAccountChanges) requests.push(this.saveAccountRequest());
    if (!requests.length) return;
    this.saving = true;
    this.showSaveSuccessPopup = false;
    this.showSaveErrorPopup = false;

    forkJoin(requests).subscribe((results) => {
      this.saving = false;
      const ok = results.every(Boolean);
      const single = tabs.length === 1 ? tabs[0] : null;
      if (ok) {
        // A new address waits for its code: the code window says what comes next.
        if (!this.emailChange) this.showPopup('success', single === 'publicProfile' ? 'PUBLIC_PROFILE_SAVED'
          : single === 'preferences' ? 'COACH_SETTINGS_SAVED_SUCCESS_MESSAGE' : 'ACCOUNT_CHANGES_SAVED');
      } else {
        this.showPopup('error', single === 'publicProfile' ? 'PUBLIC_PROFILE_SAVE_ERROR'
          : single === 'account' ? 'ACCOUNT_SAVE_ERROR' : 'SETTINGS_SAVE_PARTIAL_ERROR');
      }
      this.applySavedLanguage(languageBefore);
    });
  }

  /**
   * The language chosen here applies once it is saved. To or from Arabic the page is reloaded, like the header's menu
   * (dates and some components read the direction at start), unless something else is still not saved.
   */
  private applySavedLanguage(before: string): void {
    const after = this.savedConfig.defaults.language;
    if (after === before) return;
    const wasRtl = isRtlLang(this.languageService.getCurrentLanguage());
    const code = this.languageService.languageNameToCode(after);
    this.languageService.setLanguage(code);
    if (wasRtl !== isRtlLang(code) && !this.hasUnsavedChanges()) window.location.reload();
  }

  private saveConfigRequest(): Observable<boolean> {
    const p = this.config.publicProfile;
    for (const key of ['professionalTitle', 'bio', 'experience', 'location', 'coachingType', 'instagramUrl', 'websiteUrl'] as const) {
      p[key] = (p[key] || '').trim();
    }
    const payload = this.clone(this.config);
    payload.welcomeMessage.text = payload.welcomeMessage.text.trim();
    // Numbers of a switched-off option are not used: a wrong one is not sent, the saved one stays.
    if (!payload.workout.autoFillDefaults) {
      if (this.preferenceNumberError(payload.workout.workoutSets, 1, 20)) payload.workout.workoutSets = this.savedConfig.workout.workoutSets;
      if (this.preferenceNumberError(payload.workout.workoutReps, 1, 100)) payload.workout.workoutReps = this.savedConfig.workout.workoutReps;
      if (this.preferenceNumberError(payload.workout.cardioSets, 1, 20)) payload.workout.cardioSets = this.savedConfig.workout.cardioSets;
      if (this.preferenceNumberError(payload.workout.cardioMinutes, 1, 300)) payload.workout.cardioMinutes = this.savedConfig.workout.cardioMinutes;
      if (this.preferenceNumberError(payload.workout.restSeconds, 0, MAX_REST_SECONDS)) payload.workout.restSeconds = this.savedConfig.workout.restSeconds;
    }
    payload.workout.restSeconds = Number(payload.workout.restSeconds);
    return this.coachSettingsService.saveConfig(payload).pipe(
      map((saved) => {
        this.config = this.clone(saved);
        this.savedConfig = this.clone(saved);
        this.syncFormFields();
        return true;
      }),
      catchError((err) => {
        console.error('[COACH SETTINGS] Save failed', err);
        return of(false);
      }),
    );
  }

  toggleFullMealPlan(): void {
    this.config.nutrition.fullMealPlan = !this.config.nutrition.fullMealPlan;
  }

  toggleMacroPlanDaily(): void {
    this.config.nutrition.macroPlanDaily =
      !this.config.nutrition.macroPlanDaily;
  }

  toggleMacroPlanMeal(): void {
    this.config.nutrition.macroPlanMeal =
      !this.config.nutrition.macroPlanMeal;
  }

  /**
   * « Un nouveau plan commence avec [N] repas par jour » (2026-12-09): one number for « Repas affichés par défaut » and
   * « Créer automatiquement les repas ». Both editors (web and mobile) create N meals with the switch on, one meal with
   * it off: N = 1 means the same. The server keeps its two fields (1 to 10).
   */
  mealsInput = '3';

  onMealsInputChange(value: unknown): void {
    this.mealsInput = String(value ?? '').trim();
    if (this.preferenceNumberError(this.mealsInput, 1, 10)) return;
    const count = Number(this.mealsInput);
    const saved = this.savedConfig.nutrition;
    if (count === mealsPerNewDay(saved)) {
      // Back to what is saved (the editors do the same): no change to save.
      this.config.nutrition.autoCreateMeals = saved.autoCreateMeals;
      this.config.nutrition.defaultMeals = saved.defaultMeals;
      return;
    }
    this.config.nutrition.autoCreateMeals = true;
    this.config.nutrition.defaultMeals = String(count);
  }

  /** What the form shows that is not the settings themselves (switch states, the meals number). */
  private syncFormFields(): void {
    this.syncNotificationToggles();
    this.mealsInput = String(mealsPerNewDay(this.config.nutrition));
  }

  toggleAssignAfterNutrition(): void {
    this.config.quickActions.assignAfterNutrition =
      !this.config.quickActions.assignAfterNutrition;
  }

  toggleAssignAfterWorkout(): void {
    this.config.quickActions.assignAfterWorkout =
      !this.config.quickActions.assignAfterWorkout;
  }

  toggleAssignAfterCheckIn(): void {
    this.config.quickActions.assignAfterCheckIn =
      !this.config.quickActions.assignAfterCheckIn;
  }

  loadDemoWorkspaceStatus(): void {
    this.demoLoading = true;
    const revision = this.demoStatusRevision;

    this.coachSettingsService.getDemoWorkspaceStatus().subscribe({
      next: (status) => {
        if (revision !== this.demoStatusRevision) return;
        this.demoStatus = this.normalizeDemoStatus(status);
        this.demoLoading = false;
      },
      error: (err) => {
        if (revision !== this.demoStatusRevision) return;
        console.error('[DEMO WORKSPACE] Status failed', err);
        this.demoLoading = false;
      },
    });
  }

  onGenerateDemoData(): void {
    if (this.demoActionLoading) return;
    this.demoStatusRevision++;
    this.demoActionLoading = 'generate';

    this.coachSettingsService.generateDemoWorkspace().subscribe({
      next: (status) => this.handleDemoActionSuccess(status),
      error: (err) => this.handleDemoActionError(err),
    });
  }

  /** The app's own question window (2026-12-09), instead of the browser's. */
  private readonly confirmDialog = inject(ConfirmDialogService);

  async onResetDemoData(): Promise<void> {
    if (this.demoActionLoading) return;
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.RESET_DEMO_TITLE',
      text: 'CONFIRM_ACTION.RESET_DEMO_TEXT',
      confirm: 'RESET_DEMO_DATA',
      icon: 'refresh-cw',
    });

    if (!confirmed || this.demoActionLoading) {
      return;
    }

    this.demoActionLoading = 'reset';
    this.demoStatusRevision++;

    this.coachSettingsService.resetDemoWorkspace().subscribe({
      next: (status) => this.handleDemoActionSuccess(status),
      error: (err) => this.handleDemoActionError(err),
    });
  }

  async onRemoveDemoData(): Promise<void> {
    if (this.demoActionLoading) return;
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.REMOVE_DEMO_TITLE',
      text: 'CONFIRM_ACTION.REMOVE_DEMO_TEXT',
      confirm: 'REMOVE_DEMO_DATA',
      icon: 'trash-2',
    });

    if (!confirmed || this.demoActionLoading) {
      return;
    }

    this.demoActionLoading = 'remove';
    this.demoStatusRevision++;

    this.coachSettingsService.removeDemoWorkspace().subscribe({
      next: (status) => this.handleDemoActionSuccess(status),
      error: (err) => this.handleDemoActionError(err),
    });
  }

  toggleAutoFillDefaults(): void {
    this.config.workout.autoFillDefaults =
      !this.config.workout.autoFillDefaults;
  }

  toggleShowExerciseWeight(): void {
    this.config.workout.showExerciseWeight =
      this.config.workout.showExerciseWeight === false;
  }

  toggleWorkoutFileEnabled(): void {
    this.config.workout.workoutFileEnabled =
      this.config.workout.workoutFileEnabled === false;
  }
  toggleNutritionFileEnabled(): void {
    this.config.nutrition.nutritionFileEnabled =
      this.config.nutrition.nutritionFileEnabled === false;
  }


  // ── Client: same as the mobile settings hub (rows Account / Password / Preferences, then the section) ──
  clientHub = true;
  private clientTheme = inject(ClientThemeService);

  get clientFr(): boolean { return this.translate.currentLang?.startsWith('fr') ?? false; }
  ct(en: string, fr: string): string { return this.clientFr ? fr : enOrAr(en); }

  get clientRows(): { icon: string; title: string; subtitle: string; tab: 'account' | 'password' | 'preferences' }[] {
    const email = (this.profile.email || '').trim();
    return [
      // The password is in the account section since 2026-12-06.
      { icon: 'user', title: this.ct('Account', 'Compte'), subtitle: email || this.ct('Your details and password', 'Vos informations et mot de passe'), tab: 'account' },
      { icon: 'sliders', title: this.ct('Preferences', 'Préférences'), subtitle: this.translate.instant('CLIENT_PREFERENCES_ROW_SUBTITLE'), tab: 'preferences' },
    ];
  }

  openClientSection(tab: 'account' | 'password' | 'preferences'): void {
    this.setActiveTab(tab);
    this.clientHub = false;
    window.scrollTo({ top: 0 });
  }

  backToClientHub(): void { this.clientHub = true; }

  get clientSectionTitle(): string {
    return this.clientRows.find(row => row.tab === this.activeTab)?.title || this.ct('Settings', 'Paramètres');
  }

  /**
   * ?tab=plan opens « Abonnement » (2026-12-09: the one subscription page, where every « change / upgrade » button
   * leads), also when Réglages is already open on another tab.
   */
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private followRequestedTab(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
      const tab = requestedSettingsTab(query.get('tab'), this.tabGroups.flatMap((group) => group.tabs.map((t) => t.id)));
      if (!tab || tab === this.activeTab) return;
      this.setActiveTab(tab);
      this.clientHub = false;
    });
  }

  setActiveTab(tab: SettingsTab): void {
    // The password is part of the account tab since 2026-12-06; the hidden « ChatGPT / Claude » tab opens « Compte ».
    this.activeTab = tab === 'password' || (tab === 'aiConnect' && !AI_CONNECT_TAB_SHOWN) ? 'account' : tab;
    this.passwordError = '';
    this.passwordSuccess = '';
  }

  // ── Automatic messages: "Mes horaires" (information only, nothing is blocked) ──
  readonly workingDayKeys = WORKING_DAY_KEYS;

  /** Preview of what the client sees (profile block and chat notice), following the form as the coach edits it. */
  get workingHoursPreviewLines(): string[] {
    return formatWorkingHours(this.workingHours, day => this.translate.instant(WORKING_DAY_KEYS[day - 1]));
  }
  workingHours: WorkingHours = defaultWorkingHours();
  /** As last loaded or saved: the page's save sends the hours only when they changed. */
  savedWorkingHours: WorkingHours = defaultWorkingHours();
  workingHoursError = '';

  private loadWorkingHours(): void {
    this.coachSettingsService.getWorkingHours().subscribe({
      next: (hours) => {
        if (hours?.days?.length !== 7) return;
        const untouched = !this.workingHoursChanged;
        this.savedWorkingHours = this.clone(hours);
        if (untouched) this.workingHours = this.clone(hours);
      },
      error: () => undefined, // the default hours stay on screen
    });
  }

  private hoursContent(hours: WorkingHours): string {
    return JSON.stringify({ enabled: !!hours.enabled, quiet: !!hours.quietNotifications,
      days: (hours.days || []).map(d => [d.day, !!d.open, d.start, d.end]) });
  }

  /** The days are used (and so editable) when they are shown to the clients or keep the phone quiet. */
  get workingHoursInUse(): boolean {
    return !!this.workingHours.enabled || !!this.workingHours.quietNotifications;
  }

  get workingHoursChanged(): boolean {
    return this.hoursContent(this.workingHours) !== this.hoursContent(this.savedWorkingHours);
  }

  /** An open day that ends before it starts (the message names the day), or ''. */
  get workingHoursProblem(): string {
    const wrong = this.workingHours.days.find(d => d.open && (!d.start || !d.end || d.end <= d.start));
    return wrong
      ? this.translate.instant('WORKING_HOURS_END_AFTER_START', { day: this.translate.instant(WORKING_DAY_KEYS[wrong.day - 1]) })
      : '';
  }

  private saveWorkingHoursRequest(): Observable<boolean> {
    this.workingHoursError = '';
    let timezone: string | undefined;
    try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { timezone = undefined; }
    return this.coachSettingsService.saveWorkingHours({ ...this.workingHours, timezone }).pipe(
      map((saved) => {
        const hours = saved?.days?.length === 7 ? saved : { ...this.workingHours, timezone };
        this.workingHours = this.clone(hours);
        this.savedWorkingHours = this.clone(hours);
        return true;
      }),
      catchError((err) => {
        const body = err?.error;
        const serverText = typeof body === 'string' ? body : (body?.message || body?.error || '');
        this.workingHoursError = err?.status === 400 && serverText
          ? String(serverText)
          : this.translate.instant('WORKING_HOURS_SAVE_ERROR');
        return of(false);
      }),
    );
  }

  // ── Automatic messages: welcome message ──
  readonly welcomeMaxLength = WELCOME_MESSAGE_MAX_LENGTH;

  /** Turning it on with an empty text proposes the default one (the coach edits it before saving). */
  toggleWelcome(): void {
    const welcome = this.config.welcomeMessage;
    welcome.enabled = !welcome.enabled;
    if (welcome.enabled && !welcome.text.trim()) welcome.text = DEFAULT_WELCOME_MESSAGE;
  }

  insertFirstName(field: HTMLTextAreaElement): void {
    const welcome = this.config.welcomeMessage;
    const start = field.selectionStart ?? welcome.text.length;
    const end = field.selectionEnd ?? start;
    welcome.text = (welcome.text.slice(0, start) + '{prenom}' + welcome.text.slice(end)).slice(0, this.welcomeMaxLength);
    setTimeout(() => {
      field.focus();
      field.setSelectionRange(start + 8, start + 8);
    });
  }

  /** What the client will read, with an example first name. */
  get welcomePreview(): string {
    const text = this.config.welcomeMessage.text.trim() || DEFAULT_WELCOME_MESSAGE;
    return text.replace(/\{pr[eé]nom\}/g, 'Sami');
  }

  get welcomeTooLong(): boolean {
    return this.config.welcomeMessage.text.length > this.welcomeMaxLength;
  }

  get hasConfigChanges(): boolean {
    return JSON.stringify(this.config) !== JSON.stringify(this.savedConfig);
  }

  /** The username is not changed here (the server keeps it: it is the sign-in name). */
  get hasAccountChanges(): boolean {
    return ['firstName', 'lastName', 'email'].some(
      (key) => String((this.profile as any)[key] ?? '').trim() !== String((this.savedProfile as any)[key] ?? '').trim(),
    );
  }

  onPreferenceNumberKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const allowedKeys = new Set([
      'Backspace', 'Delete', 'Tab', 'Enter', 'Escape',
      'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End',
    ]);
    if (allowedKeys.has(event.key) || /^\d$/.test(event.key)) return;
    event.preventDefault();
  }

  /** {@code enabled} false: the number is greyed out and not used, so not checked (a wrong one is not sent). */
  preferenceNumberError(value: unknown, min: number, max: number, enabled = true): string {
    const normalized = String(value ?? '').trim();
    if (!enabled) return '';
    const parsed = Number(normalized);
    if (!/^\d+$/.test(normalized) || !Number.isInteger(parsed) || parsed < min || parsed > max) {
      return this.translate.instant('COACH_SETTINGS_NUMBER_RANGE_ERROR', { min, max });
    }
    return '';
  }

  get preferencesHaveErrors(): boolean {
    const workout = this.config.workout;
    return Boolean(
      this.preferenceNumberError(this.mealsInput, 1, 10) ||
      this.preferenceNumberError(workout.workoutSets, 1, 20, workout.autoFillDefaults) ||
      this.preferenceNumberError(workout.workoutReps, 1, 100, workout.autoFillDefaults) ||
      this.preferenceNumberError(workout.cardioSets, 1, 20, workout.autoFillDefaults) ||
      this.preferenceNumberError(workout.cardioMinutes, 1, 300, workout.autoFillDefaults) ||
      this.preferenceNumberError(workout.restSeconds, 0, MAX_REST_SECONDS, workout.autoFillDefaults)
    );
  }

  get accountValidationErrors(): Partial<Record<'username' | 'firstName' | 'lastName' | 'email', string>> {
    const errors: Partial<Record<'username' | 'firstName' | 'lastName' | 'email', string>> = {};
    const firstName = this.profile.firstName.trim();
    const lastName = this.profile.lastName.trim();
    const email = this.profile.email.trim();

    if (!firstName) errors.firstName = this.translate.instant('ACCOUNT_FIRST_NAME_REQUIRED');
    else if (firstName.length > 100) errors.firstName = this.translate.instant('ACCOUNT_FIRST_NAME_MAX_LENGTH');

    if (!lastName) errors.lastName = this.translate.instant('ACCOUNT_LAST_NAME_REQUIRED');
    else if (lastName.length > 100) errors.lastName = this.translate.instant('ACCOUNT_LAST_NAME_MAX_LENGTH');

    if (!email) errors.email = this.translate.instant('ACCOUNT_EMAIL_REQUIRED');
    else if (email.length > 254) errors.email = this.translate.instant('ACCOUNT_EMAIL_MAX_LENGTH');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = this.translate.instant('ACCOUNT_EMAIL_INVALID');

    return { ...errors, ...this.accountServerErrors };
  }

  get hasPasswordChanges(): boolean {
    return Object.values(this.passwordFormModel).some((value) => Boolean(value));
  }

  get passwordValidationErrors(): Partial<Record<'oldPassword' | 'newPassword' | 'confirmPassword', string>> {
    const errors: Partial<Record<'oldPassword' | 'newPassword' | 'confirmPassword', string>> = {};
    const { oldPassword, newPassword, confirmPassword } = this.passwordFormModel;
    const commonPasswords = new Set(['password', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'azerty123']);

    if (!oldPassword) errors.oldPassword = this.translate.instant('PASSWORD_CURRENT_REQUIRED');
    if (this.currentPasswordServerError) errors.oldPassword = this.currentPasswordServerError;

    if (!newPassword) errors.newPassword = this.translate.instant('PASSWORD_NEW_REQUIRED');
    else if (newPassword.length < 10) errors.newPassword = this.translate.instant('PASSWORD_MIN_LENGTH_10');
    else if (newPassword.length > 128) errors.newPassword = this.translate.instant('PASSWORD_MAX_LENGTH_128');
    else if (newPassword === oldPassword) errors.newPassword = this.translate.instant('PASSWORD_MUST_DIFFER');
    else if (commonPasswords.has(newPassword.toLowerCase())) errors.newPassword = this.translate.instant('PASSWORD_TOO_COMMON');

    if (!confirmPassword) errors.confirmPassword = this.translate.instant('PASSWORD_CONFIRM_REQUIRED');
    else if (confirmPassword !== newPassword) errors.confirmPassword = this.translate.instant('PASSWORDS_DO_NOT_MATCH');

    return errors;
  }

  get passwordSaveDisabled(): boolean {
    return this.isChangingPassword || Object.keys(this.passwordValidationErrors).length > 0;
  }

  cancelProfile(): void {
    this.profile = { ...this.savedProfile };
    this.accountServerErrors = {};
  }

  clearAccountServerError(field: 'username' | 'email'): void {
    if (!this.accountServerErrors[field]) return;
    const { [field]: _removed, ...remaining } = this.accountServerErrors;
    this.accountServerErrors = remaining;
  }

  cancelPassword(): void {
    this.passwordFormModel = { oldPassword: '', newPassword: '', confirmPassword: '' };
    this.passwordError = '';
    this.passwordSuccess = '';
    this.currentPasswordServerError = '';
    this.passwordFieldTouched = {
      oldPassword: false,
      newPassword: false,
      confirmPassword: false,
    };
  }

  onPasswordInput(field: 'oldPassword' | 'newPassword' | 'confirmPassword'): void {
    this.passwordFieldTouched[field] = true;
    this.passwordError = '';
    this.passwordSuccess = '';
    if (field === 'oldPassword') this.currentPasswordServerError = '';
  }

  addProfileItem(field: 'specialties' | 'certifications' | 'languages', input: HTMLInputElement | HTMLSelectElement): void {
    const rawValue = this.normalizeCollectionValue(input.value);
    if (!rawValue) return;
    if (field === 'languages' && !this.publicProfileLanguages.includes(rawValue)) return;

    const maxItems = field === 'specialties' ? 10 : field === 'certifications' ? 10 : 10;
    const maxLength = field === 'specialties' ? 50 : field === 'certifications' ? 100 : 50;
    const duplicate = this.config.publicProfile[field].some(
      (item) => item.trim().toLowerCase() === rawValue.toLowerCase(),
    );

    if (duplicate) {
      input.value = '';
      return;
    }

    if (rawValue.length > maxLength) {
      input.value = '';
      return;
    }

    if (this.config.publicProfile[field].length >= maxItems) {
      input.value = '';
      return;
    }

    this.config.publicProfile[field] = [...this.config.publicProfile[field], rawValue];
    input.value = '';
  }

  removeProfileItem(field: 'specialties' | 'certifications' | 'languages', value: string): void {
    this.config.publicProfile[field] = this.config.publicProfile[field].filter((item) => item !== value);
  }

  toggleNotification(item: { key: string; enabled: boolean }): void {
    item.enabled = !item.enabled;
    (this.config.notifications as any)[item.key] = item.enabled;
  }

  private syncNotificationToggles(): void {
    this.browserNotificationsEnabled = this.config.notifications.enabled !== false;
    this.emailNotifications.forEach((item) => {
      item.enabled = (this.config.notifications as any)[item.key] !== false;
    });
  }

  changePassword(): void {
    if (this.passwordSaveDisabled) return;
    this.passwordError = '';
    this.passwordSuccess = '';
    this.currentPasswordServerError = '';
    this.isChangingPassword = true;
    this.usersService.updateMyPassword(this.passwordFormModel).subscribe({
      next: () => {
        this.isChangingPassword = false;
        this.passwordSuccess = this.translate.instant('PASSWORD_CHANGED_SUCCESSFULLY');
        this.passwordFormModel = { oldPassword: '', newPassword: '', confirmPassword: '' };
        this.passwordFieldTouched = {
          oldPassword: false,
          newPassword: false,
          confirmPassword: false,
        };
      },
      error: (error) => {
        this.isChangingPassword = false;
        const details = JSON.stringify(error?.error ?? error ?? '').toLowerCase();
        const tooMany = tooManyPasswordAttemptsText(error, this.translate);
        if (tooMany) {
          this.passwordError = tooMany;
        } else if (details.includes('current password is incorrect')) {
          this.currentPasswordServerError = this.translate.instant('PASSWORD_CURRENT_INCORRECT');
        } else {
          this.passwordError = this.translate.instant('PASSWORD_CHANGE_ERROR');
        }
      },
    });
  }

  /**
   * The names are saved with the current address. Since 2026-12-09 a new address is not saved here: it is also the
   * sign-in address, so a code goes to it first and the code window changes it (sign-in and profile together).
   */
  private saveAccountRequest(): Observable<boolean> {
    const currentUserId = this.currentUserId || sessionStorage.getItem('userId') || '';
    if (!currentUserId) return of(false);
    this.isSavingAccount = true;
    this.accountServerErrors = {};
    const firstName = this.profile.firstName.trim();
    const lastName = this.profile.lastName.trim();
    const newEmail = this.profile.email.trim();
    const namesChanged = firstName !== this.savedProfile.firstName.trim() || lastName !== this.savedProfile.lastName.trim();
    const emailChanged = newEmail.toLowerCase() !== this.savedProfile.email.trim().toLowerCase();
    const names$: Observable<boolean> = !namesChanged ? of(true) : this.usersService.updateUser(currentUserId, {
      login: this.savedProfile.username,
      firstName,
      lastName,
      email: this.savedProfile.email,
    } as any).pipe(
      map(() => {
        this.profile = { ...this.profile, firstName, lastName };
        this.savedProfile = { ...this.savedProfile, firstName, lastName };
        return true;
      }),
      catchError(() => of(false)),
    );
    // The same address in other capitals or with spaces is the same address: the field shows the saved one again.
    if (!emailChanged) this.profile = { ...this.profile, email: this.savedProfile.email };
    return names$.pipe(
      switchMap((namesSaved) => !namesSaved || !emailChanged ? of(namesSaved) : this.emailCodeRequest(newEmail)),
      map((ok) => {
        this.isSavingAccount = false;
        return ok;
      }),
    );
  }

  /** Sends the code to the new address; true when the code window opens, false with the reason under the field. */
  private emailCodeRequest(email: string): Observable<boolean> {
    return this.usersService.sendEmailChangeCode(email, this.languageService.getCurrentLanguage()).pipe(
      map(() => {
        this.openEmailChange(email);
        return true;
      }),
      catchError((error) => {
        if (this.serverCode(error) === 'EMAIL_CODE_TOO_SOON') {
          // A code left for this address less than a minute ago: it is still the one to type.
          this.openEmailChange(email, Number(error?.error?.retryAfter) || 60);
          return of(true);
        }
        this.accountServerErrors = { email: this.emailChangeError(error) };
        return of(false);
      }),
    );
  }

  private openEmailChange(email: string, resendIn = 60): void {
    this.emailChange = { email, code: '', error: '', notice: '', busy: null };
    this.startEmailChangeCountdown(resendIn);
  }

  /** « Renvoyer le code » of the code window. */
  resendEmailChangeCode(): void {
    const step = this.emailChange;
    if (!step || step.busy || this.emailChangeResendIn > 0) return;
    step.busy = 'sending';
    step.error = '';
    step.notice = '';
    this.usersService.sendEmailChangeCode(step.email, this.languageService.getCurrentLanguage()).subscribe({
      next: () => {
        step.busy = null;
        step.code = '';
        step.notice = this.translate.instant('EMAIL_CODE_RESENT');
        this.startEmailChangeCountdown(60);
      },
      error: (error) => {
        step.busy = null;
        if (this.serverCode(error) === 'EMAIL_CODE_TOO_SOON') {
          this.startEmailChangeCountdown(Number(error?.error?.retryAfter) || 60);
          return;
        }
        step.error = this.emailChangeError(error);
      },
    });
  }

  /** The code typed: the address changes (sign-in and profile), or the window says why not. */
  confirmEmailChange(): void {
    const step = this.emailChange;
    if (!step || step.busy) return;
    const code = step.code.replace(/\s/g, '');
    step.notice = '';
    if (!/^\d{6}$/.test(code)) {
      step.error = this.translate.instant('EMAIL_CODE_REQUIRED');
      return;
    }
    step.busy = 'confirming';
    step.error = '';
    this.usersService.confirmEmailChange(step.email, code).subscribe({
      next: (user: any) => {
        const email = (user?.email || step.email).trim();
        this.profile = { ...this.profile, email };
        this.savedProfile = { ...this.savedProfile, email };
        this.closeEmailChange(false);
        this.showPopup('success', 'ACCOUNT_EMAIL_CHANGED');
      },
      error: (error) => {
        step.busy = null;
        const serverCode = this.serverCode(error);
        if (serverCode === 'EMAIL_CODE_INVALID') {
          const left = Number(error?.error?.attemptsLeft);
          step.error = this.translate.instant('EMAIL_CODE_INVALID', { count: Number.isFinite(left) ? left : 1 });
          return;
        }
        if (serverCode === 'EMAIL_CODE_EXPIRED' || serverCode === 'EMAIL_CODE_REQUIRED') step.code = '';
        step.error = this.emailChangeError(error);
      },
    });
  }

  /** Closes the code window; « Annuler » also puts the current address back in the field. */
  closeEmailChange(restoreAddress = true): void {
    if (this.emailChange?.busy === 'confirming') return;
    this.emailChange = null;
    this.stopEmailChangeCountdown();
    if (restoreAddress) this.profile = { ...this.profile, email: this.savedProfile.email };
  }

  private serverCode(error: any): string {
    return String(error?.error?.code ?? '');
  }

  /** The text of a refusal of the change of address (codes of the server, see EmailChangeService). */
  private emailChangeError(error: any): string {
    const keys: Record<string, string> = {
      EMAIL_IN_USE: 'ACCOUNT_EMAIL_IN_USE',
      EMAIL_INVALID: 'ACCOUNT_EMAIL_INVALID',
      EMAIL_CODE_REQUIRED: 'EMAIL_CODE_REQUIRED',
      EMAIL_CODE_EXPIRED: 'EMAIL_CODE_EXPIRED',
      EMAIL_CODE_LIMIT: 'EMAIL_CODE_LIMIT',
      EMAIL_CODE_NOT_SENT: 'EMAIL_CODE_NOT_SENT',
      TOO_MANY_EMAIL_CODES: 'PLEASE_TRY_AGAIN_LATER',
    };
    return this.translate.instant(keys[this.serverCode(error)] || 'ACCOUNT_EMAIL_CHANGE_FAILED');
  }

  private startEmailChangeCountdown(seconds: number): void {
    this.stopEmailChangeCountdown();
    this.emailChangeResendIn = Math.max(0, Math.ceil(seconds));
    if (!this.emailChangeResendIn) return;
    this.emailChangeTimer = setInterval(() => {
      this.emailChangeResendIn = Math.max(0, this.emailChangeResendIn - 1);
      if (!this.emailChangeResendIn) this.stopEmailChangeCountdown();
    }, 1000);
  }

  private stopEmailChangeCountdown(): void {
    if (this.emailChangeTimer) clearInterval(this.emailChangeTimer);
    this.emailChangeTimer = null;
  }

  ngOnDestroy(): void {
    this.stopEmailChangeCountdown();
  }

  onProfilePhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.profile.photoName = input.files?.[0]?.name || '';
  }

  onPublicPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const currentUserId = this.currentUserId || sessionStorage.getItem('userId') || '';
    input.value = '';
    if (!file || !currentUserId) return;
    if (!this.supportedPublicPhotoTypes.has(file.type)) {
      this.toastr.warning(this.translate.instant('PUBLIC_PHOTO_FORMAT_ERROR'));
      return;
    }
    if (file.size >= 5 * 1024 * 1024) {
      this.toastr.warning(this.translate.instant('PUBLIC_PHOTO_SIZE_ERROR'));
      return;
    }
    this.uploadingPublicPhoto = true;
    this.documentService.uploadPublicProfilePhoto(file).subscribe({
      next: ({ photoUrl }) => {
        this.config.publicProfile.photoUrl = photoUrl;
        this.publicPhotoDisplayUrl = photoUrl;
        this.config.publicProfile.photoVisible = true;
        this.uploadingPublicPhoto = false;
      },
      error: (error) => {
        this.uploadingPublicPhoto = false;
        if (error?.status === 413) this.toastr.warning(this.translate.instant('PUBLIC_PHOTO_SIZE_ERROR'));
        else if (String(error?.error || '').includes('400 × 400')) this.toastr.warning(this.translate.instant('PUBLIC_PHOTO_DIMENSIONS_ERROR'));
        else this.toastr.warning(this.translate.instant('PUBLIC_PHOTO_FORMAT_ERROR'));
      },
    });
  }

  removePublicPhoto(): void {
    if (!this.config.publicProfile.photoUrl || this.uploadingPublicPhoto || this.saving) return;
    this.showRemovePhotoModal = true;
  }

  closeRemovePhotoModal(): void {
    this.showRemovePhotoModal = false;
  }

  confirmRemovePublicPhoto(): void {
    if (!this.showRemovePhotoModal) return;
    this.showRemovePhotoModal = false;
    this.config.publicProfile.photoUrl = '';
    this.publicPhotoDisplayUrl = '';
  }

  onPublicPhotoLoadError(): void {
    this.publicPhotoDisplayUrl = '';
  }

  private refreshPublicPhoto(storedUrl: string): void {
    this.publicPhotoDisplayUrl = storedUrl || '';
    if (!storedUrl) return;

    this.documentService.refreshStoredFileUrl(storedUrl).subscribe({
      next: (freshUrl) => { this.publicPhotoDisplayUrl = freshUrl; },
      error: () => { this.publicPhotoDisplayUrl = ''; },
    });
  }

  /** This browser's permission for the pop-up alerts (only asked on a click, never on its own). */
  browserPermission: 'granted' | 'denied' | 'default' | 'unsupported' = ConfigurationCoachngComponent.readBrowserPermission();

  private static readBrowserPermission(): 'granted' | 'denied' | 'default' | 'unsupported' {
    return typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported';
  }

  get browserPermissionText(): string {
    switch (this.browserPermission) {
      case 'granted': return 'NOTIF_BROWSER_GRANTED';
      case 'denied': return 'NOTIF_BROWSER_DENIED';
      default: return 'NOTIF_BROWSER_DEFAULT';
    }
  }

  askBrowserPermission(): void {
    if (this.browserPermission === 'unsupported') return;
    const done = (value: NotificationPermission) => (this.browserPermission = value);
    try {
      // Older Safari answers through a callback, the others through a promise.
      const asked = window.Notification.requestPermission(done);
      if (asked && typeof asked.then === 'function') asked.then(done).catch(() => (this.browserPermission = ConfigurationCoachngComponent.readBrowserPermission()));
    } catch {
      this.browserPermission = ConfigurationCoachngComponent.readBrowserPermission();
    }
  }

  /**
   * « All my notifications »: off, the server sends the coach no notification at all (phone, bell) and this site shows
   * no pop-up. The bell and the message badges of the site stay (header), with what is already there.
   */
  enableBrowserNotifications(): void {
    if (this.browserNotificationsEnabled) {
      this.browserNotificationsEnabled = false;
      this.config.notifications.enabled = false;
      return;
    }

    this.browserNotificationsEnabled = true;
    this.config.notifications.enabled = true;
  }

  logout(): void {
    sessionStorage.clear();
    window.location.href = '/';
  }

  requestDeleteAccount(): void {
    if (this.isDeletingAccount) return;
    this.showDeleteAccountModal = true;
  }

  closeDeleteAccountModal(): void {
    if (this.isDeletingAccount) return;
    this.showDeleteAccountModal = false;
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.showRemovePhotoModal) this.closeRemovePhotoModal();
    if (this.showDeleteAccountModal) this.closeDeleteAccountModal();
  }

  confirmDeleteAccount(): void {
    if (this.isDeletingAccount) return;

    this.isDeletingAccount = true;
    this.usersService.deleteMyAccount().subscribe({
      next: () => {
        this.leaving = true;
        sessionStorage.clear();
        this.authService.logout();
      },
      error: (err) => {
        console.error('[ACCOUNT] Account deletion failed', err);
        this.isDeletingAccount = false;
        this.showDeleteAccountModal = false;
        this.showPopup('error');
      },
    });
  }

  private handleDemoActionSuccess(status: DemoWorkspaceStatus): void {
    this.demoStatus = this.normalizeDemoStatus(status);
    this.demoActionLoading = null;
    this.demoLoading = false;
    this.showPopup('success');
  }

  private handleDemoActionError(err: unknown): void {
    console.error('[DEMO WORKSPACE] Action failed', err);
    this.demoActionLoading = null;
    this.demoLoading = false;
    this.showPopup('error');
  }

  private normalizeDemoStatus(status: Partial<DemoWorkspaceStatus> | null): DemoWorkspaceStatus {
    return normalizeDemoWorkspaceStatus(status);
  }

  private demoStatusRevision = 0;

  private showPopup(type: 'success' | 'error', message?: string): void {
    if (this.savePopupTimer) {
      clearTimeout(this.savePopupTimer);
    }
    this.popupMessage = message || (type === 'success' ? 'COACH_SETTINGS_SAVED_SUCCESS_MESSAGE' : 'COACH_SETTINGS_SAVED_ERROR_MESSAGE');

    this.showSaveSuccessPopup = type === 'success';
    this.showSaveErrorPopup = type === 'error';

    this.savePopupTimer = setTimeout(() => {
      this.showSaveSuccessPopup = false;
      this.showSaveErrorPopup = false;
    }, type === 'success' ? 2500 : 3500);
  }

  private clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
  }
}
