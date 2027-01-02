import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../../sidebar/sidebar.component';
import { HeaderComponent } from '../../header/header.component';
import { InConfiguration } from '../../../core';
import { NgClass } from '@angular/common';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { LanguageService } from 'app/service/language.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { TranslateModule } from '@ngx-translate/core';
import { SubscriptionNoticeComponent } from 'app/components/subscription-notice/subscription-notice.component';
import { SubscriptionBannerComponent } from 'app/components/subscription-banner/subscription-banner.component';
import { TeamReadOnlyBannerComponent } from 'app/components/team/team-read-only-banner.component';
import { AnnouncementBannerComponent } from 'app/components/announcement-banner/announcement-banner.component';
import { SupportDialogComponent } from '@shared/components/support-dialog/support-dialog.component';
import { SupportChatComponent } from '@shared/components/support-chat/support-chat.component';
import { FeedbackDialogComponent } from '@shared/components/feedback-dialog/feedback-dialog.component';
import { ConfirmDialogComponent } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { FoundingWelcomeComponent } from '@shared/components/founding-welcome/founding-welcome.component';
import { LaunchCelebrationComponent } from '@shared/components/launch-celebration/launch-celebration.component';
import { PlatformLaunchService } from 'app/service/platform-launch.service';
import { PostCreateAssignComponent } from 'app/components/coach-dashboard/post-create-assign/post-create-assign.component';
import { YoMateChatComponent } from 'app/components/yomate/yomate-chat.component';
import { FenkoGiftCelebrationComponent } from 'app/components/yomate/fenko-gift-celebration.component';
import { ShowMePanelComponent } from 'app/components/show-me/show-me-panel.component';
import { ShowMeTourComponent } from 'app/components/show-me/show-me-tour.component';
import { ShowMeSpotsComponent } from 'app/components/show-me/show-me-spots.component';
import { TeamSpaceService } from 'app/service/team-space.service';
import { AuthService } from '@config/auth.service';
import { TeamRightsWatchService } from 'app/service/team-rights-watch.service';

@Component({
  selector: 'app-main-layout',
  templateUrl: './main-layout.component.html',
  styleUrls: ['./main-layout.component.scss'],
  standalone: true,
  imports: [
    HeaderComponent,
    SidebarComponent,
    RouterOutlet,
    NgClass,
    TranslateModule,
    SubscriptionNoticeComponent,
    SubscriptionBannerComponent,
    TeamReadOnlyBannerComponent,
    AnnouncementBannerComponent,
    ConfirmDialogComponent,
    SupportDialogComponent,
    SupportChatComponent,
    FeedbackDialogComponent,
    PostCreateAssignComponent,
    FoundingWelcomeComponent,
    LaunchCelebrationComponent,
    YoMateChatComponent,
    FenkoGiftCelebrationComponent,
    ShowMePanelComponent,
    ShowMeTourComponent,
    ShowMeSpotsComponent,
  ],
})
export class MainLayoutComponent implements OnInit, OnDestroy {
  public config!: InConfiguration;
  isSidebarOpen = window.innerWidth >= 1024;
  @ViewChild('sidebar') sidebar?: SidebarComponent;
  /** Audit 2026-12-27: Fenko is for coaches only (this layout also holds the client's and the staff's pages). */
  isCoach = false;

  constructor(
    private coachSettingsService: CoachSettingsService,
    private languageService: LanguageService,
    readonly featureSwitches: FeatureSwitchService,
    readonly teamSpace: TeamSpaceService,
    private authService: AuthService,
    private teamRights: TeamRightsWatchService,
    private launch: PlatformLaunchService,
  ) {}

  ngOnInit(): void {
    this.showMenuWidth();
    // Feature switches (2026-12-11): what the admin turned off for every coach is hidden on every page.
    this.featureSwitches.start();
    // Équipe 2026-12-29: an assistant's rights read again while he works (tab shown again, every minute, after a refusal).
    this.teamRights.start();
    this.authService.extractRoles().then((roles) => {
      this.isCoach = roles.includes('ROLE_COACH');
      // Official launch (2026-12-29): the celebration window, once, for a coach who was there before.
      if (this.isCoach) this.launch.check();
    });
    const storedLanguage = localStorage.getItem('lang');
    if (storedLanguage && this.languageService.languages.includes(storedLanguage)) {
      return;
    }

    this.coachSettingsService.loadConfig().subscribe({
      next: (config) => {
        const langCode = this.languageService.languageNameToCode(
          config.defaults.language,
        );

        this.languageService.setLanguage(langCode);
      },
      error: () => {},
    });
  }

  handleSidebarToggle(isOpen: boolean) {
    this.isSidebarOpen = isOpen;
    this.showMenuWidth();
  }

  ngOnDestroy(): void {
    document.documentElement.classList.remove('yc-menu-open', 'yc-menu-rail');
  }

  /**
   * Windows centred beside the menu (2026-12-30): <html> says whether the menu is open or folded to icons, and
   * styles/_beside-menu.scss turns it into --yc-menu-w (on a computer only, like .sidebar-spacer).
   */
  private showMenuWidth(): void {
    const html = document.documentElement;
    html.classList.toggle('yc-menu-open', this.isSidebarOpen);
    html.classList.toggle('yc-menu-rail', !this.isSidebarOpen);
  }

  closeSidebar() {
    this.sidebar?.closeSidebar();
  }

  toggleSidebar() {
    this.sidebar?.toggleSidebar();
  }
}
