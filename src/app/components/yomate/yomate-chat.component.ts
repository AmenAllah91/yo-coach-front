import { Component, ElementRef, HostListener, OnDestroy, ViewChild, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { filter, firstValueFrom } from 'rxjs';
import { DocumentService } from 'app/service/document.service';
import { ChatService } from 'app/service/chat.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import {
  YoMateClientMessage, YoMateConversation, YoMateFileInput, YoMatePack, YoMatePhotoInput, YoMatePlaceInput,
  YoMateProfile, YoMateProposal, YoMateResult, YoMateService, YoMateStatus, YoMateSummary, YoMateTurn, fileToBase64,
  newRequestId,
} from 'app/service/yomate.service';
import { WEBSITE_PHOTO_PICK_LIMIT, WEBSITE_PHOTO_SEND_LIMIT, shrinkWebsitePhoto } from 'app/shared/website-photo';
import { YoMatePosterComponent } from './yomate-poster.component';
import { DeleteDialogComponent } from 'app/shared/components/delete-dialog/delete-dialog.component';
import { YoMateMarkComponent } from './yomate-mark.component';
import { FILE_ACCEPT, FileReadError, MAX_FILES, MAX_FILE_BYTES, fileKindOf, readFileForFenko } from './yomate-files';
import { FenkoBlock, FenkoGuideLink, FenkoPageLink, fenkoBlocks } from './yomate-links';
import { FenkoVoiceRecorder, VOICE_MAX_SECONDS, VoiceStartError, voiceClock, voiceSupported, withHeard } from './yomate-voice';
import { ShowMeService } from '../show-me/show-me.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import type { ShowMeGuide } from '../show-me/show-me.model';

/** A photo chosen in the box, before it is sent. */
interface PickedPhoto {
  file: File;
  thumb: string;
}

/** What the paperclip offers: photos, and files Fenko reads (2026-12-27). */
const PICK_ACCEPT = `image/png,image/jpeg,image/webp,${FILE_ACCEPT}`;

/** Largest side of the preview Fenko looks at (the site gets the full photo). */
const PREVIEW_SIDE = 1024;
const POLL_MS = 2500;

/** 2026-12-29 (lot rapide): one idea of the welcome; a file idea also opens the file picker. */
export interface FenkoItem {
  label: string;
  text: string;
  /** Its price in credits (« 5+ » for a file, paid by 10 pages); null when the server does not say. */
  price: string | null;
  kind?: 'file';
}

/** 2026-12-30: one tab of the welcome (the free guides are a card of their own under the tabs). */
export interface FenkoGroup {
  key: 'clients' | 'programs' | 'brand';
  title: string;
  items: FenkoItem[];
}

/** The steps the server may send while Fenko writes (YoMateService.stepOf); an unknown one is not shown. */
const STEPS = new Set(['FILES', 'EXERCISES', 'FOODS', 'LIBRARY', 'PROGRAM', 'MEAL_PLAN', 'CHECK_IN', 'CLIENTS',
  'CLIENT_CHANGE', 'MESSAGE', 'WEBSITE_READ', 'WEBSITE', 'WEBSITE_PART', 'PHOTOS', 'BRANDING', 'CONTACT_FORM', 'POSTER']);
const NO_REPLIES: string[] = [];

/** The prices of « Tarifs », in the order of the welcome. */
const PRICE_LABELS: [string, string][] = [
  ['MESSAGE', 'YOMATE.PRICE_MESSAGE'], ['PROGRAM', 'YOMATE.PRICE_PROGRAM'], ['CHECK_IN', 'YOMATE.PRICE_CHECK_IN'],
  ['FILE', 'YOMATE.PRICE_FILE'], ['WEBSITE_CREATE', 'YOMATE.PRICE_WEBSITE_CREATE'],
  ['WEBSITE_CHANGE', 'YOMATE.PRICE_WEBSITE_CHANGE'], ['WEBSITE_PART', 'YOMATE.PRICE_WEBSITE_PART'],
  ['BRANDING', 'YOMATE.PRICE_BRANDING'],
  ['CONTACT_FORM', 'YOMATE.PRICE_CONTACT_FORM'], ['POSTER', 'YOMATE.PRICE_POSTER'],
];

/** After this, the chat stops waiting and tells the coach to come back. */
// 2026-12-27: a long website is written piece by piece. Audit 2026-12-28: past the server's 10 minutes (it then
// gives the answer up), so the chat never stops waiting while Fenko still writes.
const POLL_LIMIT_MS = 11 * 60 * 1000;
const MAX_PHOTOS = 4;
/** 2026-12-28: what the server takes in one message (YoMateService.MAX_TEXT); the box stops there. */
const MAX_TEXT = 2000;
/** The count shows from here, so the coach sees the end coming. */
const SHOW_LENGTH_FROM = 1600;
/**
 * 2026-12-30 (the user: « par défaut comme pour ChatGPT vide »): Fenko opens on an empty chat. The last conversation
 * comes back only while Fenko may still be writing its answer (younger than this, and pending).
 */
const PENDING_MS = POLL_LIMIT_MS;
/** 2026-12-30: the conversation of this visit is kept when Fenko opens again, unless it is quiet since this long. */
const IDLE_MS = 30 * 60 * 1000;
/**
 * 2026-12-30: the price of « Tarifs » that no line of the list gives (each line has its own price; a message is said
 * in words under it, with « un peu plus pour une très longue réponse »).
 */
const OTHER_PRICES = new Set(['WEBSITE_CHANGE']);
/** 2026-12-29: once the page is calm, the status is asked before the coach clicks Fenko's round. */
const WARM_AFTER_MS = 2000;
/** 2026-12-29 (lot 2): the search waits this long after the last key. */
const SEARCH_WAIT_MS = 300;

/** 2026-12-29 (lot 2): one card of what Fenko made, as the chat shows it. */
export interface FenkoCard {
  result: YoMateResult;
  /** What it is (« Programme d'entraînement »): a translation key. */
  kind: string;
  name: string | null;
  /** The facts under the name (« 8 semaines », « 3 jours / semaine »): translation keys with their count. */
  facts: { key: string; count: number }[];
  colors: string[];
}

/** 2026-12-29 (lot 2): the conversations by age: today, the last 7 days, older. */
export interface FenkoHistoryGroup {
  key: 'YOMATE.HISTORY_TODAY' | 'YOMATE.HISTORY_WEEK' | 'YOMATE.HISTORY_OLDER';
  items: YoMateSummary[];
}

export function groupHistory(list: YoMateSummary[], now: Date): FenkoHistoryGroup[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const weekStart = startOfToday - 6 * 24 * 60 * 60 * 1000;
  const groups: FenkoHistoryGroup[] = [
    { key: 'YOMATE.HISTORY_TODAY', items: [] }, { key: 'YOMATE.HISTORY_WEEK', items: [] },
    { key: 'YOMATE.HISTORY_OLDER', items: [] },
  ];
  const sorted = [...list].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  for (const item of sorted) {
    const at = item.updatedAt ? new Date(item.updatedAt).getTime() : 0;
    groups[at >= startOfToday ? 0 : at >= weekStart ? 1 : 2].items.push(item);
  }
  return groups.filter((g) => g.items.length);
}

/** The fields of « Ce que Fenko sait de vous », in order. */
const PROFILE_FIELDS: { key: keyof YoMateProfile; label: string; hint: string; long?: boolean }[] = [
  { key: 'specialty', label: 'YOMATE.PROFILE_SPECIALTY', hint: 'YOMATE.PROFILE_SPECIALTY_HINT' },
  { key: 'clients', label: 'YOMATE.PROFILE_CLIENTS', hint: 'YOMATE.PROFILE_CLIENTS_HINT' },
  { key: 'place', label: 'YOMATE.PROFILE_PLACE', hint: 'YOMATE.PROFILE_PLACE_HINT' },
  { key: 'tone', label: 'YOMATE.PROFILE_TONE', hint: 'YOMATE.PROFILE_TONE_HINT' },
  { key: 'equipment', label: 'YOMATE.PROFILE_EQUIPMENT', hint: 'YOMATE.PROFILE_EQUIPMENT_HINT' },
  { key: 'offers', label: 'YOMATE.PROFILE_OFFERS', hint: 'YOMATE.PROFILE_OFFERS_HINT', long: true },
  { key: 'other', label: 'YOMATE.PROFILE_OTHER', hint: 'YOMATE.PROFILE_OTHER_HINT', long: true },
];
const PROFILE_MAX = 300;

