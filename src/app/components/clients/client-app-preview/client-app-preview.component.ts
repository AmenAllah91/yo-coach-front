import { CommonModule } from '@angular/common';
import { Component, ContentChild, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, TemplateRef, inject } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { ClientSection } from 'app/service/client-sheet.service';
import { TeamModule, TeamSpaceService } from 'app/service/team-space.service';
import { BodyMeasurementsComponent } from 'app/components/body-measurements/body-measurements.component';
import { ProgressPicturesComponent } from 'app/components/progress-pictures-module/progress-pictures/progress-pictures.component';
import { MyAssignmentsComponent } from '../../forms/my-assignments-component/my-assignments.component';
import { ClientDashboardComponent, ClientHomePreviewTarget } from '../client-dashboard/client-dashboard.component';
import { ClientNutritionComponent } from '../client-nutrition/client-nutrition.component';
import { ClientWorkoutsComponent } from '../client-workouts/client-workouts.component';
import { MyTasksComponent } from '../my-tasks/my-tasks.component';

/** A screen of the client's app in « Voir comme mon client ». */
export type ClientPreviewSection =
  | 'home' | 'workouts' | 'nutrition' | 'tasks' | 'chat' | 'checkins' | 'measurements' | 'pictures' | 'settings' | 'more';
export type ClientPreviewDevice = 'phone' | 'computer';

/** Équipe 2026-12-29: the module behind each part (none: always shown). */
const SECTION_MODULES: Partial<Record<ClientPreviewSection, TeamModule>> = {
  workouts: 'TRAINING', nutrition: 'NUTRITION', tasks: 'TRACKING', chat: 'CHAT', checkins: 'TRACKING',
  measurements: 'TRACKING', pictures: 'PHOTOS',
};

/** Fiche client D5: the part each « coupé pour ce client » switch takes out of the client's phone app. */
const SECTION_SWITCHES: Partial<Record<ClientPreviewSection, ClientSection>> = {
  nutrition: 'NUTRITION', tasks: 'TASKS', pictures: 'PHOTOS',
};

interface PreviewEntry { key: ClientPreviewSection; label: string; icon: string; hint?: string; }

/**
 * « Voir comme mon client » (2026-12-30): the client's app with his real data, read only, as the coach's phone app
 * shows it (« Son app »). Two looks:
 * - Téléphone (first: most clients use the app): the bottom bar Accueil, Entraînement, Nutrition, Messages, Plus;
 *   « Plus » holds the tasks, the check-ins, the progress and the settings. The parts turned off for this client
 *   (nutrition, tasks, photos) are left out, as in his app.
 * - Ordinateur: the client's website, with its own menu « Mon plan » / « Mon suivi », messages and settings in the
 *   bar on top.
 * It opens on the client's Home, as his app does.
 */
@Component({
  selector: 'app-client-app-preview',
  standalone: true,
  imports: [
    CommonModule, TranslateModule, FeatherModule,
    ClientDashboardComponent, ClientWorkoutsComponent, ClientNutritionComponent, MyTasksComponent, MyAssignmentsComponent,
    BodyMeasurementsComponent, ProgressPicturesComponent,
  ],
  templateUrl: './client-app-preview.component.html',
  styleUrl: './client-app-preview.component.scss',
})
export class ClientAppPreviewComponent implements OnInit, OnDestroy {
  @Input({ required: true }) clientId = '';
  @Input() firstName = '';
  @Input() fullName = '';
  @Input() photoUrl = '';
  /** The client's app language ("fr", "en", "ar"), from his sheet; null when unknown. */
  @Input() language: string | null = null;
  /** Fiche client D5: the parts the coach turned off for this client. */
  @Input() hiddenSections: ClientSection[] = [];
  /**
   * « Messages »: the client's conversation, given by the page (<ng-template #previewChat>). The chat is not imported
   * here: it imports the client profile, which imports this preview (a loop of files).
   */
  @ContentChild('previewChat') chatTemplate?: TemplateRef<unknown>;
  @Input() start: ClientPreviewSection = 'home';
  /** A file program: the « Fichiers » tab of the client's training or nutrition (audit PDF/Excel 2026-11-23). */
  @Input() files = false;
  @Output() closed = new EventEmitter<void>();

