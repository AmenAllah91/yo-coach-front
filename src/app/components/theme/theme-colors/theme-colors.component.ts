import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  Optional,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription, finalize } from 'rxjs';
import { AssistantSignalService } from '../../../service/assistant-signal.service';
import { environment } from '@env/environment';
import { AppThemeColors } from '../../../core/models/app-theme-colors.model';
import { AppThemeColorsService } from '../../../core/service/app-theme-colors.service';
import { ClientThemeService } from '../../../core/service/client-theme.service';
import { BrandingLockBannerComponent } from 'app/components/branding-lock-banner/branding-lock-banner.component';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { PlanPreviewService } from 'app/service/plan-preview.service';
import { CHECKOUT_PATH } from 'app/template/layout/sidebar/sidebar.component';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ThemeModeService } from 'app/core/service/theme-mode.service';
import { LeavesUnsavedChanges, SavedContent, warnBeforeUnload } from 'app/config/guard/unsaved-changes.guard';
import { BRAND_SWATCHES, YOCOACH_BLUE, logoMainColor, tooLightOn, withBrandColor } from './brand-colors';
import { goBackInApp } from '../../../service/back-navigation.service';
import { FenkoAskButtonComponent } from '../../yomate/fenko-ask-button.component';

type ColorField = keyof Pick<
  AppThemeColors,
  | 'primary'
  | 'secondary'
  | 'background'
  | 'surface'
  | 'card'
  | 'cardSurface'
  | 'textPrimary'
  | 'textSecondary'
  | 'textHint'
  | 'success'
  | 'successLight'
  | 'error'
  | 'errorLight'
  | 'warning'
  | 'warningLight'
  | 'border'
  | 'divider'
  | 'disabled'
  | 'dragHandle'
  | 'emptyStateBg'
  | 'buttonText'
  | 'selectedTabBg'
  | 'activeBg'
  | 'headerStart'
  | 'headerMid'
  | 'headerEnd'
>;

interface ColorControl {
  key: ColorField;
  label: string;
}

interface AdvancedGroup {
  title: string;
  keys: ColorField[];
}

/** Messages exchanged with the Flutter preview (yo-coach-mobile/lib/services/web_theme_bridge_web.dart). */
const PREVIEW_THEME_MESSAGE = 'YOCOACH_THEME_UPDATE';
const PREVIEW_READY_MESSAGE = 'YOCOACH_PREVIEW_READY';
/** « Show me what this color changes » (2026-12-28): the phone opens a screen where the color shows and blinks it. */
const PREVIEW_FOCUS_MESSAGE = 'YOCOACH_PREVIEW_FOCUS';

/** The preview says it listens within a couple of seconds; past this, something is wrong with it. */
const PREVIEW_READY_TIMEOUT_MS = 20_000;

/** Logical size of the phone frame; it is scaled down to fit the preview area. */
const PHONE_WIDTH = 360;
const PHONE_HEIGHT = 672;

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const LOGO_MAX_MB = 2;

/**
 * « Réglages avancés »: every color, by group. The colors the clients' app never reads (secondary, header gradient)
 * are not offered; they follow the brand color. Nor are the two the clients hardly ever see (2026-12-28):
 * successLight (coach screens only) and emptyStateBg (a few corners of the conversation); they are still worked out
 * from the brand color and saved with the theme. Every color offered here shows on the phone when touched.
 */
const ADVANCED_GROUPS: AdvancedGroup[] = [
  { title: 'BRAND_COLORS', keys: ['primary', 'buttonText'] },
  { title: 'BACKGROUND_AND_CARDS', keys: ['background', 'surface', 'card', 'cardSurface', 'border', 'divider'] },
  { title: 'TEXT_COLORS', keys: ['textPrimary', 'textSecondary', 'textHint', 'disabled'] },
  { title: 'STATUS_COLORS', keys: ['success', 'error', 'errorLight', 'warning', 'warningLight'] },
  { title: 'NAVIGATION_AND_HEADER', keys: ['selectedTabBg', 'activeBg', 'dragHandle'] },
];

/**
 * Branding of the clients' app, kept as simple as possible (2026-12-20): 1. the logo, 2. one color (everything else
 * is worked out from it), 3. « Publier ». Every color stays reachable in « Réglages avancés », folded.
 */