/**
 * Fenko (2026-12-25): the chat of YoCoach, always at hand. A button at the bottom right opens it over any page; the
 * dashboard card opens it too. The coach writes and sends photos, Fenko answers and prepares (step 1: the website, as
 * a draft that « Voir mon site » opens in the builder).
 */
@Component({
  selector: 'app-yomate-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, YoMateMarkComponent, YoMatePosterComponent, DeleteDialogComponent],
  templateUrl: './yomate-chat.component.html',
  styleUrls: ['./yomate-chat.component.scss'],
})
export class YoMateChatComponent implements OnDestroy {
  readonly yomate = inject(YoMateService);
  private readonly documents = inject(DocumentService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly chat = inject(ChatService);
  private readonly subscriptionState = inject(CoachSubscriptionStateService);
  /** « Montre-moi » (2026-12-28): the free guides, offered while the coach types and in Fenko's answers. */
  readonly showMe = inject(ShowMeService);
  private readonly featureSwitches = inject(FeatureSwitchService);

  @ViewChild('scroller') private scroller?: ElementRef<HTMLElement>;
  @ViewChild('box') private box?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;

  status: YoMateStatus | null = null;
  /** Audit 2026-12-27: the server says this person may not use Fenko (not a coach): nothing is shown. */
  forbidden = false;
  conversation: YoMateConversation | null = null;
  history: YoMateSummary[] = [];
  showHistory = false;
  /** 2026-12-29 (lot 2): the list by age, and what the coach searches in it. */
  historyGroups: FenkoHistoryGroup[] = [];
  historySearch = '';
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** 2026-12-29 (lot 2): « Ce que Fenko sait de vous ». */
  showProfile = false;
  profile: YoMateProfile | null = null;
  profileBusy = false;
  profileSaved = false;
  profileError = '';
  readonly profileFields = PROFILE_FIELDS;
  readonly profileMax = PROFILE_MAX;
  private readonly cardsCache = new WeakMap<YoMateTurn, FenkoCard[]>();
  text = '';
  readonly maxText = MAX_TEXT;
  /**
   * 2026-12-28: a paste went past {@link MAX_TEXT} and the box kept its beginning: the coach is told, until the
   * text gets shorter than what was kept.
   */
  textCut = false;
  private cutLength: number | null = null;
  photos: PickedPhoto[] = [];
  /** Files chosen in the box (PDF, Excel, Word, text), read just before they are sent. */
  files: File[] = [];
  readonly pickAccept = PICK_ACCEPT;
  sending = false;
  error = '';
  /**
   * 2027-01-02 (the user: « on laisse la possibilité d'écrire et on donne aussi la possibilité de faire un vocal »):
   * the microphone. {@link recording}: the coach speaks; {@link hearing}: the recording is being written down; the
   * text then goes in the box, to read before sending.
   */
  private readonly voiceRecorder = new FenkoVoiceRecorder();
  private readonly voiceHere = voiceSupported();
  recording = false;
  hearing = false;
  voiceElapsed = 0;
  private voiceTimer: ReturnType<typeof setInterval> | null = null;
  /** The coach's message shown at once, while it is sent. */
  outgoing: YoMateTurn | null = null;
  /** 2026-12-27: the error is « no credits left »: a button opens the packs under it. */
  errorOffersPacks = false;
  /** The agreement before the first message (audit 2026-12-28): being sent, and why it failed. */
  agreeing = false;
  agreementError = '';
  /** The packs of credits on sale, loaded when they are first shown. */
  packs: YoMatePack[] = [];
  private readonly blocksCache = new Map<string, FenkoBlock[]>();

  /** The pack being bought (its payment page is opening). */
  buying: string | null = null;
  packError = '';
  /** Credits of packs paid since the last visit, added when the chat opened (« +N crédits »). */
  packsAdded = 0;
  /** The client message just copied (« Copié ! » for a moment). */
  copied: YoMateClientMessage | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * 2026-12-30 (the user: « les propositions ne doivent se donner que quand le coach demande et clique »): the empty
   * chat only asks « Que voulez-vous faire ? » with two buttons, « Tarifs » and the free guides; « Tarifs » shows what
   * Fenko makes, each with its price, and a click on a line puts it in the box.
   */
  showPrices = false;
  private groupsCache: { status: YoMateStatus | null; groups: FenkoGroup[] } | null = null;

  /**
   * The lines of « Tarifs » (2026-12-29 lot rapide, then 2026-12-30): what Fenko makes, in 3 parts (clients, programs
   * and nutrition, the coach's image), each with its price in credits; a click puts the request in the box, nothing is
   * sent. The poster only while Fenko makes posters (the server then sends its price; off since 2026-12-27).
   */
  get groups(): FenkoGroup[] {
    if (this.groupsCache?.status === this.status) return this.groupsCache.groups;
    const price = (code: string, plus = false): string | null => {
      const value = this.status?.prices?.[code];
      return value == null ? null : `${value}${plus ? '+' : ''}`;
    };
    const brand: FenkoItem[] = [
      { label: 'YOMATE.ITEM_SITE', text: 'YOMATE.SUGGEST_SITE', price: price('WEBSITE_CREATE') },
      // 2026-12-29: one part of the site only, cheaper than the whole site again
      { label: 'YOMATE.ITEM_SITE_PART', text: 'YOMATE.SUGGEST_SITE_PART', price: price('WEBSITE_PART') },
      { label: 'YOMATE.ITEM_BRANDING', text: 'YOMATE.SUGGEST_BRANDING', price: price('BRANDING') },
      { label: 'YOMATE.ITEM_CONTACT_FORM', text: 'YOMATE.SUGGEST_CONTACT_FORM', price: price('CONTACT_FORM') },
    ];
    if (this.postersOn) brand.push({ label: 'YOMATE.ITEM_POSTER', text: 'YOMATE.SUGGEST_POSTER', price: price('POSTER') });
    const groups: FenkoGroup[] = [
      // a message each: « Tarifs » gives every line its price
      { key: 'clients', title: 'YOMATE.GROUP_CLIENTS', items: [
        { label: 'YOMATE.ITEM_URGENT', text: 'YOMATE.SUGGEST_URGENT', price: price('MESSAGE') },
        { label: 'YOMATE.ITEM_REVIEW', text: 'YOMATE.SUGGEST_REVIEW', price: price('MESSAGE') },
        { label: 'YOMATE.ITEM_CLIENT_MESSAGE', text: 'YOMATE.SUGGEST_CLIENT_MESSAGE', price: price('MESSAGE') },
      ] },
      { key: 'programs', title: 'YOMATE.GROUP_PROGRAMS', items: [
        { label: 'YOMATE.ITEM_WORKOUT', text: 'YOMATE.SUGGEST_WORKOUT_ANY', price: price('PROGRAM') },
        { label: 'YOMATE.ITEM_MEAL_PLAN', text: 'YOMATE.SUGGEST_MEAL_PLAN_ANY', price: price('PROGRAM') },
        { label: 'YOMATE.ITEM_CHECK_IN', text: 'YOMATE.SUGGEST_CHECK_IN', price: price('CHECK_IN') },
        { label: 'YOMATE.ITEM_FILE', text: 'YOMATE.SUGGEST_FILE', price: price('FILE', true), kind: 'file' },
      ] },
      { key: 'brand', title: 'YOMATE.GROUP_BRAND', items: brand },
    ];
    this.groupsCache = { status: this.status, groups };
    return groups;
  }

  /** The full list of prices, in the order of the welcome. */
  get priceList(): { label: string; count: number }[] {
    const prices = this.status?.prices ?? {};
    return PRICE_LABELS.filter(([code]) => prices[code] != null && (code !== 'POSTER' || this.postersOn))
      .map(([code, label]) => ({ label, count: prices[code] }));
  }

  /** The price under the lines of « Tarifs »: the whole website written again. */
  get otherPrices(): { label: string; count: number }[] {
    const prices = this.status?.prices ?? {};
    return PRICE_LABELS.filter(([code]) => OTHER_PRICES.has(code) && prices[code] != null)
      .map(([code, label]) => ({ label, count: prices[code] }));
  }

  /** An idea of the welcome: its text goes in the box (never sent by itself); a file opens the file picker. */
  useItem(item: FenkoItem): void {
    if (this.noCredits) {
      this.openPacks(); // nothing can be sent: the packs, to start
      return;
    }
    this.text = this.translate.instant(item.text);
    this.showPrices = false; // back to the chat: the request waits in the box
    if (item.kind === 'file') this.pickPhotos();
    setTimeout(() => {
      const box = this.box?.nativeElement;
      if (!box) return;
      box.focus();
      box.setSelectionRange(this.text.length, this.text.length);
    }, 0);
  }

  /**
   * 2026-12-29 (lot rapide): the short answers Fenko offers under its last answer, as buttons. Gone while it writes,
   * once the coach starts writing, and when nothing can be sent.
   */
  get replies(): string[] {
    if (!this.usable || this.needsAgreement || this.waiting || this.noCredits || this.conversation?.full) return NO_REPLIES;
    if (this.text.trim() || this.photos.length || this.files.length) return NO_REPLIES;
    const turns = this.conversation?.turns ?? [];
    const last = turns[turns.length - 1];
    if (!last || last.role !== 'yomate' || last.error) return NO_REPLIES;
    return last.replies?.length ? last.replies : NO_REPLIES;
  }

  /** A short answer clicked: sent at once as the coach's message. */
  sendReply(reply: string): void {
    if (this.waiting) return;
    this.text = reply;
    void this.send();
  }

  /** 2026-12-29 (lot rapide): what Fenko is doing while it writes (the codes this chat knows, in order). */
  get steps(): string[] {
    if (!this.conversation?.pending) return NO_REPLIES;
    const steps = this.conversation.steps ?? [];
    if (steps === this.stepsSeen) return this.stepsShown;
    this.stepsSeen = steps;
    this.stepsShown = steps.filter((s) => STEPS.has(s));
    return this.stepsShown;
  }
  private stepsSeen: string[] | null = null;
  private stepsShown: string[] = [];

  /** « 1 crédit utilisé » / « 38 crédits utilisés ». */
  costKey(count: number): string {
    return count === 1 ? 'YOMATE.COST_ONE' : 'YOMATE.COST';
  }

  /** The words in the box: an invitation, or why nothing can be written (no credit yet, all used). */
  get placeholder(): string {
    if (!this.noCredits) return 'YOMATE.PLACEHOLDER';
    return this.firstTime ? 'YOMATE.PLACEHOLDER_FIRST_TIME' : 'YOMATE.PLACEHOLDER_NO_CREDITS';
  }

  /** Fenko makes posters (YOMATE_POSTERS_ENABLED on the server): the price of a poster is sent. */
  get postersOn(): boolean {
    return this.status?.prices?.['POSTER'] != null;
  }

  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  /** Audit 2026-12-28: the conversation the coach asked to delete (the common delete window is open). */
  toDelete: YoMateSummary | null = null;
  deleting = false;
  deleteError = '';
  /** Audit 2026-12-28: the message that did not leave (network) and its id, kept when the coach sends it again. */
  private retry: { text: string; id: string } | null = null;
  /** Audit 2026-12-28: the answer the coach is reporting (its place in the conversation) and what is wrong. */
  reporting: number | null = null;
  reportReason = '';
  reportBusy = false;
  private pollStarted = 0;

  /**
   * 2026-12-29: the last conversation is being read again at the opening: dots instead of the welcome, so the welcome
   * never shows for a moment before the conversation takes its place.
   */
  reopening = false;
  private warmTimer: ReturnType<typeof setTimeout> | null = null;
  /** 2026-12-30: the request of a ChatGPT / Claude link already put in the box. */
  private linkRequestTaken: unknown = undefined;

  constructor() {
    // Only « open » is watched; what the opening does (the suggestion taken from the card...) is not.
    effect(() => {
      if (this.yomate.open()) {
        untracked(() => this.onOpen());
      } else {
        // 2026-12-29: closed on a conversation, the next opening shows it again: no list to ask before the click
        untracked(() => (this.yomate.listWanted = !this.conversation));
      }
    }, { allowSignalWrites: true });
    // 2026-12-30: a link given by ChatGPT / Claude (fenko_link) opens Fenko with the coach's request written.
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.takeLinkRequest());
    setTimeout(() => this.takeLinkRequest(), 0);
    // 2026-12-29 (« Fenko est long à s'ouvrir »): the status is ready before the first click.
    this.warmTimer = setTimeout(() => {
      this.warmTimer = null;
      if (!this.yomate.open()) this.yomate.warmUp();
    }, WARM_AFTER_MS);
  }

