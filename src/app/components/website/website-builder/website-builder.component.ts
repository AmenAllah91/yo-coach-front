import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { Component, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { CustomDomainCheck, WebsiteService } from '../../../service/website.service';
import { WebsiteBuilderStateService } from '../../../service/website-builder-state.service';
import { UsersService } from '../../../service/users.service';
import { DocumentService } from '../../../service/document.service';
import { CoachSettingsService } from '../../../service/coach-settings.service';
import { BrandingLockBannerComponent } from 'app/components/branding-lock-banner/branding-lock-banner.component';
import { CHECKOUT_PATH } from 'app/template/layout/sidebar/sidebar.component';
import { PlanPreviewService } from 'app/service/plan-preview.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { toWebsiteVideoEmbedUrl } from '../models/website-video';
import { WebsiteAiDialogComponent } from '../website-ai-dialog/website-ai-dialog.component';
import { hasWebsiteTexts, mergeWebsiteAiDraft } from '../models/website-ai';
import { PAGE_LANGUAGES, PAGE_LANGUAGE_NAMES, PageLanguage, pageLanguage } from '../models/page-language';
import { WebsiteAiDraft, WebsiteAssistantDraft } from '../../../service/website.service';
import { AssistantSignalService } from '../../../service/assistant-signal.service';
import { AiQuotaService, AiQuotaStatus, quotaOf } from 'app/service/ai-quota.service';
import {
  ButtonStyle, EMPTY_SOCIAL_LINKS, FontPairing, HeroBackground, HeroLayout, Radius, SECTION_KEYS, SectionKey, SiteColors,
  SiteMode, SocialLinks, StatItem, THEME_PRESETS, ThemePreset, WebsiteDesign, ensureWebsiteFontsLoaded, normalizeDesign,
  readableTextOn, ServicesStyle, TestimonialsStyle,
} from '../models/website-design';
import { PhotoPalette, contrastRatio, dominantColors, palettesFromColors, readImagePixels } from '../models/photo-palette';
import { FaqItem } from '../models/website-models';
import { IfFeatureOnDirective } from '@shared/feature-switch/if-feature-on.directive';
import { FenkoAskButtonComponent } from '../../yomate/fenko-ask-button.component';
import { WebsiteWizardComponent, WizardResult } from '../website-wizard/website-wizard.component';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { YoMateService } from 'app/service/yomate.service';
import { WEBSITE_PHOTO_PICK_LIMIT, WEBSITE_PHOTO_SEND_LIMIT, shrinkWebsitePhoto } from '@shared/website-photo';
import { goBackInApp } from '../../../service/back-navigation.service';

type DescriptionBlockType = 'text' | 'heading' | 'image';

export type BuilderSection =
  | 'address' | 'domain' | 'theme' | 'sections' | 'profile' | 'video' | 'description' | 'stats' | 'results' | 'services'
  | 'certificates' | 'testimonials' | 'faq' | 'social' | 'announcement' | 'cta' | 'leadForm' | 'tracking';

interface DescriptionBlock {
  id: string;
  type: DescriptionBlockType;
  content: string;
}

interface ProfileSection {
  image: string;
  fullName: string;
  title: string;
  slogan: string;
  bio: string;
  /** Assistant (2026-12-20): logo in the top bar of the page. */
  logo?: string;
}

interface VideoSection {
  url: string;
}

interface AnnouncementSection {
  enabled: boolean;
  message: string;
  bgColor: string;
  textColor: string;
}

interface CtaSection {
  enabled: boolean;
  label: string;
  sticky: boolean;
}

interface LeadFieldsSection {
  firstName: boolean;
  lastName: boolean;
  email: boolean;
  phone: boolean;
  buttonLabel: string;
}

interface ResultItem {
  beforeImage: string;
  afterImage: string;
  text: string;
}

interface ServiceItem {
  image: string;
  title: string;
  price: string;
  description: string;
}

interface CertificateItem {
  image: string;
  title: string;
  organization: string;
  year: string;
}

interface TestimonialItem {
  author: string;
  rating: number;
  text: string;
}

interface NavItem { key: BuilderSection; label: string; icon: string; }

/** One choice of a design option, shown as a small card. */
interface DesignOption<T extends string> { value: T; label: string; hint?: string; }

/** Same list as the API (CoachWebsiteServiceImpl.RESERVED_SLUGS): these subdomains belong to the platform. */
const RESERVED_SLUGS = new Set([
  'www', 'app', 'api', 'account', 'admin', 'integration', 'login', 'login-int', 'auth', 'mail', 'smtp',
  'minio', 'minio-int', 'minio-console', 'minio-console-int', 'static', 'assets', 'cdn', 'support', 'help',
  'blog', 'status', 'yocoach', 'yo-coach', 'test', 'staging', 'dev', 'monsite', 'sites',
]);

/** Sites saved with the first four themes: the preset whose look is the closest, so the picker shows a selection. */
const LEGACY_PRESET: Record<string, string> = { elegance: 'editorial', dynamic: 'energy', trust: 'prestige', serenity: 'nature' };

const DOMAIN_PATTERN = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Builder of the coach's public website: one section edited at a time, saved explicitly. */
@Component({
  selector: 'app-yo-coach-builder',
  standalone: true,
  imports: [IfFeatureOnDirective, CommonModule, FormsModule, FeatherModule, RouterModule, TranslateModule, BrandingLockBannerComponent, WebsiteAiDialogComponent, WebsiteWizardComponent, FenkoAskButtonComponent],
  templateUrl: './website-builder.component.html',
  styleUrls: ['./website-builder.component.scss']
})
export class WebsiteBuilderComponent implements OnInit, OnDestroy {

  constructor(
    private router: Router,
    private sanitizer: DomSanitizer,
    private websiteService: WebsiteService,
    private builderState: WebsiteBuilderStateService,
    private userService: UsersService,
    private documentService: DocumentService,
    private coachSettingsService: CoachSettingsService,
    protected subscriptionState: CoachSubscriptionStateService,
    private translate: TranslateService,
    private aiQuotas: AiQuotaService,
    private planPreview: PlanPreviewService,
  ) {}

  // --- Pro preview (2026-12-20) --------------------------------------------------------------------------------------
  // A coach whose plan has no website builds it anyway and sees it; it is kept as a draft for them alone (saved by
  // itself every few seconds). « Mettre en ligne » needs the plan. Once on the plan, the draft opens in the builder and
  // the normal save puts it online.
  /** The builder shows the coach's draft of the preview (a coach now on the plan: « Enregistrer » puts it online). */
  previewDraftLoaded = false;
  private builderReady = false;
  private previewDraftRead = false;
  private previewDraftContent: Record<string, any> | null = null;
  private lastDraftSnapshot = '';
  private draftTimer?: ReturnType<typeof setInterval>;

  private loadPreviewDraft(): void {
    this.planPreview.get('website').subscribe({
      next: (draft) => {
        this.previewDraftContent = draft?.content || null;
        this.previewDraftRead = true;
        this.applyPreviewDraft();
      },
      error: () => { this.previewDraftRead = true; this.applyPreviewDraft(); },
    });
  }

  /** The site (or the coach's profile) is on screen: the draft can go over it. */
  private markBuilderReady(): void {
    this.builderReady = true;
    this.applyPreviewDraft();
    this.applyAssistantDraft(); // ChatGPT / Claude's draft arrived before the site was on screen
  }

  private applyPreviewDraft(): void {
    if (!this.builderReady || !this.previewDraftRead) return;
    const content = this.previewDraftContent;
    this.previewDraftContent = null;
    if (content && Object.keys(content).length) {
      // Only what the coach builds: the state of the address and of the domain stays the one of the saved site.
      this.populateCommon(content);
      this.video.url = content['videoUrl'] || content['video']?.url || '';
      if (typeof content['published'] === 'boolean') this.published = content['published'];
      this.previewDraftLoaded = true;
    }
    this.lastDraftSnapshot = this.snapshot();
  }

  private previewContent(): Record<string, any> {
    return { ...this.payload(), videoUrl: this.video.url };
  }

  /** Locked plan: what changed since the last time is kept. */
  saveDraftNow(): void {
    if (!this.brandingLocked || this.loading || !this.builderReady || !this.previewDraftRead) return;
    const snap = this.snapshot();
    if (snap === this.lastDraftSnapshot) return;
    this.lastDraftSnapshot = snap;
    this.planPreview.save('website', this.previewContent()).subscribe({
      error: () => (this.lastDraftSnapshot = ''),
    });
  }

  /** « Mettre en ligne (plan Pro) »: the draft is kept, then the plans. */
  goPublishWithPro(): void {
    this.saveDraftNow();
    this.router.navigateByUrl(CHECKOUT_PATH);
  }

  ngOnDestroy(): void {
    clearInterval(this.draftTimer);
    this.assistantSignal?.unsubscribe();
    window.removeEventListener('focus', this.onPageBack);
    document.removeEventListener('visibilitychange', this.onPageBack);
    this.saveDraftNow();
  }

  /** IA-21: the AI website (questions in a dialog, draft put in the builder, nothing saved). */
  @ViewChild(WebsiteAiDialogComponent) aiDialog?: WebsiteAiDialogComponent;
  aiQuota: AiQuotaStatus | null = null;
  /** The texts on screen come from the AI and are not saved yet (banner). */
  aiApplied = false;

  get aiHasTexts(): boolean {
    return hasWebsiteTexts({ profile: this.profile, services: this.services, cta: this.cta, descriptionBlocks: this.descriptionBlocks });
  }

  /** Language of the page's fixed labels, chosen by the coach. A new site starts in the coach's app language. */
  language: PageLanguage = 'fr';
  readonly pageLanguages = PAGE_LANGUAGES;
  readonly pageLanguageNames = PAGE_LANGUAGE_NAMES;

  openAi(): void { this.aiDialog?.open(); }

  // ---- Top bar (2026-12-26): Fenko, « Voir », « Enregistrer »; the rest in « ⋯ ». ----
  private readonly featureSwitches = inject(FeatureSwitchService);
  private readonly teamSpace = inject(TeamSpaceService);
  private readonly yomate = inject(YoMateService);
  moreOpen = false;

  /** Fenko (the chat paid with credits) makes the site; shown like its chat: the owner only, while YoCoach has it on. */
  get yomateOn(): boolean {
    return !this.teamSpace.isTeamSpace() && this.featureSwitches.isOn('ai.yomate');
  }

  openYoMate(): void {
    this.yomate.openChat(this.hasSavedSite ? '' : this.translate.instant('YOMATE.SUGGEST_SITE'));
  }

  /** « Voir » opens the site on the internet when it is there as it is on screen, else the preview. */
  get viewOpensLiveSite(): boolean {
    return !this.brandingLocked && this.hasSavedSite && this.published && !this.dirty;
  }

  openView(): void {
    if (this.viewOpensLiveSite) this.openPublicSite();
    else this.openPreview();
  }

  toggleMore(event: Event): void {
    event.stopPropagation();
    this.moreOpen = !this.moreOpen;
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  closeMore(): void { this.moreOpen = false; }

  /**
   * IA-21: the AI texts replace the coach's texts (photos, name, testimonials, social links... are kept). The design
   * preset is applied; a coach who already saved a site keeps their colors (only the layout, fonts and shapes change).
   */
  applyAiDraft(draft: WebsiteAiDraft): void {
    this.putDraftInPage(draft);
    if (this.aiQuota && this.aiQuota.limit !== null) {
      this.aiQuota = { ...this.aiQuota, used: this.aiQuota.used + 1, remaining: Math.max(0, (this.aiQuota.remaining ?? 0) - 1) };
    }
  }

  /**
   * Website by ChatGPT / Claude (2026-12-20). Since 2026-12-25 there is no « Appliquer » step any more: as soon as the
   * coach's linked AI prepares the site, it is put in the page by itself (even with the page already open, no reload),
   * and « Enregistrer le site » puts it online. « Annuler » gives back what was on screen before.
   */
  assistantDraft: WebsiteAssistantDraft | null = null;
  /** The draft is in the page: it is deleted once the coach saves. */
  assistantApplied = false;
  /** createdAt (or title) of the last draft put in the page: the same draft is never put twice. */
  private assistantDraftKey = '';
  /** What was on screen before the draft, for « Annuler » (lost after the preview: the button then hides). */
  assistantUndo: Record<string, any> | null = null;
  private assistantSignal?: Subscription;
  private readonly assistantSignals = inject(AssistantSignalService);
  private assistantChecking = false;
  private readonly onPageBack = () => { if (document.visibilityState !== 'hidden') this.loadAssistantDraft(); };

  private draftKey(draft: WebsiteAssistantDraft): string {
    return draft.createdAt || draft.title || '';
  }

  /** Looks for a new draft: when the page opens, at the server's live signal, and when the coach comes back to it. */
  private loadAssistantDraft(): void {
    if (this.assistantChecking) return;
    this.assistantChecking = true;
    this.websiteService.getAssistantDraft().subscribe({
      next: (draft) => {
        this.assistantChecking = false;
        if (!draft?.title && !draft?.part) return;
        const key = this.draftKey(draft);
        if (this.assistantApplied && !this.assistantDraftKey) this.assistantDraftKey = key; // back from the preview
        if (key === this.assistantDraftKey) return;
        this.assistantDraft = draft;
        // ChatGPT / Claude already prepared the site: it shows instead of the assistant that opened by itself.
        if (this.wizardOpen && !this.wizardPhotosOnly && !this.route?.snapshot?.queryParamMap?.get('assistant')) {
          this.wizardOpen = false;
        }
        this.applyAssistantDraft();
      },
      error: () => (this.assistantChecking = false),
    });
  }

  /** Puts the waiting draft in the page, once the site is on screen (else at markBuilderReady). */
  applyAssistantDraft(): void {
    const draft = this.assistantDraft;
    if (!draft || !this.builderReady || this.loading || this.saving) return;
    this.assistantUndo = { ...this.payload(), videoUrl: this.video.url };
    // Fenko (2026-12-29): one part changed, made from what the page shows (the saved site or the draft already in
    // it): only that part changes, the rest of the page (and the coach's own changes) stays. Else the whole draft.
    if (draft.part && (!draft.basedOn || draft.basedOn === this.assistantDraftKey)) {
      this.putAssistantPartInPage(draft);
    } else {
      this.putAssistantDraftInPage(draft);
    }
    this.assistantDraftKey = this.draftKey(draft);
    this.assistantDraft = null;
    this.assistantApplied = true;
  }

  /** Same merge as the AI website: texts and design change, photos, name, testimonials... stay. */
  private putAssistantDraftInPage(draft: WebsiteAssistantDraft): void {
    this.putDraftInPage({
      ...draft,
      slogan: draft.slogan || '',
      services: (draft.services || []).map((s) => ({ title: s.title, description: s.description || '', price: s.price || '' })),
      descriptionBlocks: draft.descriptionBlocks || [],
    });
    if (draft.language) this.language = pageLanguage(draft.language);
    if (draft.slug && !this.hasSavedSite) this.siteSlug = draft.slug;
    // Lot 2: the AI chose the whole look; the coach's photo behind the top of the page stays.
    if (draft.design) {
      this.design = normalizeDesign({ ...this.design, ...draft.design, heroImage: this.design.heroImage });
      ensureWebsiteFontsLoaded(this.design.font);
    }
    if (draft.colors) {
      this.colors = { ...this.colors, ...draft.colors };
      this.announcement.bgColor = this.colors.announcementBg;
      this.announcement.textColor = this.colors.announcementText;
    }
    if (draft.stats?.length) this.stats = draft.stats.map((s) => ({ value: s.value, label: s.label }));
    for (const [key, value] of Object.entries(draft.socialLinks || {})) {
      if (value) (this.socialLinks as any)[key] = value;
    }
    if (draft.videoUrl) this.video.url = draft.videoUrl;
    const questions = (draft.faq || []).filter((f) => f?.question?.trim() && f?.answer?.trim());
    if (questions.length) this.faq = questions.map((f) => ({ question: f.question, answer: f.answer }));
    // Fenko (2026-12-25): the photos the coach sent in the chat, in their places.
    if (draft.profileImage) this.profile = { ...this.profile, image: draft.profileImage };
    if (draft.logo) this.profile = { ...this.profile, logo: draft.logo };
    if (draft.heroImage) this.design = normalizeDesign({ ...this.design, heroImage: draft.heroImage });
  }

  /** Fenko (2026-12-29): only the part of the page Fenko changed. */
  private putAssistantPartInPage(draft: WebsiteAssistantDraft): void {
    switch (draft.part) {
      case 'top':
        this.profile = { ...this.profile, title: draft.title || this.profile.title, slogan: draft.slogan ?? this.profile.slogan };
        if (draft.ctaLabel) this.cta = { ...this.cta, enabled: true, label: draft.ctaLabel };
        this.activeSection = 'profile';
        break;
      case 'about':
        this.profile = { ...this.profile, bio: draft.bio ?? this.profile.bio };
        this.descriptionBlocks = [
          ...this.descriptionBlocks.filter((b) => b.type !== 'text'),
          ...(draft.descriptionBlocks || []).map((content) => ({ id: this.generateId(), type: 'text' as const, content })),
        ];
        this.activeSection = 'description';
        break;
      case 'services':
        this.services = (draft.services || []).map((s, i) => ({ image: this.services[i]?.image || '', title: s.title,
          description: s.description || '', price: s.price || '' }));
        this.activeSection = 'services';
        break;
      case 'faq':
        this.faq = (draft.faq || []).filter((f) => f?.question?.trim() && f?.answer?.trim())
          .map((f) => ({ question: f.question, answer: f.answer }));
        this.activeSection = 'faq';
        break;
      case 'stats':
        this.stats = (draft.stats || []).map((s) => ({ value: s.value, label: s.label }));
        this.activeSection = 'stats';
        break;
      case 'links':
        this.socialLinks = { ...EMPTY_SOCIAL_LINKS, ...(draft.socialLinks || {}) } as SocialLinks;
        this.video.url = draft.videoUrl || '';
        this.activeSection = 'social';
        break;
      case 'look':
        if (draft.design) {
          this.design = normalizeDesign({ ...this.design, ...draft.design, heroImage: this.design.heroImage });
          ensureWebsiteFontsLoaded(this.design.font);
        }
        if (draft.colors) {
          this.colors = { ...this.colors, ...draft.colors };
          this.announcement.bgColor = this.colors.announcementBg;
          this.announcement.textColor = this.colors.announcementText;
        }
        this.activeSection = 'theme';
        break;
    }
  }

  /** « Annuler »: what was on screen before comes back, and ChatGPT / Claude's draft is thrown away. */
  undoAssistantDraft(): void {
    if (this.assistantUndo) {
      this.populateCommon(this.assistantUndo);
      this.video.url = this.assistantUndo['videoUrl'] || '';
    }
    this.assistantUndo = null;
    this.assistantApplied = false;
    this.websiteService.deleteAssistantDraft().subscribe({ error: () => {} });
  }

  private putDraftInPage(draft: WebsiteAiDraft): void {
    const merged = mergeWebsiteAiDraft(
      { profile: this.profile, services: this.services, cta: this.cta, descriptionBlocks: this.descriptionBlocks },
      draft, () => this.generateId());
    this.profile = merged.profile;
    this.services = merged.services;
    this.cta = merged.cta;
    this.descriptionBlocks = merged.descriptionBlocks;
    const preset = this.presets.find((p) => p.key === draft.preset);
    if (preset) {
      if (this.hasSavedSite) {
        this.selectedPresetKey = preset.key;
        this.design = { ...this.design, ...preset.design };
        ensureWebsiteFontsLoaded(this.design.font);
      } else {
        this.applyPreset(preset);
      }
    }
    this.aiApplied = true;
    this.activeSection = 'profile';
  }

  private loadAiQuota(): void {
    this.aiQuotas.overview().subscribe({
      next: (overview) => (this.aiQuota = quotaOf(overview, 'ai.website')),
      error: () => (this.aiQuota = null), // the server still checks the quota when generating
    });
  }

  /** SUB-27/29: the whole website is a paid feature. Visible, but nothing can be changed during the trial. */
  brandingLocked = false;

  /** A domain of the coach's own does not open yet (no Cloudflare setup): the step is hidden until it works. */
  readonly customDomainEnabled = false;

  readonly navGroups: { title: string; items: NavItem[] }[] = [
    {
      title: 'WB_GROUP_SETUP',
      items: [
        { key: 'address', label: 'WB_SECTION_ADDRESS', icon: 'link' },
        ...(this.customDomainEnabled ? [{ key: 'domain' as BuilderSection, label: 'WB_SECTION_DOMAIN', icon: 'globe' }] : []),
        { key: 'theme', label: 'WB_SECTION_THEME', icon: 'droplet' },
        { key: 'sections', label: 'WB_SECTION_LAYOUT', icon: 'layout' },
      ],
    },
    {
      title: 'WB_GROUP_CONTENT',
      items: [
        { key: 'profile', label: 'PROFILE', icon: 'user' },
        { key: 'video', label: 'VIDEO', icon: 'video' },
        { key: 'description', label: 'DESCRIPTION', icon: 'align-left' },
        { key: 'stats', label: 'WB_SECTION_STATS', icon: 'bar-chart-2' },
        { key: 'services', label: 'SERVICES', icon: 'briefcase' },
        { key: 'results', label: 'WEBSITE_RESULTS', icon: 'trending-up' },
        { key: 'certificates', label: 'CERTIFICATES', icon: 'award' },
        { key: 'testimonials', label: 'TESTIMONIALS', icon: 'message-square' },
        { key: 'faq', label: 'WB_FAQ_EYEBROW', icon: 'help-circle' },
        { key: 'social', label: 'WB_SECTION_SOCIAL', icon: 'share-2' },
      ],
    },
    {
      title: 'WB_GROUP_CONVERSION',
      items: [
        { key: 'leadForm', label: 'WB_SECTION_LEAD_FORM', icon: 'inbox' },
        { key: 'cta', label: 'ACTION_BUTTON', icon: 'mouse-pointer' },
        { key: 'announcement', label: 'ANNOUNCEMENT_BAR', icon: 'volume-2' },
        { key: 'tracking', label: 'WB_SECTION_TRACKING', icon: 'activity' },
      ],
    },
  ];

  readonly presets: ThemePreset[] = THEME_PRESETS;
  readonly sectionKeys: SectionKey[] = SECTION_KEYS;

  readonly layoutOptions: DesignOption<HeroLayout>[] = [
    { value: 'split', label: 'WB_LAYOUT_SPLIT', hint: 'WB_LAYOUT_SPLIT_HINT' },
    { value: 'centered', label: 'WB_LAYOUT_CENTERED', hint: 'WB_LAYOUT_CENTERED_HINT' },
    { value: 'cover', label: 'WB_LAYOUT_COVER', hint: 'WB_LAYOUT_COVER_HINT' },
    { value: 'card', label: 'WB_LAYOUT_CARD', hint: 'WB_LAYOUT_CARD_HINT' },
  ];
  readonly fontOptions: DesignOption<FontPairing>[] = [
    { value: 'modern', label: 'WB_FONT_MODERN', hint: 'Inter' },
    { value: 'editorial', label: 'WB_FONT_EDITORIAL', hint: 'Playfair Display' },
    { value: 'bold', label: 'WB_FONT_BOLD', hint: 'Montserrat' },
    { value: 'friendly', label: 'WB_FONT_FRIENDLY', hint: 'Nunito' },
    { value: 'classic', label: 'WB_FONT_CLASSIC', hint: 'Cormorant' },
  ];
  readonly radiusOptions: DesignOption<Radius>[] = [
    { value: 'sharp', label: 'WB_RADIUS_SHARP' },
    { value: 'soft', label: 'WB_RADIUS_SOFT' },
    { value: 'round', label: 'WB_RADIUS_ROUND' },
  ];
  readonly buttonOptions: DesignOption<ButtonStyle>[] = [
    { value: 'square', label: 'WB_BTN_SQUARE' },
    { value: 'rounded', label: 'WB_BTN_ROUNDED' },
    { value: 'pill', label: 'WB_BTN_PILL' },
  ];
  readonly modeOptions: DesignOption<SiteMode>[] = [
    { value: 'light', label: 'WB_MODE_LIGHT' },
    { value: 'dark', label: 'WB_MODE_DARK' },
  ];
  readonly heroBackgroundOptions: DesignOption<HeroBackground>[] = [
    { value: 'solid', label: 'WB_HERO_SOLID' },
    { value: 'gradient', label: 'WB_HERO_GRADIENT' },
    { value: 'image', label: 'WB_HERO_IMAGE' },
  ];
  /** Lot 2 (2026-12-20): how the services and the reviews are drawn, chosen in one click. */
  readonly servicesStyleOptions: DesignOption<ServicesStyle>[] = [
    { value: 'cards', label: 'WB_SERVICES_STYLE_CARDS', hint: 'WB_SERVICES_STYLE_CARDS_HINT' },
    { value: 'list', label: 'WB_SERVICES_STYLE_LIST', hint: 'WB_SERVICES_STYLE_LIST_HINT' },
    { value: 'pricing', label: 'WB_SERVICES_STYLE_PRICING', hint: 'WB_SERVICES_STYLE_PRICING_HINT' },
  ];
  readonly testimonialsStyleOptions: DesignOption<TestimonialsStyle>[] = [
    { value: 'grid', label: 'WB_REVIEWS_STYLE_GRID', hint: 'WB_REVIEWS_STYLE_GRID_HINT' },
    { value: 'carousel', label: 'WB_REVIEWS_STYLE_CAROUSEL', hint: 'WB_REVIEWS_STYLE_CAROUSEL_HINT' },
    { value: 'quote', label: 'WB_REVIEWS_STYLE_QUOTE', hint: 'WB_REVIEWS_STYLE_QUOTE_HINT' },
  ];
  /** Questions a visitor often asks: one click adds the question, the coach writes the answer. */
  readonly faqSuggestions = ['WB_FAQ_SUGGEST_1', 'WB_FAQ_SUGGEST_2', 'WB_FAQ_SUGGEST_3', 'WB_FAQ_SUGGEST_4', 'WB_FAQ_SUGGEST_5', 'WB_FAQ_SUGGEST_6'];
  static readonly MAX_FAQ = 12;

  activeSection: BuilderSection = 'profile';
  siteSlug = '';
  published = true;
  /** The coach already has a saved website (its public address works). */
  hasSavedSite = false;
  loading = true;
  saving = false;
  saveError = '';
  savedRecently = false;
  uploadingCount = 0;
  uploadError = '';
  private savedSnapshot = '';
  private embedSource: string | null = null;
  private embedUrl: SafeResourceUrl | null = null;
  private savedTimer?: ReturnType<typeof setTimeout>;

  /** Preset the coach started from (saved as themeKey); the options below can then differ from it. */
  selectedPresetKey = THEME_PRESETS[0].key;
  design: WebsiteDesign = normalizeDesign(null);
  colors: SiteColors = { ...THEME_PRESETS[0].colors };
  socialLinks: SocialLinks = { ...EMPTY_SOCIAL_LINKS };
  stats: StatItem[] = [];

  /** Meta Pixel id as typed (or the whole code copied from Meta: the id is read from it). */
  metaPixelId = '';

  /** Custom domain, as typed; the saved one and its state come from the API. */
  customDomain = '';
  savedCustomDomain = '';
  customDomainStatus: 'PENDING' | 'VERIFIED' | '' = '';
  customDomainToken = '';
  customDomainTarget = 'sites.yo-coach.app';
  publicHost = 'yo-coach.app';
  domainCheck: CustomDomainCheck | null = null;
  verifyingDomain = false;
  domainError = '';
  copiedValue = '';

  // ---------- Assistant « Mon site en 5 minutes » (2026-12-20) ----------

  wizardOpen = false;
  wizardPhotosOnly = false;
  /** The photos sent from ChatGPT / Claude's link are saved: the coach goes back to the conversation. */
  wizardPhotosSaved = false;
  private readonly route = inject(ActivatedRoute, { optional: true });
  /** The wizard opens by itself for a coach without a site (once per visit). */
  private wizardOffered = false;

  openWizard(photosOnly = false): void {
    this.wizardPhotosOnly = photosOnly;
    this.wizardOpen = true;
    this.wizardOffered = true;
  }

  private offerWizard(): void {
    const asked = this.route?.snapshot?.queryParamMap?.get('assistant');
    if (asked) { this.openWizard(asked === 'photos'); return; }
    if (!this.hasSavedSite && !this.assistantDraft && !this.wizardOffered) this.openWizard(false);
  }

  applyWizard(result: WizardResult): void {
    this.wizardOpen = false;
    if (result.photo) this.profile.image = result.photo;
    if (result.logo) this.profile = { ...this.profile, logo: result.logo };
    this.certificates.push(...result.diplomas.map((d) => ({ image: d.image, title: d.title.trim(), organization: '', year: '' })));
    this.results.push(...result.pairs.map((p) => ({ beforeImage: p.before, afterImage: p.after, text: '' })));

    if (result.photosOnly) {
      // A site made only of photos waits offline for the texts of ChatGPT / Claude.
      if (!this.hasSavedSite) this.published = false;
      this.wizardPhotosSaved = true;
      this.saveWebsite();
      return;
    }

    const t = result.texts!;
    const look = result.look!;
    if (result.fullName) this.profile.fullName = result.fullName;
    if (result.language) this.language = result.language;
    const merged = mergeWebsiteAiDraft(
      { profile: this.profile, services: this.services, cta: this.cta, descriptionBlocks: this.descriptionBlocks },
      { title: t.title, slogan: t.slogan, bio: t.bio, services: t.services, ctaLabel: t.ctaLabel, descriptionBlocks: t.blocks,
        preset: look.presetKey } as WebsiteAiDraft,
      () => this.generateId());
    this.profile = merged.profile;
    this.services = merged.services;
    this.cta = merged.cta;
    this.descriptionBlocks = merged.descriptionBlocks;
    this.faq = t.faq.map((f) => ({ ...f }));
    if (t.stats.length) this.stats = t.stats.map((s) => ({ ...s }));
    const links = result.socialLinks || {};
    for (const [key, value] of Object.entries(links)) {
      if (value) (this.socialLinks as any)[key] = value;
    }
    this.selectedPresetKey = look.presetKey;
    this.design = normalizeDesign({ ...this.design, ...look.design, heroImage: this.design.heroImage });
    ensureWebsiteFontsLoaded(this.design.font);
    this.colors = { ...look.colors };
    this.announcement.bgColor = look.colors.announcementBg;
    this.announcement.textColor = look.colors.announcementText;
    this.activeSection = 'profile';
    if (result.publish) {
      this.published = true;
      this.saveWebsite();
    }
  }

  onLogoSelected(event: Event): void {
    const file = this.pickImage(event);
    if (file) this.uploadWebsiteImage(file, (url) => (this.profile = { ...this.profile, logo: url }));
  }

  ngOnInit(): void {
    // IA-23: the website has its own yes / no in the plan (no longer the same lock as the app colors).
    this.subscriptionState.websiteLocked().subscribe((locked) => (this.brandingLocked = locked));
    this.loadWebsiteOrUserData();
    this.draftTimer = setInterval(() => this.saveDraftNow(), 4000);
    this.loadAiQuota();
    this.loadAssistantDraft();
    // The coach asks ChatGPT / Claude in another tab or window: the server tells this page at once (live signal), and
    // the page also looks again when the coach comes back to it (connection lost meanwhile).
    window.addEventListener('focus', this.onPageBack);
    document.addEventListener('visibilitychange', this.onPageBack);
    this.assistantSignal = this.assistantSignals.on('WEBSITE').subscribe(() => this.loadAssistantDraft());
  }

  goBack(): void { goBackInApp('/coach-dashboard'); }

  loadWebsiteOrUserData(): void {
    const saved = this.builderState.getDraft();

    if (saved) {
      // Back from the preview: the edits are kept, and so is what was last saved (to show unsaved changes).
      this.populateFromDraft(saved);
      this.savedSnapshot = saved.savedSnapshot || '';
      this.hasSavedSite = !!saved.hasSavedSite;
      this.published = saved.published !== false;
      this.activeSection = saved.activeSection || this.activeSection;
      this.assistantApplied = !!saved.assistantApplied;
      this.assistantDraftKey = saved.assistantDraftKey || '';
      this.previewDraftLoaded = !!saved.previewDraftLoaded;
      this.builderState.clearDraft();
      this.loading = false;
      // Back from the preview: what is on screen is newer than the kept draft, and is kept at the next tick.
      this.previewDraftRead = true;
      this.builderReady = true;
      this.loadPublicProfilePhoto();
      return;
    }

    this.loadPreviewDraft();
    this.websiteService.getMyWebsite().subscribe({
      next: (website) => {
        if (website) {
          this.populateFromWebsite(website);
          this.hasSavedSite = true;
          this.published = website.published !== false;
          this.savedSnapshot = this.snapshot();
          this.loading = false;
          this.markBuilderReady();
          this.loadPublicProfilePhoto();
          this.offerWizard();
        } else {
          this.loadUserProfile();
        }
      },
      error: () => {
        this.loadUserProfile();
      }
    });
  }

  populateFromDraft(saved: any): void {
    this.populateCommon(saved);
    this.video.url = saved.videoUrl || '';
    this.savedCustomDomain = saved.savedCustomDomain || '';
    this.customDomainStatus = saved.customDomainStatus || '';
    this.customDomainToken = saved.customDomainToken || '';
    this.customDomainTarget = saved.customDomainTarget || this.customDomainTarget;
    this.publicHost = saved.publicHost || this.publicHost;
  }

  populateFromWebsite(site: any): void {
    this.populateCommon(site);
    this.video.url = site.video?.url || '';
    // The email box used to do nothing: a website saved with it unchecked still asks for an email, as before.
    if (!this.leadFields.email && !this.leadFields.phone) this.leadFields = { ...this.leadFields, email: true };
    this.savedCustomDomain = site.customDomain || '';
    this.customDomainStatus = site.customDomainStatus || '';
    this.customDomainToken = site.customDomainToken || '';
    this.customDomainTarget = site.customDomainTarget || this.customDomainTarget;
    this.publicHost = site.publicHost || this.publicHost;
  }

  /** Fields the saved site and the preview draft share. */
  private populateCommon(data: any): void {
    this.siteSlug = data.slug || this.siteSlug;
    this.selectedPresetKey = this.presets.some((p) => p.key === data.themeKey)
      ? data.themeKey : (LEGACY_PRESET[data.themeKey] || this.selectedPresetKey);
    this.design = normalizeDesign(data.design, data.themeKey);
    ensureWebsiteFontsLoaded(this.design.font);

    this.profile = data.profile || this.profile;
    this.descriptionBlocks = data.descriptionBlocks || [];
    this.announcement = data.announcement || this.announcement;
    this.cta = data.cta || this.cta;
    this.leadFields = data.leadFields || this.leadFields;
    this.colors = data.colors || this.colors;
    this.socialLinks = { ...EMPTY_SOCIAL_LINKS, ...(data.socialLinks || {}) };
    this.stats = Array.isArray(data.stats) ? data.stats.map((s: any) => ({ value: s?.value || '', label: s?.label || '' })) : [];
    this.customDomain = data.customDomain || '';
    this.metaPixelId = data.metaPixelId || '';
    this.language = pageLanguage(data.language);
    this.services = data.services || [];
    this.results = data.results || [];
    this.certificates = data.certificates || [];
    this.testimonials = data.testimonials || [];
    this.faq = Array.isArray(data.faq) ? data.faq.map((f: any) => ({ question: f?.question || '', answer: f?.answer || '' })) : [];
  }

  loadUserProfile(): void {
    this.language = pageLanguage(this.translate.currentLang);
    this.userService.getUserById(sessionStorage.getItem('userId')).subscribe({
      next: (user) => {
        const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
        this.profile.fullName = fullName;
        // get(), not instant(): on a fresh load the language file may still be on its way.
        this.translate.get('WB_DEFAULT_TITLE').subscribe((title) => { if (!this.profile.title) this.profile.title = title; });
        this.siteSlug = this.normalizeSlug(fullName || user.login || '');

        const avatarUrl = user.avatarUrl?.trim();
        this.profile.image = avatarUrl && avatarUrl.toLowerCase() !== 'not found' ? avatarUrl : '';
        this.savedSnapshot = '';
        this.loading = false;
        this.markBuilderReady();
        this.loadPublicProfilePhoto();
        this.offerWizard();
      },
      error: () => { this.loading = false; this.markBuilderReady(); },
    });
  }

  private loadPublicProfilePhoto(): void {
    this.coachSettingsService.loadConfig(true).subscribe({
      next: config => {
        const publicPhoto = config.publicProfile?.photoUrl?.trim();
        if (publicPhoto && !this.profile.image) this.profile.image = publicPhoto;
      },
      error: () => {}
    });
  }

  descriptionBlocks: DescriptionBlock[] = [];

  profile: ProfileSection = {
    image: '',
    fullName: '',
    title: '',
    slogan: '',
    bio: '',
  };

  video: VideoSection = { url: '' };

  announcement: AnnouncementSection = {
    enabled: false,
    message: '',
    bgColor: THEME_PRESETS[0].colors.announcementBg,
    textColor: THEME_PRESETS[0].colors.announcementText,
  };

  cta: CtaSection = {
    enabled: true,
    label: '',
    sticky: false
  };

  leadFields: LeadFieldsSection = {
    firstName: true,
    lastName: true,
    email: true,
    phone: true,
    buttonLabel: ''
  };

  // A new website starts empty: example testimonials, certificates or prices must never be published by mistake.
  results: ResultItem[] = [];
  services: ServiceItem[] = [];
  certificates: CertificateItem[] = [];
  testimonials: TestimonialItem[] = [];
  faq: FaqItem[] = [];

  setSection(section: BuilderSection): void {
    this.activeSection = section;
    if (window.innerWidth < 900) {
      setTimeout(() => document.querySelector('.wb-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    }
  }

  /** Short summary shown next to a section in the menu (a count, or nothing). */
  sectionMeta(section: BuilderSection): string {
    switch (section) {
      case 'services': return this.services.length ? `${this.services.length}` : '';
      case 'results': return this.results.length ? `${this.results.length}` : '';
      case 'certificates': return this.certificates.length ? `${this.certificates.length}` : '';
      case 'testimonials': return this.testimonials.length ? `${this.testimonials.length}` : '';
      case 'faq': return this.filledFaq().length ? `${this.filledFaq().length}` : '';
      case 'description': return this.filledBlocks().length ? `${this.filledBlocks().length}` : '';
      case 'stats': return this.filledStats().length ? `${this.filledStats().length}` : '';
      case 'social': { const n = this.socialCount; return n ? `${n}` : ''; }
      default: return '';
    }
  }

  /** Whether a section has what the page needs (a dot in the menu tells the coach what is left). */
  sectionDone(section: BuilderSection): boolean {
    switch (section) {
      case 'address': return !this.slugError;
      case 'domain': return !this.customDomain.trim() || this.customDomainStatus === 'VERIFIED';
      case 'theme': return true;
      case 'sections': return true;
      case 'profile': return !!(this.profile.fullName?.trim() && this.profile.title?.trim() && this.profile.bio?.trim());
      case 'video': return !!this.videoEmbedUrl;
      case 'description': return this.filledBlocks().length > 0;
      case 'stats': return this.filledStats().length > 0;
      case 'services': return this.services.length > 0;
      case 'results': return this.results.length > 0;
      case 'certificates': return this.certificates.length > 0;
      case 'testimonials': return this.testimonials.length > 0;
      case 'faq': return this.filledFaq().length > 0;
      case 'social': return this.socialCount > 0;
      case 'leadForm': return this.leadFields.email || this.leadFields.phone;
      case 'cta': return this.cta.enabled;
      case 'announcement': return this.announcement.enabled && !!this.announcement.message.trim();
      case 'tracking': return !!this.normalizedPixelId && !this.metaPixelError;
    }
  }

  get completion(): number {
    const keys: BuilderSection[] = ['profile', 'description', 'services', 'results', 'testimonials', 'video', 'social'];
    return Math.round(keys.filter((key) => this.sectionDone(key)).length / keys.length * 100);
  }

  get socialCount(): number {
    return Object.values(this.socialLinks).filter((v) => !!v?.trim()).length;
  }

  // ---------- Design ----------

  get selectedPreset(): ThemePreset {
    return this.presets.find((p) => p.key === this.selectedPresetKey) ?? this.presets[0];
  }

  /** The preset fills the look; the coach's own hero photo and the order of the sections are kept. */
  applyPreset(preset: ThemePreset): void {
    this.selectedPresetKey = preset.key;
    this.design = { ...this.design, ...preset.design };
    this.colors = { ...preset.colors };
    this.announcement.bgColor = preset.colors.announcementBg;
    this.announcement.textColor = preset.colors.announcementText;
    ensureWebsiteFontsLoaded(this.design.font);
  }

  resetThemeColors(): void {
    this.colors = { ...this.selectedPreset.colors };
  }

  setDesign<K extends keyof WebsiteDesign>(key: K, value: WebsiteDesign[K]): void {
    this.design = { ...this.design, [key]: value };
    if (key === 'font') ensureWebsiteFontsLoaded(value as FontPairing);
  }

  /** Text color that reads on a color (for the swatches and samples). */
  readableOn(color: string): string { return readableTextOn(color); }

  // ---------- Colors from the photo (lot 2) ----------

  photoPalettes: PhotoPalette[] = [];
  readingPhoto = false;
  /** '' | 'none' (no color in the photo) | 'blocked' (the saved photo cannot be read: pick it again). */
  photoPaletteProblem: '' | 'none' | 'blocked' = '';

  /** The text is hard to read on the page background (shown under the colors, the coach decides). */
  get textHardToRead(): boolean {
    return /^#[0-9a-f]{6}$/i.test(this.colors.text || '') && /^#[0-9a-f]{6}$/i.test(this.colors.background || '')
      && contrastRatio(this.colors.text, this.colors.background) < 4.5;
  }

  /** Palettes from the profile photo already on the page. */
  colorsFromPhoto(): void {
    if (!this.profile.image) return;
    this.readPalettes(this.profile.image, true);
  }

  /** A photo picked only to read its colors (nothing is sent). */
  onPalettePhotoSelected(event: Event): void {
    const file = this.pickImage(event);
    if (file) this.readPalettes(file, true);
  }

  private readPalettes(source: string | Blob, tellProblems: boolean): void {
    this.readingPhoto = true;
    this.photoPaletteProblem = '';
    readImagePixels(source).then((pixels) => {
      this.readingPhoto = false;
      this.photoPalettes = palettesFromColors(dominantColors(pixels));
      if (!this.photoPalettes.length && tellProblems) this.photoPaletteProblem = 'none';
    }).catch(() => {
      this.readingPhoto = false;
      if (tellProblems) this.photoPaletteProblem = 'blocked';
    });
  }

  applyPhotoPalette(palette: PhotoPalette): void {
    this.colors = { ...palette.colors };
    this.announcement.bgColor = palette.colors.announcementBg;
    this.announcement.textColor = palette.colors.announcementText;
    this.setDesign('mode', palette.mode);
  }

  isPhotoPaletteApplied(palette: PhotoPalette): boolean {
    return this.colors.primary === palette.colors.primary && this.colors.background === palette.colors.background
      && this.colors.accent === palette.colors.accent;
  }

  // ---------- Questions (lot 2) ----------

  get canAddFaq(): boolean { return this.faq.length < WebsiteBuilderComponent.MAX_FAQ; }

  /** Suggestions not yet in the list. */
  get unusedFaqSuggestions(): string[] {
    const asked = new Set(this.faq.map((f) => f.question.trim()));
    return this.faqSuggestions.filter((key) => !asked.has(this.translate.instant(key)));
  }

  addFaq(questionKey?: string): void {
    if (!this.canAddFaq) return;
    this.faq.push({ question: questionKey ? this.translate.instant(questionKey) : '', answer: '' });
  }

  removeFaq(index: number): void { this.faq.splice(index, 1); }

  moveFaq(index: number, step: number): void {
    const target = index + step;
    if (target < 0 || target >= this.faq.length) return;
    [this.faq[index], this.faq[target]] = [this.faq[target], this.faq[index]];
  }

  private filledFaq(): FaqItem[] {
    return this.faq.filter((f) => f.question?.trim() && f.answer?.trim())
      .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }));
  }

  onHeroImageSelected(event: Event): void {
    const file = this.pickImage(event);
    if (file) this.uploadWebsiteImage(file, url => this.setDesign('heroImage', url));
  }

  removeHeroImage(): void { this.setDesign('heroImage', ''); }

  // ---------- Sections order ----------

  sectionHidden(key: SectionKey): boolean { return this.design.hiddenSections.includes(key); }

  toggleSectionVisible(key: SectionKey): void {
    if (key === 'contact') return;
    const hidden = this.sectionHidden(key)
      ? this.design.hiddenSections.filter((k) => k !== key)
      : [...this.design.hiddenSections, key];
    this.setDesign('hiddenSections', hidden);
  }

  moveSection(key: SectionKey, direction: -1 | 1): void {
    const order = [...this.design.sectionOrder];
    const index = order.indexOf(key);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    this.setDesign('sectionOrder', order);
  }

  resetSectionOrder(): void {
    this.setDesign('sectionOrder', [...SECTION_KEYS]);
  }

  /** Whether the page has something to show in a section (hidden or not). */
  sectionHasContent(key: SectionKey): boolean {
    switch (key) {
      case 'video': return !!this.videoEmbedUrl;
      case 'about': return this.filledBlocks().length > 0 || !!this.profile.bio?.trim();
      case 'stats': return this.filledStats().length > 0;
      case 'services': return this.services.length > 0;
      case 'results': return this.results.length > 0;
      case 'certificates': return this.certificates.length > 0;
      case 'testimonials': return this.testimonials.length > 0;
      case 'faq': return this.filledFaq().length > 0;
      case 'contact': return true;
    }
  }

  // ---------- Stats ----------

  addStat(): void {
    if (this.stats.length >= 4) return;
    this.stats.push({ value: '', label: '' });
  }

  removeStat(index: number): void {
    this.stats.splice(index, 1);
  }

  private filledStats(): StatItem[] {
    return this.stats.filter((s) => s.value?.trim() && s.label?.trim());
  }

  // ---------- Address / domain ----------

  get normalizedSlug(): string {
    return this.normalizeSlug(this.siteSlug);
  }

  get slugError(): string {
    const slug = this.normalizedSlug;
    if (slug.length < 3 || slug.length > 40) return 'WB_SLUG_LENGTH_ERROR';
    if (RESERVED_SLUGS.has(slug)) return 'WB_SLUG_RESERVED_ERROR';
    return '';
  }

  get slugSiteUrl(): string {
    return `https://${this.normalizedSlug || '…'}.${this.publicHost}`;
  }

  /** The address visitors use: the coach's domain once it is verified, the slug otherwise. */
  get publicSiteUrl(): string {
    return this.customDomainEnabled && this.customDomainStatus === 'VERIFIED' && this.savedCustomDomain && this.savedCustomDomain === this.normalizedDomain
      ? `https://${this.savedCustomDomain}` : this.slugSiteUrl;
  }

  get normalizedDomain(): string {
    return this.customDomain.trim().toLowerCase()
      .replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/^www\./, '').replace(/\.$/, '');
  }

  get customDomainError(): string {
    const domain = this.normalizedDomain;
    if (!domain || !this.customDomainEnabled) return '';
    if (!DOMAIN_PATTERN.test(domain)) return 'WB_DOMAIN_INVALID';
    if (domain === this.publicHost || domain.endsWith('.' + this.publicHost)) return 'WB_DOMAIN_PLATFORM';
    return '';
  }

  /** The id alone, even when the coach pasted Meta's whole code (fbq('init', '…') or …?id=…). */
  get normalizedPixelId(): string {
    const raw = (this.metaPixelId || '').trim();
    const fromCode = raw.match(/fbq\(\s*['"]init['"]\s*,\s*['"](\d+)['"]/) || raw.match(/[?&]id=(\d+)/);
    return fromCode ? fromCode[1] : raw.replace(/\s+/g, '');
  }

  get metaPixelError(): string {
    const id = this.normalizedPixelId;
    return id && !/^\d{10,20}$/.test(id) ? 'WB_PIXEL_INVALID' : '';
  }

  /** The DNS records can only be checked once the domain typed is the one saved. */
  get domainSaved(): boolean {
    return this.hasSavedSite && !!this.savedCustomDomain && this.savedCustomDomain === this.normalizedDomain;
  }

  verifyDomain(): void {
    if (!this.domainSaved || this.verifyingDomain) return;
    this.verifyingDomain = true;
    this.domainError = '';
    this.websiteService.verifyCustomDomain().subscribe({
      next: (check) => {
        this.verifyingDomain = false;
        this.domainCheck = check;
        this.customDomainStatus = check.status;
      },
      error: (err) => {
        this.verifyingDomain = false;
        this.domainError = err?.error?.error || this.translate.instant('WB_DOMAIN_CHECK_ERROR');
      },
    });
  }

  copyValue(value: string): void {
    if (!value) return;
    navigator.clipboard?.writeText(value).then(() => {
      this.copiedValue = value;
      setTimeout(() => (this.copiedValue = ''), 1800);
    });
  }

  /** Created again only when the link changes: a new object on every check would reload the iframe each time. */
  get videoEmbedUrl(): SafeResourceUrl | null {
    if (this.embedSource !== this.video.url) {
      this.embedSource = this.video.url;
      const embed = toWebsiteVideoEmbedUrl(this.video.url);
      this.embedUrl = embed ? this.sanitizer.bypassSecurityTrustResourceUrl(embed) : null;
    }
    return this.embedUrl;
  }

  get videoUrlInvalid(): boolean {
    return !!this.video.url.trim() && !this.videoEmbedUrl;
  }

  get dirty(): boolean {
    return !this.loading && this.snapshot() !== this.savedSnapshot;
  }

  get canSave(): boolean {
    // Never while the coach's site is still on its way: an empty page saved then would replace it.
    return !this.loading && !this.brandingLocked && !this.saving && !this.uploadingCount && !this.slugError && !this.customDomainError && !this.metaPixelError
      && (this.dirty || !this.hasSavedSite);
  }

  openPreview(): void {
    if (this.loading) return; // the preview of an empty page while the coach's site is on its way
    const data = {
      ...this.payload(),
      videoUrl: this.video.url,
      savedSnapshot: this.savedSnapshot,
      hasSavedSite: this.hasSavedSite,
      activeSection: this.activeSection,
      assistantApplied: this.assistantApplied,
      assistantDraftKey: this.assistantDraftKey,
      previewDraftLoaded: this.previewDraftLoaded,
      previewOnly: this.brandingLocked,
      savedCustomDomain: this.savedCustomDomain,
      customDomainStatus: this.customDomainStatus,
      customDomainToken: this.customDomainToken,
      customDomainTarget: this.customDomainTarget,
      publicHost: this.publicHost,
    };
    this.builderState.setDraft(data);

    this.router.navigate(['/websites/preview'], {
      state: data
    });
  }

  openPublicSite(): void {
    if (this.hasSavedSite) window.open(this.publicSiteUrl, '_blank', 'noopener');
  }

  saveWebsite(): void {
    if (this.brandingLocked) { // Pro preview: kept as a draft, never online
      this.saveDraftNow();
      return;
    }
    if (!this.canSave) {
      if (this.slugError) this.activeSection = 'address';
      else if (this.customDomainError) this.activeSection = 'domain';
      else if (this.metaPixelError) this.activeSection = 'tracking';
      return;
    }
    const payload = this.payload();
    this.saving = true;
    this.saveError = '';
    this.websiteService.saveMyWebsite(payload).subscribe({
      next: (saved) => {
        this.saving = false;
        this.hasSavedSite = true;
        this.siteSlug = saved?.slug || payload.slug;
        this.descriptionBlocks = this.filledBlocks();
        this.stats = this.filledStats();
        this.customDomain = saved?.customDomain || '';
        this.savedCustomDomain = saved?.customDomain || '';
        this.customDomainStatus = saved?.customDomainStatus || '';
        this.customDomainToken = saved?.customDomainToken || '';
        this.customDomainTarget = saved?.customDomainTarget || this.customDomainTarget;
        this.publicHost = saved?.publicHost || this.publicHost;
        if (!this.savedCustomDomain) this.domainCheck = null;
        this.savedSnapshot = this.snapshot();
        this.savedRecently = true;
        this.aiApplied = false; // the AI texts are now the coach's saved texts
        if (this.previewDraftLoaded) { // Pro preview: the draft is now the coach's site
          this.previewDraftLoaded = false;
          this.planPreview.delete('website').subscribe({ error: () => {} });
        }
        if (this.assistantApplied) { // the draft of ChatGPT / Claude is now the coach's saved site
          this.assistantApplied = false;
          this.assistantUndo = null;
          this.websiteService.deleteAssistantDraft().subscribe({ error: () => {} });
        }
        clearTimeout(this.savedTimer);
        this.savedTimer = setTimeout(() => (this.savedRecently = false), 3000);
      },
      error: (err) => {
        this.saving = false;
        const body = err?.error;
        this.saveError = body?.error || body?.message || (typeof body === 'string' && body.length < 200 ? body : '')
          || this.translate.instant('WB_SAVE_ERROR');
      }
    });
  }

  togglePublished(): void {
    this.published = !this.published;
  }

  /** At least one way to reach the visitor stays in the form. */
  toggleContactField(field: 'email' | 'phone'): void {
    const other = field === 'email' ? 'phone' : 'email';
    if (this.leadFields[field] && !this.leadFields[other]) return;
    this.leadFields = { ...this.leadFields, [field]: !this.leadFields[field] };
  }

  onProfileImageSelected(event: Event): void {
    const file = this.pickImage(event);
    if (file) {
      this.uploadWebsiteImage(file, url => this.profile.image = url);
      this.readPalettes(file, false);
    }
  }

  removeProfileImage(): void {
    this.profile.image = '';
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2, 11);
  }

  private normalizeSlug(value: string): string {
    return (value || '')
      .toLowerCase()
      .trim()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  private filledBlocks(): DescriptionBlock[] {
    return this.descriptionBlocks.filter((block) => block.content?.trim());
  }

  private payload() {
    return {
      slug: this.normalizedSlug,
      themeKey: this.selectedPreset.key,
      themeName: this.selectedPreset.name,
      design: this.design,
      socialLinks: this.socialLinks,
      stats: this.filledStats(),
      customDomain: this.normalizedDomain,
      metaPixelId: this.normalizedPixelId,
      language: this.language,
      descriptionBlocks: this.filledBlocks(),
      profile: this.profile,
      video: { url: this.video.url.trim() },
      announcement: this.announcement,
      cta: this.cta,
      leadFields: this.leadFields,
      colors: this.colors,
      services: this.services,
      results: this.results,
      certificates: this.certificates,
      testimonials: this.testimonials,
      faq: this.filledFaq(),
      published: this.published,
    };
  }

  private snapshot(): string {
    return JSON.stringify(this.payload());
  }

  addBlock(type: DescriptionBlockType): void {
    this.descriptionBlocks.push({
      id: this.generateId(),
      type,
      content: ''
    });
  }

  updateBlock(id: string, updates: Partial<DescriptionBlock>): void {
    const block = this.descriptionBlocks.find(item => item.id === id);
    if (!block) return;

    Object.assign(block, updates);
    this.descriptionBlocks = [...this.descriptionBlocks];
  }

  removeBlock(id: string): void {
    this.descriptionBlocks = this.descriptionBlocks.filter(block => block.id !== id);
  }

  moveBlockUp(id: string): void {
    const index = this.descriptionBlocks.findIndex(block => block.id === id);
    if (index <= 0) return;

    const updated = [...this.descriptionBlocks];
    [updated[index - 1], updated[index]] = [updated[index], updated[index - 1]];
    this.descriptionBlocks = updated;
  }

  moveBlockDown(id: string): void {
    const index = this.descriptionBlocks.findIndex(block => block.id === id);
    if (index === -1 || index >= this.descriptionBlocks.length - 1) return;

    const updated = [...this.descriptionBlocks];
    [updated[index], updated[index + 1]] = [updated[index + 1], updated[index]];
    this.descriptionBlocks = updated;
  }

  addResult(): void {
    this.results.push({ beforeImage: '', afterImage: '', text: '' });
  }

  removeResult(index: number): void {
    this.results.splice(index, 1);
  }

  addService(): void {
    this.services.push({ image: '', title: '', price: '', description: '' });
  }

  removeService(index: number): void {
    this.services.splice(index, 1);
  }

  addCertificate(): void {
    this.certificates.push({ image: '', title: '', organization: '', year: new Date().getFullYear().toString() });
  }

  removeCertificate(index: number): void {
    this.certificates.splice(index, 1);
  }

  addTestimonial(): void {
    this.testimonials.push({ author: '', rating: 5, text: '' });
  }

  removeTestimonial(index: number): void {
    this.testimonials.splice(index, 1);
  }

  onBlockImageSelected(id: string, event: Event): void {
    const file = this.pickImage(event);
    if (file) this.uploadWebsiteImage(file, url => this.updateBlock(id, { content: url }));
  }

  onServiceImageSelected(index: number, event: Event): void {
    const file = this.pickImage(event);
    if (file) this.uploadWebsiteImage(file, url => this.services[index].image = url);
  }

  onCertificateImageSelected(index: number, event: Event): void {
    const file = this.pickImage(event);
    if (file) this.uploadWebsiteImage(file, url => this.certificates[index].image = url);
  }

  onResultImageSelected(index: number, type: 'before' | 'after', event: Event): void {
    const file = this.pickImage(event);
    if (!file) return;
    this.uploadWebsiteImage(file, url => {
      if (type === 'before') this.results[index].beforeImage = url; else this.results[index].afterImage = url;
    });
  }

  trackByBlockId(index: number, block: DescriptionBlock): string {
    return block.id;
  }

  trackByIndex(index: number): number {
    return index;
  }

  /** CSS background for an uploaded image; quoted so a URL with parentheses keeps the rule valid. */
  cssImage(url?: string): string {
    return url ? `url("${url.replace(/"/g, '%22')}")` : '';
  }

  /** The selected file when it is an image of at most 20 MB (made lighter before it is sent); the input is cleared so the same file can be picked again. */
  private pickImage(event: Event): File | null {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    input.value = '';
    this.uploadError = '';
    if (!file) return null;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.uploadError = this.translate.instant('CONTACT_IMAGE_TYPE_ERROR');
      return null;
    }
    if (file.size > WEBSITE_PHOTO_PICK_LIMIT) {
      this.uploadError = this.translate.instant('CONTACT_IMAGE_SIZE_ERROR');
      return null;
    }
    return file;
  }

  private async uploadWebsiteImage(picked: File, onUploaded: (url: string) => void): Promise<void> {
    // Counted from now: « Enregistrer » waits while the photo is made lighter, then sent.
    this.uploadingCount++;
    const file = await shrinkWebsitePhoto(picked);
    if (file.size > WEBSITE_PHOTO_SEND_LIMIT) {
      this.uploadingCount--;
      this.uploadError = this.translate.instant('CONTACT_IMAGE_SIZE_ERROR');
      return;
    }
    const extension = file.name.includes('.') ? `.${file.name.split('.').pop()}` : '';
    const storedFile = new File(
      [file],
      `website-${Date.now()}-${Math.random().toString(36).slice(2, 10)}${extension}`,
      { type: file.type, lastModified: file.lastModified }
    );
    const ownerId = sessionStorage.getItem('userId') || 'coach';
    this.documentService.uploadFileInPath(storedFile, `coach-websites/${ownerId}`).subscribe({
      next: (url) => {
        this.uploadingCount--;
        onUploaded(url);
      },
      error: () => {
        this.uploadingCount--;
        this.uploadError = this.translate.instant('CONTACT_IMAGE_UPLOAD_ERROR');
      }
    });
  }
}