@Component({
  selector: 'app-theme-colors',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslateModule, BrandingLockBannerComponent, FenkoAskButtonComponent],
  templateUrl: './theme-colors.component.html',
  styleUrls: ['./theme-colors.component.scss'],
})
export class ThemeColorsComponent implements OnInit, AfterViewInit, OnDestroy, LeavesUnsavedChanges {
  @ViewChild('flutterPreview') flutterPreview?: ElementRef<HTMLIFrameElement>;
  @ViewChild('previewStage') previewStage?: ElementRef<HTMLElement>;

  /** The coach's theme (or the platform theme while they have none): the one and only theme edited here. */
  selectedTheme: AppThemeColors = this.createDefaultTheme();

  loading = false;
  saving = false;
  error: string | null = null;
  /** Said under « Publier » once the theme is saved, until the next change. */
  published = false;
  /** Said under the colors after the logo's color was picked by itself. */
  logoColorApplied = false;

  flutterPreviewUrl: SafeResourceUrl;
  /** The preview answered (YOCOACH_PREVIEW_READY) since it was last loaded. */
  previewReady = false;
  /** Loaded, but silent for too long: an empty phone, offered to be reloaded. */
  previewStalled = false;
  /** The phone shows the dark version of the theme (computed from the coach's colors, as the client app does). */
  previewDark = false;

  uploadingLogo = false;
  draggingLogo = false;
  /** The main color of the coach's logo, when there is one (null for a black and white logo). */
  logoColor: string | null = null;

  /** Branding by ChatGPT / Claude (2026-12-20): the color the coach's AI prepared, offered until applied or ignored. */
  assistantColor: string | null = null;
  /** The other colors the AI chose (« Réglages avancés » too), by key of the page. */
  assistantColors: Partial<Record<ColorField, string>> = {};
  /** The AI's color was applied: its draft is removed once the coach publishes. */
  assistantApplied = false;

  /**
   * SUB-27/29: the mobile theme is a paid feature. Pro preview (2026-12-20): without it the coach still builds their
   * colors and logo and sees them on the phone; it is kept as a draft for them alone, « Publier » needs the plan.
   */
  brandingLocked = false;
  /** The page shows the coach's draft of the preview (a coach now on the plan: « Publier » puts it on the phones). */
  previewDraftLoaded = false;
  private themeLoaded = false;
  private previewDraftRead = false;
  private previewDraftContent: Record<string, any> | null = null;
  private lastDraftContent = '';
  private draftTimer?: ReturnType<typeof setInterval>;

  /** The color of « Réglages avancés » last shown on the phone (its row is marked). */
  shownKey: ColorField | null = null;
  private shownAt = 0;

  readonly swatches = BRAND_SWATCHES;
  readonly advancedGroups = ADVANCED_GROUPS;

  readonly controls: ColorControl[] = [
    { key: 'primary', label: 'PRIMARY_COLOR' },
    { key: 'secondary', label: 'SECONDARY_COLOR' },
    { key: 'background', label: 'BACKGROUND_COLOR' },
    { key: 'surface', label: 'SURFACE_COLOR' },
    { key: 'card', label: 'CARD_COLOR' },
    { key: 'cardSurface', label: 'CARD_SURFACE_COLOR' },
    { key: 'textPrimary', label: 'PRIMARY_TEXT_COLOR' },
    { key: 'textSecondary', label: 'SECONDARY_TEXT_COLOR' },
    { key: 'textHint', label: 'HINT_TEXT_COLOR' },
    { key: 'success', label: 'SUCCESS_COLOR' },
    { key: 'successLight', label: 'SUCCESS_LIGHT_COLOR' },
    { key: 'error', label: 'ERROR_COLOR' },
    { key: 'errorLight', label: 'ERROR_LIGHT_COLOR' },
    { key: 'warning', label: 'WARNING_COLOR' },
    { key: 'warningLight', label: 'WARNING_LIGHT_COLOR' },
    { key: 'border', label: 'BORDER_COLOR' },
    { key: 'divider', label: 'DIVIDER_COLOR' },
    { key: 'disabled', label: 'DISABLED_COLOR' },
    { key: 'dragHandle', label: 'DRAG_HANDLE_COLOR' },
    { key: 'emptyStateBg', label: 'EMPTY_STATE_BACKGROUND_COLOR' },
    { key: 'buttonText', label: 'BUTTON_TEXT_COLOR' },
    { key: 'selectedTabBg', label: 'SELECTED_TAB_BACKGROUND_COLOR' },
    { key: 'activeBg', label: 'ACTIVE_BACKGROUND_COLOR' },
    { key: 'headerStart', label: 'HEADER_START_COLOR' },
    { key: 'headerMid', label: 'HEADER_MIDDLE_COLOR' },
    { key: 'headerEnd', label: 'HEADER_END_COLOR' },
  ];