  get isOpen(): boolean {
    return this.yomate.open();
  }

  /** Fenko can be used now (switched on and in the plan). Unknown plan: the server decides at the first message. */
  get usable(): boolean {
    return !!this.status && this.status.enabled && (!this.status.reason || this.status.reason === 'UNKNOWN');
  }

  /**
   * Audit 2026-12-28 (App Store 5.1.2): the coach has not yet accepted that Fenko sends what it needs to the AI provider.
   * Only a clear « no » from the server asks (an older server says nothing: the server decides at the first message).
   */
  get needsAgreement(): boolean {
    return this.usable && this.status?.agreed === false;
  }

  /**
   * The coach accepts: kept on the server, once for the site and the app. 2026-12-29 (« Accepter est long »): Fenko
   * opens at once and the « oui » is kept behind; nothing can be sent before the server has it. If it fails, the
   * agreement comes back with why.
   */
  agree(): void {
    if (this.agreeing || !this.status) return;
    const before = this.status;
    this.agreeing = true;
    this.agreementError = '';
    this.status = { ...before, agreed: true };
    setTimeout(() => this.box?.nativeElement.focus(), 50);
    this.yomate.agree().subscribe({
      next: (status) => {
        this.agreeing = false;
        this.status = status;
      },
      error: () => {
        this.agreeing = false;
        this.status = before;
        this.agreementError = this.translate.instant('YOMATE.ERROR_GENERIC');
      },
    });
  }

  /** No credit left at all: nothing can be sent until the month's credits come back or a pack is bought. */
  get noCredits(): boolean {
    return !!this.status && this.status.total !== null && this.status.total <= 0;
  }

  /** A new coach who never had a credit (2026-12-28): a welcome and the packs, never "your credits are all used". */
  get firstTime(): boolean {
    return this.noCredits && !!this.status?.firstTime;
  }

  /**
   * « Mon site en 5 minutes » is free (no AI, no credit): offered under « Tarifs » while the website is on. 2026-12-30:
   * the examples shown to a new coach (C4) are gone, the empty chat stays empty.
   */
  get freeSiteOn(): boolean {
    return this.featureSwitches.isOn('feature.website');
  }

  openFreeSite(): void {
    this.close();
    this.router.navigate(['/websites/create'], { queryParams: { assistant: 'start' } });
  }

  /** The cost of a message, shown under the box. */
  get messageCost(): number {
    return this.status?.prices?.['MESSAGE'] ?? 2;
  }

  get turns(): YoMateTurn[] {
    const turns = this.conversation?.turns ?? [];
    return this.outgoing ? [...turns, this.outgoing] : turns;
  }

  get waiting(): boolean {
    return this.sending || !!this.conversation?.pending;
  }

  get canSend(): boolean {
    return this.usable && !this.waiting && !this.agreeing && !this.conversation?.full && !this.noCredits
      && !this.recording && !this.hearing
      && (!!this.text.trim() || this.photos.length > 0 || this.files.length > 0);
  }

  // ------------------------------------------------------------------ voice (2027-01-02)

  /** The microphone is shown: the server writes voices down, this browser records, the coach can send a message. */
  get voiceOn(): boolean {
    return this.voiceHere && !!this.status?.voice && this.usable && !this.noCredits && !this.conversation?.full;
  }

  get voiceMax(): number {
    return this.status?.voiceSeconds || VOICE_MAX_SECONDS;
  }

  get voiceClock(): string {
    return voiceClock(this.voiceElapsed);
  }

  get voiceMaxClock(): string {
    return voiceClock(this.voiceMax);
  }

  async startVoice(): Promise<void> {
    if (!this.voiceOn || this.recording || this.hearing || this.waiting) return;
    this.error = '';
    this.errorOffersPacks = false;
    try {
      await this.voiceRecorder.start();
    } catch (e) {
      const problem = e instanceof VoiceStartError ? e.problem : 'OTHER';
      this.error = this.translate.instant(problem === 'DENIED' ? 'YOMATE.VOICE_DENIED'
        : problem === 'NONE' ? 'YOMATE.VOICE_NO_MIC' : 'YOMATE.VOICE_ERROR');
      return;
    }
    this.recording = true;
    this.voiceElapsed = 0;
    this.voiceTimer = setInterval(() => {
      this.voiceElapsed = this.voiceRecorder.elapsed;
      if (this.voiceElapsed >= this.voiceMax) void this.finishVoice(); // 2 minutes: stopped and written down
    }, 250);
  }