  private readonly translate = inject(TranslateService);
  private readonly teamSpace = inject(TeamSpaceService);

  device: ClientPreviewDevice = 'phone';
  section: ClientPreviewSection = 'home';
  /** The computer's side menu (closed: the content takes the whole width, as on the client's website). */
  menuOpen = true;
  logoFailed = false;
  readonly defaultAvatarUrl = 'assets/avatar.png';
  private bodyOverflow = '';

  ngOnInit(): void {
    this.section = this.isOpen(this.start) ? this.start : 'home';
    this.bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }

  ngOnDestroy(): void {
    document.body.style.overflow = this.bodyOverflow;
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.closed.emit();
  }

  // ---------------------------------------------------------------------------
  // What is shown
  // ---------------------------------------------------------------------------

  /** A part this preview shows: open to the person looking (assistant), and on the phone not turned off for the client. */
  isOpen(section: ClientPreviewSection, device: ClientPreviewDevice = this.device): boolean {
    const module = SECTION_MODULES[section];
    if (module && !this.teamSpace.canRead(module)) return false;
    if (section === 'chat' && !this.chatTemplate) return false;
    const off = SECTION_SWITCHES[section];
    return !(device === 'phone' && off && (this.hiddenSections || []).includes(off));
  }

  open(section: ClientPreviewSection): void {
    if (!this.isOpen(section)) return;
    this.section = section;
  }

  /** A card of the client's Home: the matching part (the « Plus » screens on the phone). */
  openFromHome(target: ClientHomePreviewTarget): void {
    this.open(target);
  }

  setDevice(device: ClientPreviewDevice): void {
    if (this.device === device) return;
    this.device = device;
    // « Plus » is the phone's; a part turned off on the phone may be open on the computer (and the other way round).
    if (this.section === 'more' && device === 'computer') this.section = 'home';
    if (!this.isOpen(this.section)) this.section = 'home';
  }

  get phoneTabs(): PreviewEntry[] {
    return [
      { key: 'home' as const, label: 'CLIENT_APP_PREVIEW.TAB_HOME', icon: 'home' },
      { key: 'workouts' as const, label: 'CLIENT_APP_PREVIEW.TAB_WORKOUT', icon: 'dumbbell' },
      { key: 'nutrition' as const, label: 'CLIENT_APP_PREVIEW.TAB_NUTRITION', icon: 'utensils' },
      { key: 'chat' as const, label: 'CLIENT_APP_PREVIEW.TAB_MESSAGES', icon: 'message-square' },
      { key: 'more' as const, label: 'CLIENT_APP_PREVIEW.TAB_MORE', icon: 'more-horizontal' },
    ].filter((tab) => this.isOpen(tab.key, 'phone'));
  }

  /** The phone tab lit: the screens opened from « Plus » keep « Plus » lit. */
  get phoneTab(): ClientPreviewSection {
    return this.phoneTabs.some((tab) => tab.key === this.section) ? this.section : 'more';
  }

  /** A screen opened from « Plus »: a « ‹ Plus » on top to go back, as in the app. */
  get fromMore(): boolean {
    return this.device === 'phone' && this.phoneTab === 'more' && this.section !== 'more';
  }

  /** « Plus » of the phone app (client_more_screen): its groups, without the empty ones. */
  get moreGroups(): Array<{ title: string; entries: PreviewEntry[] }> {
    return [
      { title: 'CLIENT_APP_PREVIEW.MORE_DAILY', entries: [
        { key: 'tasks' as const, label: 'CLIENT_APP_PREVIEW.MORE_TASKS', hint: 'CLIENT_APP_PREVIEW.MORE_TASKS_HINT', icon: 'check-circle' },
        { key: 'checkins' as const, label: 'CLIENT_APP_PREVIEW.MORE_CHECKINS', hint: 'CLIENT_APP_PREVIEW.MORE_CHECKINS_HINT', icon: 'clipboard-list' },
      ] },
      { title: 'CLIENT_APP_PREVIEW.MORE_PROGRESS', entries: [
        { key: 'measurements' as const, label: 'CLIENT_APP_PREVIEW.MORE_MEASUREMENTS', hint: 'CLIENT_APP_PREVIEW.MORE_MEASUREMENTS_HINT', icon: 'activity' },
        { key: 'pictures' as const, label: 'CLIENT_APP_PREVIEW.MORE_PICTURES', hint: 'CLIENT_APP_PREVIEW.MORE_PICTURES_HINT', icon: 'camera' },
      ] },
      { title: 'CLIENT_APP_PREVIEW.MORE_ACCOUNT', entries: [
        { key: 'settings' as const, label: 'CLIENT_APP_PREVIEW.MORE_SETTINGS', hint: 'CLIENT_APP_PREVIEW.MORE_SETTINGS_HINT', icon: 'settings' },
      ] },
    ]
      .map((group) => ({ ...group, entries: group.entries.filter((entry) => this.isOpen(entry.key, 'phone')) }))
      .filter((group) => group.entries.length);
  }

