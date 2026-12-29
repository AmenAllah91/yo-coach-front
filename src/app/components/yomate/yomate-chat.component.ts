import { Component, ElementRef, HostListener, OnDestroy, ViewChild, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { DocumentService } from 'app/service/document.service';
import { ChatService } from 'app/service/chat.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import {
  YoMateClientMessage, YoMateConversation, YoMateFileInput, YoMatePack, YoMatePhotoInput, YoMateService, YoMateStatus,
  YoMateSummary, YoMateTurn, fileToBase64,
} from 'app/service/yomate.service';
import { WEBSITE_PHOTO_PICK_LIMIT, WEBSITE_PHOTO_SEND_LIMIT, shrinkWebsitePhoto } from 'app/shared/website-photo';
import { YoMatePosterComponent } from './yomate-poster.component';
import { YoMateMarkComponent } from './yomate-mark.component';
import { FILE_ACCEPT, FileReadError, MAX_FILES, MAX_FILE_BYTES, fileKindOf, readFileForFenko } from './yomate-files';
import { FenkoBlock, FenkoGuideLink, FenkoPageLink, fenkoBlocks } from './yomate-links';
import { ShowMeService } from '../show-me/show-me.service';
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
/** After this, the chat stops waiting and tells the coach to come back. */
const POLL_LIMIT_MS = 9 * 60 * 1000; // 2026-12-27: a long website is written piece by piece (server: 10 minutes)
const MAX_PHOTOS = 4;
/** 2026-12-28: what the server takes in one message (YoMateService.MAX_TEXT); the box stops there. */
const MAX_TEXT = 2000;
/** The count shows from here, so the coach sees the end coming. */
const SHOW_LENGTH_FROM = 1600;
/** A conversation younger than this comes back when Fenko is opened again. */
const RECENT_MS = 24 * 60 * 60 * 1000;

/**
 * Fenko (2026-12-25): the chat of YoCoach, always at hand. A button at the bottom right opens it over any page; the
 * dashboard card opens it too. The coach writes and sends photos, Fenko answers and prepares (step 1: the website, as
 * a draft that « Voir mon site » opens in the builder).
 */