  /** « Terminer »: the recording is written down and the text goes in the box. */
  async finishVoice(): Promise<void> {
    if (!this.recording) return;
    this.stopVoiceTimer();
    this.recording = false;
    this.hearing = true;
    const take = await this.voiceRecorder.stop();
    if (!take || take.seconds < 1 || take.blob.size < 800) {
      this.hearing = false;
      this.error = this.translate.instant('YOMATE.VOICE_SHORT');
      return;
    }
    try {
      const heard = await firstValueFrom(this.yomate.hear(take.blob, Math.min(take.seconds, this.voiceMax)));
      const said = (heard?.text ?? '').trim();
      if (!said) {
        this.error = this.translate.instant('YOMATE.VOICE_NOTHING');
      } else {
        this.text = withHeard(this.text, said, this.maxText);
        this.lookForGuides(this.text);
        setTimeout(() => {
          const box = this.box?.nativeElement;
          if (!box) return;
          box.focus();
          box.setSelectionRange(box.value.length, box.value.length);
        }, 0);
      }
    } catch (e) {
      this.error = this.voiceMessageOf(e);
    } finally {
      this.hearing = false;
    }
  }

  /** « Annuler »: nothing is sent, the microphone is let go. */
  cancelVoice(): void {
    this.stopVoiceTimer();
    this.voiceRecorder.cancel();
    this.recording = false;
    this.voiceElapsed = 0;
  }

  private stopVoiceTimer(): void {
    if (this.voiceTimer) clearInterval(this.voiceTimer);
    this.voiceTimer = null;
  }

  private voiceMessageOf(e: any): string {
    switch (e?.error?.code) {
      case 'YOMATE_VOICE_TOO_LONG':
        return this.translate.instant('YOMATE.VOICE_TOO_LONG', { max: this.voiceMaxClock });
      case 'YOMATE_VOICE_EMPTY':
        return this.translate.instant('YOMATE.VOICE_SHORT');
      case 'YOMATE_VOICE_TOO_FAST':
        return this.translate.instant('YOMATE.VOICE_TOO_FAST');
      case 'YOMATE_VOICE_DAY_LIMIT':
        return this.translate.instant('YOMATE.VOICE_DAY_LIMIT');
      case 'YOMATE_VOICE_OFF':
        this.loadStatus();
        return this.translate.instant('YOMATE.VOICE_OFF');
      case 'YOMATE_VOICE_FORMAT':
      case 'YOMATE_VOICE_FAILED':
        return this.translate.instant('YOMATE.VOICE_FAILED');
      case 'YOMATE_READ_ONLY':
        return this.translate.instant('YOMATE.LOCK_READ_ONLY');
      default:
        return this.messageOf(e);
    }
  }

  toggle(): void {
    this.yomate.open.set(!this.yomate.open());
  }