  /** The client's website menu (side-bar-items, ROLE_CLIENT): « Mon plan », then « Mon suivi ». */
  get computerMenu(): Array<{ title: string; entries: PreviewEntry[] }> {
    const progress: ClientPreviewSection = this.isOpen('measurements', 'computer') ? 'measurements' : 'pictures';
    return [
      { title: 'SIDEBAR_GROUP_MY_PLAN', entries: [
        { key: 'home' as const, label: 'SIDEBAR_TODAY', icon: 'home' },
        { key: 'workouts' as const, label: 'WORKOUTS', icon: 'dumbbell' },
        { key: 'nutrition' as const, label: 'NUTRITION', icon: 'apple' },
        { key: 'tasks' as const, label: 'TASKS', icon: 'check-square' },
      ] },
      { title: 'SIDEBAR_GROUP_MY_TRACKING', entries: [
        { key: 'checkins' as const, label: 'SIDEBAR_CLIENT_CHECK_INS', icon: 'clipboard-list' },
        { key: progress, label: 'SIDEBAR_PROGRESS', icon: 'trending-up' },
      ] },
    ]
      .map((group) => ({ ...group, entries: group.entries.filter((entry) => this.isOpen(entry.key, 'computer')) }))
      .filter((group) => group.entries.length);
  }

  /** « Progression » of the website: one entry, two tabs (Mensurations, Photos). */
  menuActive(key: ClientPreviewSection): boolean {
    if (key === 'measurements' || key === 'pictures') return this.inProgress;
    return this.section === key;
  }

  get inProgress(): boolean {
    return this.section === 'measurements' || this.section === 'pictures';
  }

  // ---------------------------------------------------------------------------
  // Header
  // ---------------------------------------------------------------------------

  get displayName(): string {
    return (this.firstName || this.fullName || '').trim();
  }

  /** « Son app est en English. » when the client reads another language than the coach (the screens are in the coach's). */
  get languageNote(): string {
    const client = String(this.language || '').toLowerCase().slice(0, 2);
    const coach = String(this.translate.currentLang || 'fr').toLowerCase().slice(0, 2);
    if (!client || client === coach) return '';
    const names: Record<string, string> = { fr: 'Français', en: 'English', ar: 'العربية' };
    if (!names[client]) return '';
    return this.translate.instant('CLIENT_APP_PREVIEW.LANGUAGE_NOTE', { language: names[client] });
  }

  /** The language menu of the website's top bar: the client's own language (French when unknown). */
  get languageFlag(): { flag: string; text: string } {
    const language = String(this.language || '').toLowerCase();
    if (language.startsWith('en')) return { flag: 'assets/images/flags/us.jpg', text: 'English' };
    if (language.startsWith('ar')) return { flag: 'assets/images/flags/arabic.svg', text: 'العربية' };
    return { flag: 'assets/images/flags/french.jpg', text: 'Français' };
  }

  /** The coach's logo (Branding) at the top of the website menu, as in the client's real menu (2026-12-27). */
  get coachLogoUrl(): string | null {
    return this.logoFailed ? null : ClientThemeService.current?.mobileLogoUrl?.trim() || null;
  }

  avatarFailed(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (!image.src.endsWith(this.defaultAvatarUrl)) image.src = this.defaultAvatarUrl;
  }
}