  private readonly subscriptions = new Subscription();
  /** The theme as last loaded or saved: a new logo, a removed logo or a color changed since is not saved yet. */
  private readonly saved = new SavedContent();
  private stageObserver?: ResizeObserver;
  private previewWatchdog?: ReturnType<typeof setTimeout>;
  private dragDepth = 0;

  constructor(
    private themeService: AppThemeColorsService,
    private sanitizer: DomSanitizer,
    private translate: TranslateService,
    private subscriptionState: CoachSubscriptionStateService,
    private host: ElementRef<HTMLElement>,
    private zone: NgZone,
    themeMode: ThemeModeService,
    private planPreview: PlanPreviewService,
    private router: Router,
    @Optional() private assistantSignals?: AssistantSignalService, // the specs build the page without it
    @Optional() private clientTheme?: ClientThemeService,
  ) {
    this.flutterPreviewUrl = this.previewSource();
    this.previewDark = themeMode.isDark;
  }

  ngOnInit(): void {
    this.subscriptions.add(
      this.subscriptionState.brandingLocked().subscribe((locked) => (this.brandingLocked = locked))
    );
    // The preview follows the language of the page.
    this.subscriptions.add(this.translate.onLangChange.subscribe(() => this.sendThemeToFlutter()));
    window.addEventListener('message', this.onWindowMessage);
    this.loadTheme(true);
    this.loadAssistantDraft();
    // The coach asks ChatGPT / Claude in another tab or window: its colors come on the phone without a reload.
    window.addEventListener('focus', this.onPageBack);
    document.addEventListener('visibilitychange', this.onPageBack);
    this.assistantSignal = this.assistantSignals?.on('BRANDING').subscribe(() => this.loadAssistantDraft());
    this.loadPreviewDraft();
    this.draftTimer = setInterval(() => this.saveDraftNow(), 4000);
  }

  ngAfterViewInit(): void {
    const stage = this.previewStage?.nativeElement;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    // The phone keeps its 360×672 logical size and is scaled to the room of its column.
    this.stageObserver = new ResizeObserver(() => this.fitPhone(stage));
    this.stageObserver.observe(stage);
    this.fitPhone(stage);
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.stageObserver?.disconnect();
    window.removeEventListener('message', this.onWindowMessage);
    if (this.previewWatchdog) clearTimeout(this.previewWatchdog);
    clearInterval(this.draftTimer);
    this.assistantSignal?.unsubscribe();
    window.removeEventListener('focus', this.onPageBack);
    document.removeEventListener('visibilitychange', this.onPageBack);
    this.saveDraftNow();
  }

  // --- Pro preview (2026-12-20) --------------------------------------------------------------------------------------

  private static readonly DRAFT_KEYS = ['mobileLogoUrl', 'mobileLogoPath'];

  private loadPreviewDraft(): void {
    this.planPreview.get('branding').subscribe({
      next: (draft) => {
        this.previewDraftContent = draft?.content || null;
        this.previewDraftRead = true;
        this.applyPreviewDraft();
      },
      error: () => { this.previewDraftRead = true; this.applyPreviewDraft(); },
    });
  }

  /** Over the published theme: the colors and logo the coach tried (what was published stays the « saved » one). */
  private applyPreviewDraft(): void {
    if (!this.themeLoaded || !this.previewDraftRead) return;
    const content = this.previewDraftContent;
    this.previewDraftContent = null;
    if (content && Object.keys(content).length) {
      const next: AppThemeColors = { ...this.selectedTheme };
      for (const key of [...this.controls.map((c) => c.key as string), ...ThemeColorsComponent.DRAFT_KEYS]) {
        if (typeof content[key] === 'string') (next as any)[key] = content[key];
      }
      this.selectedTheme = next;
      this.previewDraftLoaded = true;
      this.sendThemeToFlutter();
    }
    this.lastDraftContent = this.savedContent();
  }