  close(): void {
    this.cancelVoice();
    this.yomate.open.set(false);
    this.yomate.showPacks.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen) this.close();
  }

  /**
   * 2026-12-30: the page was opened from a link of ChatGPT / Claude ({@code ?fenko=<request>}, tool fenko_link): the
   * request goes into Fenko's box, nothing is sent (nor paid) before the coach sends it; the address loses the request
   * so a reload or the back button does not write it again.
   */
  private takeLinkRequest(): void {
    const tree = this.router.parseUrl(this.router.url);
    const asked = tree.queryParams[FENKO_LINK_PARAM];
    // Read once: the end of the navigation and the first check can both see it before the address changes.
    if (asked === undefined || asked === this.linkRequestTaken) return;
    this.linkRequestTaken = asked;
    const { [FENKO_LINK_PARAM]: _taken, ...others } = tree.queryParams;
    tree.queryParams = others;
    void this.router.navigateByUrl(tree, { replaceUrl: true });
    const request = (Array.isArray(asked) ? asked[0] : String(asked ?? '')).trim().slice(0, FENKO_LINK_MAX);
    if (!request) return;
    if (this.yomate.open()) {
      // Already open: the request takes the box at once, in a new conversation.
      this.text = request;
      if (this.conversation && !this.conversation.pending) this.newConversation(false);
      setTimeout(() => this.box?.nativeElement.focus(), 50);
    } else {
      this.yomate.openChat(request);
    }
  }

  private onOpen(): void {
    this.yomate.markOpened();
    this.showPrices = false;
    void this.showMe.load();
    if (this.showPacks) this.loadPacks();
    this.syncPacks();
    const suggestion = this.yomate.draft();
    if (suggestion) {
      this.text = suggestion;
      this.yomate.draft.set('');
      if (this.conversation && !this.conversation.pending) this.newConversation(false);
    }
    // 2026-12-29: the last status read shows at once (credits, the welcome); it is read again behind.
    if (!this.status) this.status = this.yomate.lastStatus();
    this.loadStatus();
    // 2026-12-30: the conversation of this visit stays while the coach comes and goes; a quiet one gives way to an
    // empty chat (it stays in the history).
    const quiet = this.conversation && !this.conversation.pending && !this.sending
      && Date.now() - new Date(this.conversation.updatedAt).getTime() >= IDLE_MS;
    if (quiet) this.newConversation(false);
    if (!this.conversation && !suggestion) this.reopenRecent();
    setTimeout(() => this.box?.nativeElement.focus(), 50);
  }

  /**
   * Back in Fenko: an empty chat (2026-12-30, « comme pour ChatGPT »), unless Fenko may still be writing the answer of
   * the last conversation: it comes back then, so the coach does not think the answer is lost. 2026-12-29: the list
   * asked when the mouse came over Fenko's round is used, and nothing replaces what the coach started meanwhile.
   */
  private reopenRecent(): void {
    if (this.reopening) return;
    this.reopening = true;
    (this.yomate.takeWarmList() ?? this.yomate.list()).subscribe({
      next: (list) => {
        const last = [...(list ?? [])].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0];
        const age = last ? Date.now() - new Date(last.updatedAt).getTime() : Infinity;
        if (!last || age >= PENDING_MS || this.startedMeanwhile) {
          this.reopening = false;
          return;
        }
        this.yomate.get(last.id).subscribe({
          next: (c) => {
            const stay = this.startedMeanwhile;
            this.reopening = false;
            if (stay || !c.pending) return; // an answer already written: in the history, the chat stays empty
            this.conversation = c;
            this.scrollDown();
            if (c.pending) this.poll();
          },
          error: () => (this.reopening = false),
        });
      },
      error: () => (this.reopening = false),
    });
  }

  /** The coach opened, wrote or sent something while the last conversation was being read: it stays. */
  private get startedMeanwhile(): boolean {
    return !this.reopening || !!this.conversation || this.sending || !!this.text.trim();
  }

  // ------------------------------------------------------------------ packs of credits (2026-12-27)

  get showPacks(): boolean {
    return this.yomate.showPacks();
  }

  openPacks(): void {
    this.showHistory = false;
    this.showProfile = false;
    this.packError = '';
    this.yomate.showPacks.set(true);
    this.loadPacks();
  }

  closePacks(): void {
    this.yomate.showPacks.set(false);
    this.packError = '';
  }

  private loadPacks(): void {
    if (this.packs.length) return;
    this.yomate.packs().subscribe({
      next: (packs) => (this.packs = packs ?? []),
      error: () => (this.packError = this.translate.instant('YOMATE.PACKS_ERROR')),
    });
  }

  /** The invoice of the pack, then its payment page (paid like the subscription: Flouci in Tunisia). */
  buy(pack: YoMatePack): void {
    if (this.buying) return;
    this.buying = pack.code;
    this.packError = '';
    this.yomate.buyPack(pack.code).subscribe({
      next: (purchase) => {
        const url = purchase?.redirectUrl?.trim();
        if (url) {
          this.goToPayment(url); // the button stays « busy » while the payment page opens
          return;
        }
        this.buying = null;
        if (purchase?.status?.toUpperCase() === 'PAID') {
          this.closePacks();
          this.packsAdded = pack.credits;
          this.loadStatus();
          return;
        }
        this.packError = this.translate.instant('YOMATE.PACKS_ERROR');
      },
      error: (e) => {
        this.buying = null;
        this.packError = this.packErrorOf(e);
      },
    });
  }

  /** Leaves YoCoach for the payment page (Flouci...); the coach comes back on the payment return page. */
  goToPayment(url: string): void {
    window.location.assign(url);
  }

  private packErrorOf(e: any): string {
    const message = String(e?.error?.message ?? e?.error?.detail ?? e?.error?.error ?? '');
    if (e?.status === 409 && message.includes('READ_ONLY')) return this.translate.instant('YOMATE.LOCK_READ_ONLY');
    if (e?.status === 409 && message.includes('PAUSE')) return this.translate.instant('YOMATE.PAUSE');
    if (e?.status === 409) return this.translate.instant('YOMATE.LOCK_OFF');
    if (e?.status === 503 || e?.status === 502) return this.translate.instant('YOMATE.PACKS_PAYMENT_DOWN');
    return this.translate.instant('YOMATE.PACKS_ERROR');
  }

  /** The packs paid while the coach was away: their credits now (nothing is asked when no pack waits). */
  private syncPacks(): void {
    this.yomate.syncPacks().subscribe({
      next: (r) => {
        if (r?.added > 0) {
          this.packsAdded = r.added;
          this.loadStatus();
        }
      },
      error: () => {},
    });
  }

  /** The currency the coach pays in: the subscription's (dinars in Tunisia, also for coaches abroad today). */
  get packCurrency(): 'TND' | 'USD' {
    const state = this.subscriptionState.snapshot;
    const currency = (state?.currency || state?.checkoutCurrency || 'TND').toUpperCase();
    return currency === 'USD' ? 'USD' : 'TND';
  }

  priceOf(pack: YoMatePack): string {
    const lang = this.translate.currentLang || 'fr';
    if (this.packCurrency === 'USD') {
      const amount = pack.priceUsd.toLocaleString(lang, { maximumFractionDigits: 2 });
      return lang.startsWith('en') ? `$${amount}` : `${amount} $`;
    }
    return `${pack.priceTnd.toLocaleString(lang, { maximumFractionDigits: 3 })} ${this.translate.instant('YOMATE.DINARS')}`;
  }

  creditsOf(pack: YoMatePack): string {
    return pack.credits.toLocaleString(this.translate.currentLang || 'fr');
  }

  /** What the pack saves on each credit compared to the smallest pack, in % (0 for the smallest). */
  saving(pack: YoMatePack): number {
    const price = (p: YoMatePack) => (this.packCurrency === 'USD' ? p.priceUsd : p.priceTnd) / p.credits;
    const smallest = [...this.packs].sort((a, b) => a.credits - b.credits)[0];
    if (!smallest || smallest === pack || !pack.credits) return 0;
    const saving = Math.round((1 - price(pack) / price(smallest)) * 100);
    return saving > 0 ? saving : 0;
  }

  private loadStatus(): void {
    this.yomate.status().subscribe({
      // 2026-12-29: a status read before the « oui » was kept never brings the agreement back
      next: (status) => (this.status = this.agreeing && status?.agreed === false ? { ...status, agreed: true } : status),
      error: (e) => {
        if (e?.status === 401 || e?.status === 403) {
          this.forbidden = true; // not a coach (a client, the staff...): the button goes away
          this.yomate.available.set(false);
          this.close();
          return;
        }
        this.status = {
          enabled: true, reason: 'UNKNOWN', monthlyLimit: null, monthlyLeft: 0, bought: 0, total: null, resetAt: null, prices: {},
        };
      },
    });
  }

  // ------------------------------------------------------------------ conversations

  openHistory(): void {
    this.showHistory = !this.showHistory;
    if (this.showHistory) {
      this.showProfile = false;
      this.yomate.showPacks.set(false);
      this.historySearch = '';
      this.loadHistory('');
    }
  }

  /** 2026-12-29 (lot 2): the words typed in the search; the list is asked again once the coach stops typing. */
  onSearch(value: string): void {
    this.historySearch = value;
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.loadHistory(value), SEARCH_WAIT_MS);
  }

  private loadHistory(search: string): void {
    this.yomate.list(search).subscribe({
      next: (list) => {
        if (search.trim() !== this.historySearch.trim()) return; // an older search answered late
        this.history = list ?? [];
        this.historyGroups = groupHistory(this.history, new Date());
      },
      error: () => {
        this.history = [];
        this.historyGroups = [];
      },
    });
  }

  // ------------------------------------------------------------------ « Ce que Fenko sait de vous » (2026-12-29)

  openProfile(): void {
    this.showProfile = !this.showProfile;
    if (!this.showProfile) return;
    this.showHistory = false;
    this.yomate.showPacks.set(false);
    this.profileSaved = false;
    this.profileError = '';
    this.profile = null;
    this.yomate.profile(this.screenLang()).subscribe({
      next: (p) => (this.profile = { ...p }),
      error: () => (this.profileError = this.translate.instant('YOMATE.PROFILE_LOAD_ERROR')),
    });
  }

  profileValue(key: keyof YoMateProfile): string {
    const value = this.profile?.[key];
    return typeof value === 'string' ? value : '';
  }

  setProfileValue(key: keyof YoMateProfile, value: string): void {
    if (!this.profile) return;
    this.profile = { ...this.profile, [key]: value };
    this.profileSaved = false;
  }

  saveProfile(): void {
    if (!this.profile || this.profileBusy) return;
    this.profileBusy = true;
    this.profileError = '';
    const { specialty, clients, place, tone, equipment, offers, other } = this.profile;
    this.yomate.saveProfile({ specialty, clients, place, tone, equipment, offers, other }).subscribe({
      next: (p) => {
        this.profile = { ...p };
        this.profileBusy = false;
        this.profileSaved = true;
      },
      error: () => {
        this.profileBusy = false;
        this.profileError = this.translate.instant('YOMATE.PROFILE_ERROR');
      },
    });
  }

  newConversation(focus = true): void {
    this.stopPolling();
    this.reopening = false;
    this.conversation = null;
    this.showHistory = false;
    this.showProfile = false;
    this.yomate.showPacks.set(false);
    this.error = '';
    if (focus) setTimeout(() => this.box?.nativeElement.focus(), 0);
  }

  openConversation(item: YoMateSummary): void {
    this.showHistory = false;
    this.reopening = false;
    this.error = '';
    this.yomate.get(item.id).subscribe({
      next: (c) => {
        this.conversation = c;
        this.scrollDown();
        if (c.pending) this.poll();
      },
      error: () => (this.error = this.translate.instant('YOMATE.ERROR_GENERIC')),
    });
  }

  /** Audit 2026-12-28: asked first, in the common delete window (red « Supprimer »). */
  deleteConversation(item: YoMateSummary, event: Event): void {
    event.stopPropagation();
    this.toDelete = item;
    this.deleteError = '';
  }

  confirmDelete(): void {
    const item = this.toDelete;
    if (!item || this.deleting) return;
    this.deleting = true;
    this.deleteError = '';
    this.yomate.delete(item.id).subscribe({
      next: () => {
        this.deleting = false;
        this.toDelete = null;
        this.history = this.history.filter((h) => h.id !== item.id);
        if (this.conversation?.id === item.id) this.newConversation(false);
      },
      error: () => {
        this.deleting = false;
        this.deleteError = this.translate.instant('YOMATE.ERROR_GENERIC');
      },
    });
  }

  cancelDelete(): void {
    if (this.deleting) return;
    this.toDelete = null;
    this.deleteError = '';
  }

  // ------------------------------------------------------------------ report an answer (audit 2026-12-28)

  startReport(index: number): void {
    this.reporting = index;
    this.reportReason = '';
  }

  cancelReport(): void {
    if (this.reportBusy) return;
    this.reporting = null;
  }

  sendReport(): void {
    const id = this.conversation?.id;
    const index = this.reporting;
    if (!id || index === null || this.reportBusy) return;
    this.reportBusy = true;
    this.yomate.report(id, index, this.reportReason.trim()).subscribe({
      next: (c) => {
        this.reportBusy = false;
        this.reporting = null;
        if (this.conversation?.id === c.id) this.conversation = c;
      },
      error: () => {
        this.reportBusy = false;
        this.error = this.translate.instant('YOMATE.ERROR_GENERIC');
      },
    });
  }

  // ------------------------------------------------------------------ photos

  pickPhotos(): void {
    this.fileInput?.nativeElement.click();
  }

  async onFiles(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.error = '';
    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        this.pickFile(file);
        continue;
      }
      if (this.photos.length >= MAX_PHOTOS) {
        this.error = this.translate.instant('YOMATE.ERROR_TOO_MANY_PHOTOS', { max: MAX_PHOTOS });
        break;
      }
      if (!file.type.startsWith('image/') || file.size > WEBSITE_PHOTO_PICK_LIMIT) {
        this.error = this.translate.instant('YOMATE.ERROR_PHOTO');
        continue;
      }
      this.photos.push({ file, thumb: URL.createObjectURL(file) });
    }
  }

  removePhoto(index: number): void {
    URL.revokeObjectURL(this.photos[index].thumb);
    this.photos.splice(index, 1);
  }

  /** A PDF, Excel, Word or text file for Fenko to read (2026-12-27). */
  private pickFile(file: File): void {
    if (!fileKindOf(file) || file.size > MAX_FILE_BYTES) {
      this.error = this.translate.instant('YOMATE.ERROR_FILE');
      return;
    }
    if (this.files.length >= MAX_FILES) {
      this.error = this.translate.instant('YOMATE.ERROR_TOO_MANY_FILES', { max: MAX_FILES });
      return;
    }
    this.files.push(file);
  }

  removeFile(index: number): void {
    this.files.splice(index, 1);
  }

  /** Reads the chosen files (the PDF as it is, the others as text): a file that cannot be read stops the message. */
  private async readFiles(): Promise<YoMateFileInput[]> {
    const read: YoMateFileInput[] = [];
    for (const file of this.files) {
      read.push(await readFileForFenko(file));
    }
    return read;
  }

  /** What one file costs (the message is counted apart). */
  get fileCost(): number {
    return this.status?.prices?.['FILE'] ?? 5;
  }

  /** Each photo: the full one goes to the coach's files (for the site), a small one goes to Fenko's eyes. */
  private async uploadPhotos(): Promise<YoMatePhotoInput[]> {
    const ownerId = sessionStorage.getItem('userId') || 'coach';
    const sent: YoMatePhotoInput[] = [];
    for (const picked of this.photos) {
      const full = await shrinkWebsitePhoto(picked.file);
      if (full.size > WEBSITE_PHOTO_SEND_LIMIT) throw new Error('PHOTO_TOO_BIG');
      const extension = full.name.includes('.') ? `.${full.name.split('.').pop()}` : '';
      const stored = new File([full], `yomate-${Date.now()}-${Math.random().toString(36).slice(2, 10)}${extension}`,
        { type: full.type });
      const url = await firstValueFrom(this.documents.uploadFileInPath(stored, `coach-websites/${ownerId}`, true));
      let preview: string | null = null;
      let mediaType: string | null = null;
      try {
        const small = await shrinkWebsitePhoto(picked.file, PREVIEW_SIDE);
        if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(small.type)) {
          preview = await fileToBase64(small);
          mediaType = small.type;
        }
      } catch {
        preview = null; // Fenko then only knows the file name
      }
      sent.push({ url, name: picked.file.name, preview, mediaType });
    }
    return sent;
  }

  // ------------------------------------------------------------------ send

  /** The count under the box, from 1,600 characters (2026-12-28). */
  get showLength(): boolean {
    return this.textCut || this.text.length >= SHOW_LENGTH_FROM;
  }

  get textFull(): boolean {
    return this.text.length >= MAX_TEXT;
  }

  /** A number written the way the coach reads it (« 2 000 », « 2,000 »), always in Latin digits. */
  lengthLabel(n: number): string {
    try {
      return new Intl.NumberFormat(this.screenLang(), { numberingSystem: 'latn' } as Intl.NumberFormatOptions).format(n);
    } catch {
      return String(n);
    }
  }

  /** The box keeps {@link MAX_TEXT} characters of a paste: when it cuts, the coach is told why (2026-12-28). */
  onPaste(event: ClipboardEvent): void {
    const pasted = (event.clipboardData?.getData('text') ?? '').replace(/\r\n?/g, '\n');
    const box = event.target as HTMLTextAreaElement | null;
    const selected = box ? Math.max(0, (box.selectionEnd ?? 0) - (box.selectionStart ?? 0)) : 0;
    if (this.text.length - selected + pasted.length > MAX_TEXT) {
      this.textCut = true;
      this.cutLength = null;
    }
  }

  onTextChange(value: string): void {
    this.lookForGuides(value);
    if (!this.textCut) return;
    const length = (value ?? '').length;
    if (this.cutLength === null) {
      this.cutLength = length;
    } else if (length < this.cutLength) {
      this.textCut = false;
      this.cutLength = null;
    }
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.send();
    }
  }

  async send(): Promise<void> {
    if (!this.canSend) return;
    const text = this.text.trim();
    this.sending = true;
    this.error = '';
    const placeShown = this.yomate.place();
    this.outgoing = {
      role: 'coach', text, actions: [], error: false, at: new Date().toISOString(),
      place: placeShown ? { kind: placeShown.kind, id: placeShown.id, name: placeShown.label ?? null, clientId: null,
        clientName: placeShown.kind === 'CHECK_IN' ? placeShown.label ?? null : null } : null,
      photos: this.photos.map((p, i) => ({ id: `new${i}`, url: p.thumb, name: p.file.name })),
      files: this.files.map((f, i) => ({ id: `newfile${i}`, name: f.name, kind: fileKindOf(f) === 'PDF' ? 'PDF' : 'TEXT' })),
    };
    this.text = '';
    this.lookForGuides('');
    this.textCut = false;
    this.cutLength = null;
    this.scrollDown();
    let files: YoMateFileInput[];
    try {
      files = await this.readFiles();
    } catch (e) {
      this.failSend(text, this.fileErrorOf(e));
      return;
    }
    let photos: YoMatePhotoInput[];
    try {
      photos = await this.uploadPhotos();
    } catch {
      this.failSend(text, this.translate.instant('YOMATE.ERROR_UPLOAD'));
      return;
    }
    // Audit 2026-12-28: the same id when the same message is sent again after a network error (never paid twice).
    const requestId = this.retry && this.retry.text === text ? this.retry.id : newRequestId();
    this.retry = null;
    // 2026-12-29 (lot 2): the page the chat was opened from goes with this message, then is forgotten
    const place = this.yomate.place();
    const request = this.conversation
      ? this.yomate.send(this.conversation.id, text, photos, this.screenLang(), files, requestId, place)
      : this.yomate.start(text, photos, this.screenLang(), files, requestId, place);
    request.subscribe({
      next: (c) => {
        if (place && this.yomate.place() === place) this.yomate.place.set(null);
        this.photos.forEach((p) => URL.revokeObjectURL(p.thumb));
        this.photos = [];
        const cost = this.messageCost + this.fileParts(files, c) * this.fileCost;
        this.files = [];
        this.outgoing = null;
        this.sending = false;
        this.conversation = c;
        if (this.status && this.status.total !== null) {
          this.status = { ...this.status, total: Math.max(0, this.status.total - cost) };
        }
        this.scrollDown();
        this.poll();
      },
      error: (e) => {
        // no answer from the server (network, proxy): the message may have arrived, its id is kept for the next try
        if (!e?.status || e.status === 0 || e.status === 502 || e.status === 504) this.retry = { text, id: requestId };
        this.failSend(text, this.messageOf(e));
      },
    });
  }

  private failSend(text: string, message: string): void {
    this.outgoing = null;
    this.sending = false;
    this.text = text;
    this.error = message;
  }

  /** The answer is written in the background: read the conversation again until it is there. */
  /**
   * The parts the files were paid for (2026-12-27, as the server counts them): 10 pages of a PDF (the server gives
   * the pages back), 30,000 characters of a text; at least one each.
   */
  private fileParts(files: { kind: string; data: string }[], c: YoMateConversation): number {
    const sent = [...(c?.turns ?? [])].reverse().find((t) => t.role === 'coach')?.files ?? [];
    return files.reduce((sum, f, i) => {
      const pages = f.kind === 'PDF' ? sent[i]?.pages ?? 1 : null;
      const parts = pages != null ? Math.ceil(pages / 10) : Math.ceil((f.data?.length ?? 0) / 30000);
      return sum + Math.max(1, parts);
    }, 0);
  }

    private poll(): void {
    this.stopPolling();
    this.pollStarted = Date.now();
    const tick = () => {
      const id = this.conversation?.id;
      if (!id || !this.conversation?.pending) return;
      if (Date.now() - this.pollStarted > POLL_LIMIT_MS) {
        // Audit 2026-12-28: read once more; the server gave the answer up, the box can send again
        this.yomate.get(id).subscribe({
          next: (c) => {
            if (this.conversation?.id !== id) return;
            this.conversation = c;
            this.error = this.translate.instant('YOMATE.ERROR_SLOW');
          },
          error: () => (this.error = this.translate.instant('YOMATE.ERROR_SLOW')),
        });
        return;
      }
      this.yomate.get(id).subscribe({
        next: (c) => {
          if (this.conversation?.id !== id) return;
          const before = this.conversation.turns.length;
          const stepsBefore = this.conversation.steps?.length ?? 0;
          this.conversation = c;
          if (c.turns.length !== before || (c.steps?.length ?? 0) !== stepsBefore) this.scrollDown();
          if (c.pending) this.pollTimer = setTimeout(tick, POLL_MS);
          else this.loadStatus(); // the credits Fenko's actions took
        },
        error: () => (this.pollTimer = setTimeout(tick, POLL_MS * 2)),
      });
    };
    this.pollTimer = setTimeout(tick, POLL_MS);
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  /** The sentence for a file the browser could not read. */
  private fileErrorOf(e: unknown): string {
    if (e instanceof FileReadError) {
      const key = { UNREADABLE: 'YOMATE.ERROR_FILE_READ', TOO_BIG: 'YOMATE.ERROR_FILE', EMPTY: 'YOMATE.ERROR_FILE_EMPTY',
        TOO_LONG: 'YOMATE.ERROR_FILE_LONG' }[e.problem];
      return this.translate.instant(key, { name: e.fileName });
    }
    return this.translate.instant('YOMATE.ERROR_FILE');
  }

  private messageOf(e: any): string {
    const code = e?.error?.code;
    this.errorOffersPacks = code === 'YOMATE_NOT_ENOUGH_CREDITS';
    switch (code) {
      case 'YOMATE_FILE':
        return this.translate.instant('YOMATE.ERROR_FILE');
      case 'YOMATE_FILE_PAGES': // 2026-12-27: 50 pages at most a PDF
        return this.translate.instant('YOMATE.ERROR_FILE_PAGES', { name: e?.error?.name ?? '', max: e?.error?.max ?? 50 });
      case 'YOMATE_TOO_MANY_FILES':
        return this.translate.instant('YOMATE.ERROR_FILES_CONVERSATION');
      case 'YOMATE_NOT_ENOUGH_CREDITS':
        this.loadStatus();
        return this.noCreditsText(e?.error?.resetAt ?? this.status?.resetAt ?? null);
      case 'AI_QUOTA_REACHED':
        return this.translate.instant(e?.error?.reason === 'READ_ONLY' ? 'YOMATE.LOCK_READ_ONLY' : 'YOMATE.ERROR_GENERIC');
      case 'YOMATE_CONVERSATION_FULL':
        return this.translate.instant('YOMATE.FULL');
      case 'YOMATE_CONVERSATION_EXPIRED': // 2026-12-30: back after a long pause on a long conversation
        if (this.conversation) this.conversation = { ...this.conversation, full: true, expired: true };
        return this.translate.instant('YOMATE.EXPIRED');
      case 'AI_DISABLED':
        return this.translate.instant('YOMATE.LOCK_OFF');
      case 'AI_BUDGET_REACHED':
        return this.translate.instant('YOMATE.PAUSE');
      case 'AI_RATE_LIMITED':
        return this.translate.instant('YOMATE.ERROR_RATE');
      case 'YOMATE_AGREEMENT_NEEDED': // audit 2026-12-28: the agreement comes back on screen
        this.loadStatus();
        return this.translate.instant('YOMATE.AGREEMENT_NEEDED');
      case 'YOMATE_DAY_LIMIT': // audit 2026-12-28: the coach's day costs more than its credits are worth
        return this.translate.instant('YOMATE.ERROR_DAY_LIMIT');
      case 'AI_INPUT_TOO_LONG':
        return this.translate.instant('YOMATE.ERROR_TOO_LONG');
      default:
        return this.translate.instant(e?.status === 409 ? 'YOMATE.ERROR_BUSY' : 'YOMATE.ERROR_GENERIC');
    }
  }

  /** The gentle message when no credit is left, with the day the month's credits come back when known. */
  noCreditsText(resetAt: string | null): string {
    if (!resetAt) return this.translate.instant('YOMATE.NO_CREDITS');
    const date = new Date(resetAt).toLocaleDateString(this.translate.currentLang || 'fr', { day: 'numeric', month: 'long' });
    return this.translate.instant('YOMATE.NO_CREDITS_UNTIL', { date });
  }

  // ------------------------------------------------------------------ actions

  openWebsite(): void {
    this.close();
    this.router.navigate(['/websites/create']);
  }

  /** The buttons under an answer: open what Fenko made (program, meal plan, questionnaire) or apply it. */
  links(turn: YoMateTurn): { key: string; path: string[] }[] {
    const links: { key: string; path: string[] }[] = [];
    const carded = cardedActions(turn); // 2026-12-29 (lot 2): what a card already opens has no button
    for (const action of turn.actions ?? []) {
      if (carded.has(action)) continue;
      const [kind, id] = action.split(/:(.*)/s);
      if (kind === 'WORKOUT' && id) links.push({ key: 'YOMATE.OPEN_WORKOUT', path: ['/workout/edit-workout', id] });
      else if (kind === 'MEAL_PLAN' && id) links.push({ key: 'YOMATE.OPEN_MEAL_PLAN', path: ['/nutrition/create-full-plan', id] });
      else if (kind === 'CHECK_IN' && id) links.push({ key: 'YOMATE.OPEN_CHECK_IN', path: ['/forms', id, 'edit'] });
      else if (kind === 'DASHBOARD' && !links.some((l) => l.key === 'YOMATE.OPEN_DASHBOARD')) {
        links.push({ key: 'YOMATE.OPEN_DASHBOARD', path: ['/coach-dashboard'] });
      } else if (kind === 'BRANDING' && !links.some((l) => l.key === 'YOMATE.SEE_COLORS')) {
        links.push({ key: 'YOMATE.SEE_COLORS', path: ['/theme'] });
      } else if (kind === 'CONTACT_FORM' && !links.some((l) => l.key === 'YOMATE.SEE_CONTACT_FORM')) {
        links.push({ key: 'YOMATE.SEE_CONTACT_FORM', path: ['/grow/contact-form'] });
      }
      // 2026-12-27: CREDITS gives no button here: « Acheter des crédits » is at the top of the chat
    }
    return links;
  }

  // ------------------------------------------------------------------ cards and the price card (2026-12-29, lot 2)

  /** The website button, when no card of the website shows it. */
  websiteButton(turn: YoMateTurn): boolean {
    return (turn.actions ?? []).includes('WEBSITE') && !cardedActions(turn).has('WEBSITE');
  }

  /** What Fenko made in this answer, as cards (kept per answer). */
  cards(turn: YoMateTurn): FenkoCard[] {
    let cards = this.cardsCache.get(turn);
    if (!cards) {
      cards = (turn.results ?? []).filter((r) => RESULT_KINDS[r.kind]).map((r) => cardOf(r));
      this.cardsCache.set(turn, cards);
    }
    return cards;
  }

  openResult(result: YoMateResult): void {
    switch (result.kind) {
      case 'WEBSITE': this.openWebsite(); return;
      case 'WORKOUT': if (result.id) this.openLink(['/workout/edit-workout', result.id]); return;
      case 'MEAL_PLAN': if (result.id) this.openLink(['/nutrition/create-full-plan', result.id]); return;
      case 'CHECK_IN': if (result.id) this.openLink(['/forms', result.id, 'edit']); return;
      case 'BRANDING': this.openLink(['/theme']); return;
      case 'CONTACT_FORM': this.openLink(['/grow/contact-form']); return;
    }
  }

  /** The price card can be answered: on the last answer, nothing pending, the conversation not full. */
  canConfirm(index: number): boolean {
    const turns = this.conversation?.turns ?? [];
    return !!this.conversation && index === turns.length - 1 && !!turns[index]?.proposal && !this.waiting
      && !this.conversation.full && this.usable && !this.needsAgreement;
  }

  /** « Créer »: the job is made; this message costs no credit (only the job does). */
  confirmProposal(proposal: YoMateProposal): void {
    const id = this.conversation?.id;
    if (!id || this.waiting) return;
    this.sending = true;
    this.error = '';
    this.outgoing = {
      role: 'coach', text: this.translate.instant('YOMATE.PROPOSAL_CREATE_TEXT', { what: proposal.what }), actions: [],
      error: false, at: new Date().toISOString(), photos: [], files: [], confirmed: true,
    };
    this.scrollDown();
    this.yomate.confirm(id, this.screenLang(), newRequestId()).subscribe({
      next: (c) => {
        this.outgoing = null;
        this.sending = false;
        this.conversation = c;
        this.scrollDown();
        this.poll();
      },
      error: (e) => {
        this.outgoing = null;
        this.sending = false;
        this.error = this.messageOf(e);
      },
    });
  }

  /** « Changer ma demande »: the coach writes what to change; nothing is sent. */
  changeRequest(): void {
    setTimeout(() => this.box?.nativeElement.focus(), 0);
  }

  /** The page the next message is about (« Fiche de Sami »), shown above the box. */
  get place(): YoMatePlaceInput | null {
    return this.yomate.place();
  }

  clearPlace(): void {
    this.yomate.place.set(null);
  }

  /** The words of a page (« Fiche de Sami », « Programme « Full Body » »). */
  placeText(kind: string | null | undefined, name: string | null | undefined): string {
    const n = name?.trim();
    switch (kind) {
      case 'CLIENT': return n ? this.translate.instant('YOMATE.PLACE_CLIENT', { name: n }) : '';
      case 'PROGRAM': return n ? this.translate.instant('YOMATE.PLACE_PROGRAM', { name: n }) : this.translate.instant('YOMATE.PLACE_THIS_PROGRAM');
      case 'MEAL_PLAN': return n ? this.translate.instant('YOMATE.PLACE_MEAL_PLAN', { name: n }) : this.translate.instant('YOMATE.PLACE_THIS_MEAL_PLAN');
      case 'CHECK_IN': return n ? this.translate.instant('YOMATE.PLACE_CHECK_IN', { name: n }) : this.translate.instant('YOMATE.PLACE_THESE_ANSWERS');
      default: return '';
    }
  }

  /** The page of a coach's message, as written under it. */
  turnPlace(turn: YoMateTurn): string {
    const p = turn.place;
    if (!p) return '';
    return this.placeText(p.kind, p.kind === 'CHECK_IN' ? p.clientName ?? p.name : p.name);
  }

  /** The posters of an answer ("POSTER:<id>"), drawn in the chat with a download button. */
  posters(turn: YoMateTurn): string[] {
    return (turn.actions ?? []).filter((a) => a.startsWith('POSTER:')).map((a) => a.slice('POSTER:'.length)).filter(Boolean);
  }

  /** The messages Fenko prepared for clients in this answer (2026-12-26), in the order of its actions. */
  clientMessages(turn: YoMateTurn): YoMateClientMessage[] {
    const prepared = turn.clientMessages ?? [];
    return (turn.actions ?? []).filter((a) => a.startsWith('MESSAGE:'))
      .map((a) => prepared.find((m) => m.clientId === a.slice('MESSAGE:'.length)))
      .filter((m): m is YoMateClientMessage => !!m && !!m.text);
  }

  async copyMessage(message: YoMateClientMessage): Promise<void> {
    try {
      await navigator.clipboard.writeText(message.text);
    } catch {
      // Older browsers: a hidden field is selected and copied.
      const field = document.createElement('textarea');
      field.value = message.text;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(field);
      }
    }
    this.copied = message;
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => (this.copied = null), 2000);
  }

  /** The coach's conversation with this client opens in the messages panel, the text waiting in the box (not sent). */
  openClientConversation(message: YoMateClientMessage): void {
    this.close();
    this.chat.openPanelWithClient(message.clientId, message.text);
  }

  openLink(path: string[]): void {
    this.close();
    this.router.navigate(path);
  }

  /** An answer cut into paragraphs, lists and links, kept so it is not cut again at every refresh (2026-12-28). */
  blocks(text: string): FenkoBlock[] {
    let blocks = this.blocksCache.get(text);
    if (!blocks) {
      if (this.blocksCache.size > 200) this.blocksCache.clear();
      blocks = fenkoBlocks(text);
      this.blocksCache.set(text, blocks);
    }
    return blocks;
  }

  // ------------------------------------------------------------------ « Montre-moi » (2026-12-28)

  /** The free guides that answer what the coach is typing (nothing is sent, no credit). */
  guideHints: ShowMeGuide[] = [];
  private guideTimer: ReturnType<typeof setTimeout> | null = null;

  private lookForGuides(value: string): void {
    if (this.guideTimer) clearTimeout(this.guideTimer);
    this.guideTimer = null;
    const question = (value ?? '').trim();
    if (question.length < 4) {
      this.guideHints = [];
      return;
    }
    this.guideTimer = setTimeout(() => {
      this.guideTimer = null;
      this.guideHints = this.showMe.search(question, 2);
    }, 250);
  }

  guideTitle(guide: ShowMeGuide): string {
    return this.showMe.say(guide.title);
  }

  /** A guide offered while typing: its steps open in the list of guides (Fenko makes room). */
  openGuide(guide: ShowMeGuide): void {
    void this.showMe.openPanel(guide.id);
  }

  /** The button « Guides : comment faire » of the empty chat: free, even without credits, nothing goes in the box. */
  openGuides(): void {
    void this.showMe.openPanel();
  }

  /**
   * 2026-12-29: a « Montre-moi » of an answer only while its guide can be done here (Fenko does not know what the admin
   * turned off or what the coach's offer leaves out): otherwise the button is left out. Guides not read yet: kept.
   */
  guideHere(link: FenkoGuideLink): boolean {
    const guide = this.showMe.guide(link.id);
    return !guide || this.showMe.isAvailable(guide);
  }

  /** « Montre-moi » in an answer of Fenko: the chat closes and the page shows where to click. */
  showGuide(guide: FenkoGuideLink): void {
    this.close();
    void this.showMe.show(guide.id, guide.clientId, 'fenko');
  }

  /** The address of a blue link, so it can also be opened in a new tab. */
  pageHref(link: FenkoPageLink): string {
    return this.router.serializeUrl(this.router.createUrlTree(link.path, { queryParams: link.query }));
  }

  /** A blue link of an answer: the chat closes and the page opens (a new tab with Ctrl/⌘ or the middle button). */
  openPage(event: MouseEvent, link: FenkoPageLink): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1) return;
    event.preventDefault();
    this.close();
    this.router.navigate(link.path, { queryParams: link.query });
  }

  /** The language of the coach's screen, so Fenko names the buttons as the coach sees them. */
  private screenLang(): string | undefined {
    return this.translate.currentLang || this.translate.defaultLang || undefined;
  }

  private scrollDown(): void {
    setTimeout(() => {
      const el = this.scroller?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 0);
  }

  ngOnDestroy(): void {
    this.cancelVoice();
    this.stopPolling();
    if (this.warmTimer) clearTimeout(this.warmTimer);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.guideTimer) clearTimeout(this.guideTimer);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.photos.forEach((p) => URL.revokeObjectURL(p.thumb));
  }
}