@Component({
  selector: 'app-yomate-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, YoMateMarkComponent, YoMatePosterComponent],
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

  @ViewChild('scroller') private scroller?: ElementRef<HTMLElement>;
  @ViewChild('box') private box?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;

  status: YoMateStatus | null = null;
  /** Audit 2026-12-27: the server says this person may not use Fenko (not a coach): nothing is shown. */
  forbidden = false;
  conversation: YoMateConversation | null = null;
  history: YoMateSummary[] = [];
  showHistory = false;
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

  private readonly allSuggestions = ['YOMATE.SUGGEST_URGENT', 'YOMATE.SUGGEST_REVIEW', 'YOMATE.SUGGEST_WORKOUT', 'YOMATE.SUGGEST_MEAL_PLAN', 'YOMATE.SUGGEST_CHECK_IN', 'YOMATE.SUGGEST_POSTER', 'YOMATE.SUGGEST_SITE', 'YOMATE.SUGGEST_HELP'];
  private readonly suggestionsWithoutPoster = this.allSuggestions.filter((key) => key !== 'YOMATE.SUGGEST_POSTER');

  /**
   * The suggestions of an empty chat. The poster one only while Fenko makes posters: the server then sends the price
   * of a poster (off since 2026-12-27).
   */
  get suggestions(): string[] {
    return this.postersOn ? this.allSuggestions : this.suggestionsWithoutPoster;
  }

  /** Fenko makes posters (YOMATE_POSTERS_ENABLED on the server): the price of a poster is sent. */
  get postersOn(): boolean {
    return this.status?.prices?.['POSTER'] != null;
  }

  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private pollStarted = 0;

  constructor() {
    // Only « open » is watched; what the opening does (the suggestion taken from the card...) is not.
    effect(() => {
      if (this.yomate.open()) {
        untracked(() => this.onOpen());
      }
    }, { allowSignalWrites: true });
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

  /** The coach accepts: kept on the server, once for the site and the app. */
  agree(): void {
    if (this.agreeing) return;
    this.agreeing = true;
    this.agreementError = '';
    this.yomate.agree().subscribe({
      next: (status) => {
        this.agreeing = false;
        this.status = status;
        setTimeout(() => this.box?.nativeElement.focus(), 50);
      },
      error: () => {
        this.agreeing = false;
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
    return this.usable && !this.waiting && !this.conversation?.full && !this.noCredits
      && (!!this.text.trim() || this.photos.length > 0 || this.files.length > 0);
  }

  toggle(): void {
    this.yomate.open.set(!this.yomate.open());
  }

  close(): void {
    this.yomate.open.set(false);
    this.yomate.showPacks.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen) this.close();
  }

  private onOpen(): void {
    this.yomate.markOpened();
    void this.showMe.load();
    if (this.showPacks) this.loadPacks();
    this.syncPacks();
    const suggestion = this.yomate.draft();
    if (suggestion) {
      this.text = suggestion;
      this.yomate.draft.set('');
      if (this.conversation && !this.conversation.pending) this.newConversation(false);
    }
    this.loadStatus();
    if (!this.conversation && !suggestion) this.reopenRecent();
    setTimeout(() => this.box?.nativeElement.focus(), 50);
  }

  /** Back in Fenko: the last conversation comes back if it is less than a day old (2026-12-26). */
  private reopenRecent(): void {
    this.yomate.list().subscribe({
      next: (list) => {
        const last = [...list].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0];
        const age = last ? Date.now() - new Date(last.updatedAt).getTime() : Infinity;
        if (last && age < RECENT_MS && !this.conversation && !this.sending && !this.text.trim()) {
          this.openConversation(last);
        }
      },
      error: () => {},
    });
  }

  // ------------------------------------------------------------------ packs of credits (2026-12-27)

  get showPacks(): boolean {
    return this.yomate.showPacks();
  }

  openPacks(): void {
    this.showHistory = false;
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
      next: (status) => (this.status = status),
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
      this.yomate.showPacks.set(false);
      this.yomate.list().subscribe({ next: (list) => (this.history = list), error: () => (this.history = []) });
    }
  }

  newConversation(focus = true): void {
    this.stopPolling();
    this.conversation = null;
    this.showHistory = false;
    this.yomate.showPacks.set(false);
    this.error = '';
    if (focus) setTimeout(() => this.box?.nativeElement.focus(), 0);
  }

  openConversation(item: YoMateSummary): void {
    this.showHistory = false;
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

  deleteConversation(item: YoMateSummary, event: Event): void {
    event.stopPropagation();
    this.yomate.delete(item.id).subscribe({
      next: () => {
        this.history = this.history.filter((h) => h.id !== item.id);
        if (this.conversation?.id === item.id) this.newConversation(false);
      },
    });
  }

  useSuggestion(key: string): void {
    this.text = this.translate.instant(key);
    this.box?.nativeElement.focus();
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
    this.outgoing = {
      role: 'coach', text, actions: [], error: false, at: new Date().toISOString(),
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
    const request = this.conversation
      ? this.yomate.send(this.conversation.id, text, photos, this.screenLang(), files)
      : this.yomate.start(text, photos, this.screenLang(), files);
    request.subscribe({
      next: (c) => {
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
      error: (e) => this.failSend(text, this.messageOf(e)),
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
        this.error = this.translate.instant('YOMATE.ERROR_SLOW');
        return;
      }
      this.yomate.get(id).subscribe({
        next: (c) => {
          if (this.conversation?.id !== id) return;
          const before = this.conversation.turns.length;
          this.conversation = c;
          if (c.turns.length !== before) this.scrollDown();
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
    for (const action of turn.actions ?? []) {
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

  openGuides(): void {
    void this.showMe.openPanel();
  }

  /** « Montre-moi » in an answer of Fenko: the chat closes and the page shows where to click. */
  showGuide(guide: FenkoGuideLink): void {
    this.close();
    void this.showMe.show(guide.id, guide.clientId);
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
    this.stopPolling();
    if (this.guideTimer) clearTimeout(this.guideTimer);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.photos.forEach((p) => URL.revokeObjectURL(p.thumb));
  }
}