  private draftContent(): Record<string, any> {
    const out: Record<string, any> = {};
    for (const key of [...this.controls.map((c) => c.key as string), ...ThemeColorsComponent.DRAFT_KEYS]) {
      const value = (this.selectedTheme as any)[key];
      if (value) out[key] = value;
    }
    return out;
  }

  /** Locked plan: what changed since the last time is kept. */
  saveDraftNow(): void {
    if (!this.brandingLocked || !this.themeLoaded || !this.previewDraftRead) return;
    const content = this.savedContent();
    if (content === this.lastDraftContent) return;
    this.lastDraftContent = content;
    this.planPreview.save('branding', this.draftContent()).subscribe({ error: () => (this.lastDraftContent = '') });
  }

  /** « Mettre en ligne (plan Pro) »: the draft is kept, then the plans. */
  goPublishWithPro(): void {
    this.saveDraftNow();
    this.router.navigateByUrl(CHECKOUT_PATH);
  }

  goBack(): void {
    goBackInApp('/coach-dashboard');
  }

  // --- unsaved changes -----------------------------------------------------------------------------------------------

  /** Something changed since the last load or save (leaving asks first, the publish button says so). */
  hasUnsavedChanges(): boolean {
    return !this.brandingLocked && this.saved.changed(this.savedContent());
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    warnBeforeUnload(event, this);
  }

  /** What the save sends that the coach edits: colors and logo (its stored file, not its signed URL). */
  private savedContent(): string {
    const theme = this.selectedTheme;
    return JSON.stringify([
      theme.mobileLogoPath || theme.mobileLogoUrl || '',
      ...this.controls.map((control) => (theme[control.key] || '').toUpperCase()),
    ]);
  }

  // --- 1. logo -------------------------------------------------------------------------------------------------------

  get hasLogo(): boolean {
    return !!this.selectedTheme.mobileLogoUrl;
  }

  onLogoInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be picked again after an error
    if (file) this.useLogoFile(file);
  }

  onLogoDragEnter(event: DragEvent): void {
    event.preventDefault();
    this.dragDepth++;
    this.draggingLogo = true;
  }

  onLogoDragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }

  onLogoDragLeave(): void {
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) this.draggingLogo = false;
  }

  onLogoDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragDepth = 0;
    this.draggingLogo = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) this.useLogoFile(file);
  }

  private useLogoFile(file: File): void {
    if (this.uploadingLogo) return;
    // No SVG: the clients' app (Image.network) cannot show one, the coach would see their logo here and YoCoach's on the phones.
    if (!LOGO_TYPES.includes(file.type)) {
      this.error = this.translate.instant('LOGO_FILE_TYPES_ERROR');
      return;
    }
    if (file.size > LOGO_MAX_MB * 1024 * 1024) {
      this.error = this.translate.instant('LOGO_SIZE_ERROR', { size: LOGO_MAX_MB });
      return;
    }

    this.uploadingLogo = true;
    this.error = null;

    // The logo's color is read from the file itself (a signed storage URL may not let the browser read its pixels).
    const localUrl = URL.createObjectURL(file);
    const colorRead = logoMainColor(localUrl).finally(() => URL.revokeObjectURL(localUrl));

    this.themeService
      .uploadMobileLogo(file)
      .pipe(finalize(() => (this.uploadingLogo = false)))
      .subscribe({
        next: async (res) => {
          this.selectedTheme = {
            ...this.selectedTheme,
            mobileLogoUrl: res.url,
            mobileLogoPath: res.objectPath ?? this.selectedTheme.mobileLogoPath,
          };
          this.sendThemeToFlutter();
          const color = await colorRead;
          this.zone.run(() => {
            this.logoColor = color;
            // A coach still on the YoCoach blue gets their logo's color at once: one step less.
            if (color && this.isYoCoachBlue) {
              this.pickColor(color);
              this.logoColorApplied = true;
            }
          });
        },
        error: (err) => (this.error = this.extractError(err)),
      });
  }

  removeMobileLogo(): void {
    this.selectedTheme = { ...this.selectedTheme, mobileLogoUrl: undefined, mobileLogoPath: undefined };
    this.logoColor = null;
    this.logoColorApplied = false;
    this.error = null;
    this.sendThemeToFlutter();
  }

  /** The API answers with a signed URL; a relative one (older theme, signing failure) is completed with the API base. */
  getLogoPreviewUrl(url?: string): string {
    const value = (url || '').trim();
    if (!value) return '';
    if (value.startsWith('http://') || value.startsWith('https://')) return value;

    const apiBase = environment.baseApiUrl.replace(/\/$/, '');
    return value.startsWith('/') ? `${apiBase}${value}` : `${apiBase}/${value}`;
  }

  // --- 2. color ------------------------------------------------------------------------------------------------------

  get brandColor(): string {
    return (this.selectedTheme.primary || YOCOACH_BLUE).toUpperCase();
  }

  get isYoCoachBlue(): boolean {
    return this.brandColor === YOCOACH_BLUE;
  }

  /** The brand color is none of the round buttons: the « other color » button shows it as chosen. */
  get isCustomColor(): boolean {
    return !this.swatches.includes(this.brandColor) && this.brandColor !== (this.logoColor || '').toUpperCase();
  }

  get colorTooLight(): boolean {
    return tooLightOn(this.brandColor, this.selectedTheme.background || '#FFFFFF');
  }

  pickColor(color: string): void {
    if (!color) return;
    this.selectedTheme = withBrandColor(this.selectedTheme, color);
    this.logoColorApplied = false;
    this.sendThemeToFlutter();
  }

  /** A color code typed by the coach (#E11D48, or without #): applied once it is a full code. */
  onColorCodeTyped(value: string): void {
    const code = (value || '').trim().replace(/^#?/, '#');
    if (/^#[0-9A-Fa-f]{6}$/.test(code)) this.pickColor(code);
  }

  // --- ChatGPT / Claude ---------------------------------------------------------------------------------------------

  /**
   * Since 2026-12-25 there is no « Appliquer » any more: the colors of ChatGPT / Claude go on the phone by themselves,
   * even with the page already open (the server's live signal, and when the coach comes back to it), and
   * « Publier pour mes clients » gives them to the clients. « Annuler » puts back the colors from before.
   */
  private assistantDraftKey = '';
  /** The theme on screen before the AI's colors, for « Annuler ». */
  assistantUndo: AppThemeColors | null = null;
  /** The AI's colors now on the phone (the swatches of the banner). */
  assistantShown: string[] = [];
  private assistantSignal?: Subscription;
  private assistantChecking = false;
  private readonly onPageBack = () => { if (document.visibilityState !== 'hidden') this.loadAssistantDraft(); };

  private loadAssistantDraft(): void {
    if (this.assistantChecking) return;
    this.assistantChecking = true;
    this.themeService.getAssistantDraft().subscribe({
      next: (draft) => {
        this.assistantChecking = false;
        const color = (draft?.primary || '').trim();
        if (!/^#[0-9A-Fa-f]{6}$/.test(color)) return;
        const key = JSON.stringify(draft);
        if (key === this.assistantDraftKey) return; // already on the phone: the coach's changes after it stay
        this.assistantColor = color.toUpperCase();
        const keys = this.controls.map((control) => control.key);
        this.assistantColors = {};
        for (const [field, value] of Object.entries(draft?.colors || {})) {
          if (keys.includes(field as ColorField) && /^#[0-9A-Fa-f]{6}$/.test((value || '').trim())) {
            this.assistantColors[field as ColorField] = (value as string).trim().toUpperCase();
          }
        }
        this.assistantKeyWaiting = key;
        this.applyAssistantColor();
      },
      error: () => (this.assistantChecking = false),
    });
  }
  private assistantKeyWaiting = '';

  /** The AI's colors go on the phone preview (once the coach's theme is there); the clients see them after « Publier ». */
  applyAssistantColor(): void {
    if (!this.assistantColor || !this.themeLoaded || this.saving) return;
    this.assistantShown = this.assistantPreview;
    this.assistantUndo = { ...this.selectedTheme };
    this.pickColor(this.assistantColor);
    // The AI's other colors come after the ones worked out from the brand color.
    if (this.assistantHasMore) this.selectedTheme = { ...this.selectedTheme, ...this.assistantColors };
    this.sendThemeToFlutter();
    this.assistantDraftKey = this.assistantKeyWaiting;
    this.assistantColor = null;
    this.assistantColors = {};
    this.assistantApplied = true;
  }

  /** The AI chose more than the brand color (background, texts...). */
  get assistantHasMore(): boolean {
    return Object.keys(this.assistantColors).length > 0;
  }

  /** The colors shown in the banner: brand, background, cards, text. */
  get assistantPreview(): string[] {
    if (!this.assistantColor) return [];
    const c = this.assistantColors;
    return [this.assistantColor, c.background, c.card, c.textPrimary].filter((v): v is string => !!v);
  }

  /** « Annuler »: the colors from before come back on the phone, and the AI's draft is thrown away. */
  undoAssistantColor(): void {
    if (this.assistantUndo) {
      this.selectedTheme = { ...this.assistantUndo };
      this.sendThemeToFlutter();
    }
    this.assistantUndo = null;
    this.assistantShown = [];
    this.assistantApplied = false;
    this.themeService.deleteAssistantDraft().subscribe({ error: () => undefined });
  }

  // --- 3. publish ----------------------------------------------------------------------------------------------------

  publish(): void {
    if (this.brandingLocked || this.saving) return;
    this.error = null;
    this.normalizeAllColors();

    const invalid = this.controls.find((control) => !this.isValidHex(this.getColor(control.key)));
    if (invalid) {
      this.error = this.translate.instant('INVALID_HEX_COLOR', { field: this.translate.instant(invalid.label) });
      return;
    }

    this.saving = true;

    // active: the API makes it the coach's current theme (and the coach's own copy when it was a platform theme).
    // The theme's name is not asked any more: the coach has one theme.
    const name = this.selectedTheme.name?.trim() || this.translate.instant('BRAND_THEME_DEFAULT_NAME');
    const payload: AppThemeColors = { ...this.selectedTheme, name, active: true };
    const request$ = payload.id ? this.themeService.update(payload.id, payload) : this.themeService.create(payload);

    request$.pipe(finalize(() => (this.saving = false))).subscribe({
      next: (saved) => {
        this.themeService.currentSnapshot = saved;
        this.clientTheme?.apply(saved); // « Voir comme mon client » shows the new colors at once (2026-12-27)
        this.showTheme(saved);
        this.published = true;
        if (this.previewDraftLoaded) { // Pro preview: the draft is now on the phones
          this.previewDraftLoaded = false;
          this.planPreview.delete('branding').subscribe({ error: () => undefined });
        }
        if (this.assistantApplied) {
          this.assistantApplied = false;
          this.assistantUndo = null;
          this.assistantShown = [];
          this.themeService.deleteAssistantDraft().subscribe({ error: () => undefined });
        }
      },
      error: (err) => (this.error = this.extractError(err)),
    });
  }

  /** « Publier » says what it does: nothing to publish, being published, or published. */
  get publishState(): 'saving' | 'unsaved' | 'published' | 'idle' {
    if (this.saving) return 'saving';
    if (this.hasUnsavedChanges()) return 'unsaved';
    return this.published ? 'published' : 'idle';
  }

  // --- advanced ------------------------------------------------------------------------------------------------------

  controlsOf(group: AdvancedGroup): ColorControl[] {
    return this.controls.filter((control) => group.keys.includes(control.key));
  }

  resetToYoCoachColors(): void {
    const defaults = this.createDefaultTheme();
    const next: AppThemeColors = { ...this.selectedTheme };
    for (const control of this.controls) next[control.key] = defaults[control.key];
    this.selectedTheme = next;
    this.logoColorApplied = false;
    this.error = null;
    this.sendThemeToFlutter();
  }

  getColor(key: ColorField): string {
    return this.selectedTheme[key] || '#000000';
  }

  setColor(key: ColorField, value: string): void {
    this.selectedTheme = { ...this.selectedTheme, [key]: (value || '').toUpperCase() };
    this.logoColorApplied = false;
    this.sendThemeToFlutter();
  }

  /** What the color picker can show: a 6-digit color (an 8-digit one keeps its alpha in the text field only). */
  pickerValue(key: ColorField): string {
    const value = this.getColor(key).trim();
    return /^#[0-9A-Fa-f]{6}$/.test(value) ? value : /^#[0-9A-Fa-f]{8}$/.test(value) ? `#${value.slice(3)}` : '#000000';
  }

  normalizeHex(key: ColorField): void {
    this.selectedTheme = { ...this.selectedTheme, [key]: this.normalizeHexValue(this.getColor(key)) };
    this.sendThemeToFlutter();
  }

  trackByKey(_: number, control: ColorControl): string {
    return control.key;
  }

  /** Where the color shows in the clients' app, said under its name. */
  whereKey(key: ColorField): string {
    return `BRAND_WHERE_${key}`;
  }

  /**
   * The coach touched a color of « Réglages avancés »: the phone opens a screen where it shows and makes it blink
   * twice. Pointer and focus both ask (Safari does not focus a color input on click); one ask is enough.
   */
  showInPreview(key: ColorField): void {
    const now = Date.now();
    if (this.shownKey === key && now - this.shownAt < 600) return;
    this.shownKey = key;
    this.shownAt = now;
    const target = this.flutterPreview?.nativeElement?.contentWindow;
    if (!target || !this.previewReady) return;
    target.postMessage(JSON.stringify({ type: PREVIEW_FOCUS_MESSAGE, key }), window.location.origin);
  }

  // --- preview -------------------------------------------------------------------------------------------------------

  setPreviewDark(dark: boolean): void {
    if (this.previewDark === dark) return;
    this.previewDark = dark;
    this.sendThemeToFlutter();
  }

  onFlutterIframeLoaded(): void {
    // The engine is not listening yet when the document loads; the preview says when it is (YOCOACH_PREVIEW_READY).
    // This send only covers a page that does not post the ready message.
    setTimeout(() => this.sendThemeToFlutter(), 1500);
    if (this.previewWatchdog) clearTimeout(this.previewWatchdog);
    this.previewWatchdog = setTimeout(() => {
      if (!this.previewReady) this.zone.run(() => (this.previewStalled = true));
    }, PREVIEW_READY_TIMEOUT_MS);
  }

  /** Loads the preview again (a build that was running, a browser that kept an old copy). */
  reloadPreview(): void {
    this.previewReady = false;
    this.previewStalled = false;
    this.flutterPreviewUrl = this.previewSource(Date.now());
  }

  private previewSource(cacheKey?: number): SafeResourceUrl {
    const url = cacheKey ? `/assets/mobile-preview/index.html?r=${cacheKey}` : '/assets/mobile-preview/index.html';
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }

  private readonly onWindowMessage = (event: MessageEvent): void => {
    const frame = this.flutterPreview?.nativeElement;
    if (!frame || event.source !== frame.contentWindow) return;
    let data: any = event.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    if (data?.type === PREVIEW_READY_MESSAGE) {
      if (this.previewWatchdog) clearTimeout(this.previewWatchdog);
      // The coach's theme first; the loading cover is lifted just after, so the YoCoach blue is never seen.
      this.sendThemeToFlutter();
      setTimeout(
        () =>
          this.zone.run(() => {
            this.previewReady = true;
            this.previewStalled = false;
          }),
        150
      );
    }
  };

  private sendThemeToFlutter(): void {
    const target = this.flutterPreview?.nativeElement?.contentWindow;
    if (!target || !this.selectedTheme) return;

    const previewTheme = {
      ...this.selectedTheme,
      mobileLogoUrl: this.getLogoPreviewUrl(this.selectedTheme.mobileLogoUrl),
      lang: ['en', 'ar'].includes(this.translate.currentLang) ? this.translate.currentLang : 'fr',
      dark: this.previewDark,
    };

    target.postMessage(JSON.stringify({ type: PREVIEW_THEME_MESSAGE, theme: previewTheme }), window.location.origin);
  }

  private fitPhone(stage: HTMLElement): void {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (width <= 0) return;
    const scale = Math.min(1, width / PHONE_WIDTH, height > 0 ? height / PHONE_HEIGHT : 1);
    this.host.nativeElement.style.setProperty('--phone-scale', (Math.floor(scale * 1000) / 1000).toString());
  }

  // --- loading -------------------------------------------------------------------------------------------------------

  /**
   * The theme the clients' app shows for this coach: their own, or the platform theme while they have none (saving it
   * then creates their own copy). fromSnapshot: the theme of the last visit is shown at once, then replaced by the
   * fresh answer unless the coach already changed something.
   */
  loadTheme(fromSnapshot = false): void {
    this.error = null;
    if (fromSnapshot && this.themeService.currentSnapshot) {
      this.showTheme(this.themeService.currentSnapshot);
    }
    const shown = JSON.stringify(this.selectedTheme);
    this.loading = true;

    this.themeService
      .getCurrent(true)
      .pipe(finalize(() => { this.loading = false; this.markThemeLoaded(); }))
      .subscribe({
        next: (theme) => {
          if (JSON.stringify(this.selectedTheme) === shown) this.showTheme(theme);
          this.readLogoColor();
        },
        error: (failure) => {
          if (failure?.status === 404) {
            this.selectedTheme = this.createDefaultTheme();
            this.saved.remember(this.savedContent());
          } else {
            this.error = this.extractError(failure);
          }
          this.sendThemeToFlutter();
        },
      });
  }

  private markThemeLoaded(): void {
    if (this.themeLoaded) return;
    this.themeLoaded = true;
    this.applyPreviewDraft();
    this.applyAssistantColor(); // the AI's colors arrived before the coach's theme
  }

  /** The color of a logo saved before: offered among the round buttons when the storage lets the browser read it. */
  private readLogoColor(): void {
    const url = this.getLogoPreviewUrl(this.selectedTheme.mobileLogoUrl);
    if (!url) return;
    logoMainColor(url).then((color) => this.zone.run(() => (this.logoColor = color)));
  }

  private showTheme(theme: AppThemeColors): void {
    this.selectedTheme = this.normalizeTheme(theme);
    this.saved.remember(this.savedContent());
    this.sendThemeToFlutter();
  }

  // --- helpers -------------------------------------------------------------------------------------------------------

  private createDefaultTheme(): AppThemeColors {
    return {
      name: 'YoCoach Default Blue',
      active: false,

      mobileLogoUrl: undefined,
      mobileLogoPath: undefined,

      primary: YOCOACH_BLUE,
      secondary: '#070D12',

      background: '#F4F6F9',
      surface: '#FFFFFF',
      card: '#FFFFFF',
      cardSurface: '#F8F8F8',

      textPrimary: '#0F1B2D',
      textSecondary: '#546175',
      textHint: '#7D889B',

      success: '#22C55E',
      successLight: '#EAF8F0',
      error: '#EF4444',
      errorLight: '#FEE2E2',
      warning: '#F59E0B',
      warningLight: '#FFF3E0',

      border: '#E5E7EB',
      divider: '#EEEEEE',
      disabled: '#BDBDBD',
      dragHandle: '#D1D5DB',
      emptyStateBg: '#F9FAFB',

      buttonText: '#FFFFFF',

      selectedTabBg: '#E8F3FA',
      activeBg: '#0F1B2D',

      headerStart: '#071018',
      headerMid: '#0B151E',
      headerEnd: '#101820',
    };
  }

  private normalizeAllColors(): void {
    const normalizedTheme: AppThemeColors = { ...this.selectedTheme };
    for (const control of this.controls) {
      normalizedTheme[control.key] = this.normalizeHexValue(normalizedTheme[control.key]);
    }
    this.selectedTheme = normalizedTheme;
    this.sendThemeToFlutter();
  }

  private normalizeTheme(theme: AppThemeColors): AppThemeColors {
    return {
      ...this.createDefaultTheme(),
      ...theme,
      active: theme.active ?? false,
      name: theme.name || 'Theme',
    };
  }

  private normalizeHexValue(value: string): string {
    let next = (value || '').trim().toUpperCase();
    if (!next) return '#000000';
    if (!next.startsWith('#')) next = `#${next}`;
    return next;
  }

  private isValidHex(value: string | undefined): boolean {
    if (!value) return false;
    return /^#?[0-9A-Fa-f]{6}$/.test(value.trim()) || /^#?[0-9A-Fa-f]{8}$/.test(value.trim());
  }

  private extractError(error: any): string {
    if (error?.status === 403) {
      return this.translate.instant('THEME_ACCESS_DENIED');
    }
    if (error?.status === 404) {
      return this.translate.instant('NO_ACTIVE_THEME_BACKEND');
    }
    // The API's own message is technical English ("Invalid hex color for field…"); the logo's format and size are
    // checked here before sending, with their own sentence.
    return this.translate.instant('SOMETHING_WENT_WRONG');
  }
}