/** 2026-12-30: the address parameter of a link of ChatGPT / Claude (fenko_link), and the longest request taken. */
export const FENKO_LINK_PARAM = 'fenko';
export const FENKO_LINK_MAX = 400;

/** 2026-12-29 (lot 2): the cards the chat knows, with what each is called. */
const RESULT_KINDS: Record<string, string> = {
  WORKOUT: 'YOMATE.RESULT_WORKOUT', MEAL_PLAN: 'YOMATE.RESULT_MEAL_PLAN', CHECK_IN: 'YOMATE.RESULT_CHECK_IN',
  WEBSITE: 'YOMATE.RESULT_WEBSITE', BRANDING: 'YOMATE.RESULT_BRANDING', CONTACT_FORM: 'YOMATE.RESULT_CONTACT',
};

/** The actions of an answer that one of its cards opens (their old buttons are not shown again). */
export function cardedActions(turn: YoMateTurn): Set<string> {
  const carded = new Set<string>();
  for (const r of turn.results ?? []) {
    if (!RESULT_KINDS[r.kind]) continue;
    if (r.kind === 'WORKOUT' || r.kind === 'MEAL_PLAN' || r.kind === 'CHECK_IN') {
      if (r.id) carded.add(`${r.kind}:${r.id}`);
    } else {
      carded.add(r.kind);
    }
  }
  return carded;
}

/** One result as its card shows it: a count of 1 says « 1 semaine », never « 1 semaines ». */
export function cardOf(r: YoMateResult): FenkoCard {
  const facts: { key: string; count: number }[] = [];
  const add = (key: string, count: number | null | undefined) => {
    if (count != null && count > 0) facts.push({ key: count === 1 ? `${key}_ONE` : key, count });
  };
  switch (r.kind) {
    case 'WORKOUT':
      add('YOMATE.FACT_WEEKS', r.weeks);
      add('YOMATE.FACT_DAYS', r.daysPerWeek);
      add('YOMATE.FACT_EXERCISES', r.exercises);
      break;
    case 'MEAL_PLAN':
      add('YOMATE.FACT_WEEKS', r.weeks);
      if (r.kcal) facts.push({ key: 'YOMATE.FACT_KCAL', count: Math.round(r.kcal / 10) * 10 });
      break;
    case 'CHECK_IN':
    case 'CONTACT_FORM':
      add('YOMATE.FACT_QUESTIONS', r.questions);
      break;
  }
  const kind = r.kind === 'CONTACT_FORM' && r.form === 'APPLICATION' ? 'YOMATE.RESULT_APPLICATION' : RESULT_KINDS[r.kind];
  const colors = (r.colors ?? []).filter((c) => /^#[0-9a-fA-F]{6}$/.test(c)).slice(0, 3);
  return { result: r, kind, name: r.name?.trim() || null, facts, colors };
}
