import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, finalize, map, shareReplay, tap } from 'rxjs';
import { environment } from '@env/environment';

/**
 * Fenko (2026-12-25): the chat of YoCoach (CE /api/yomate). The coach writes, sends photos, and Fenko answers in
 * the background: the chat reads the conversation again until the answer is there.
 */

/**
 * OFF: switched off by YoCoach; PAUSE: Fenko pauses for everyone (back soon); READ_ONLY: subscription not active;
 * UNKNOWN: plan unreadable.
 */
export type YoMateLock = 'OFF' | 'PAUSE' | 'READ_ONLY' | 'UNKNOWN' | null;

/** Credits (2026-12-25): the plan's monthly credits are used first, then the bought ones (they never expire). */
export interface YoMateStatus {
  enabled: boolean;
  reason: YoMateLock;
  /** Credits the plan gives each month; null = no limit. */
  monthlyLimit: number | null;
  monthlyLeft: number;
  bought: number;
  /** All the credits left; null = no limit. */
  total: number | null;
  /** When the month's credits come back. */
  resetAt: string | null;
  /** The price of each action: MESSAGE, WEBSITE_CREATE, WEBSITE_CHANGE, PHOTOS. */
  prices: Record<string, number>;
  /** The coach never got a credit (none bought, none offered): welcomed, not told the credits are all used (2026-12-28). */
  firstTime?: boolean;
  /** The coach accepted that Fenko sends what it needs to the AI provider (audit 2026-12-28); false: asked first. */
  agreed?: boolean;
  /** 2026-12-30: credits owed after a pack taken back (refunded or disputed); the next pack pays them first. */
  owed?: number;
  /** 2027-01-02: the coach may speak to Fenko (the microphone is shown), {@link voiceSeconds} at most a recording. */
  voice?: boolean;
  voiceSeconds?: number;
}

export interface YoMatePhoto {
  id: string;
  url: string;
  name: string | null;
}

/** A file the coach sent (2026-12-27): its name and kind only, Fenko keeps the content for the conversation. */
export interface YoMateFile {
  id: string;
  name: string | null;
  kind: 'PDF' | 'TEXT';
  /** Pages of a PDF (2026-12-27): a file is paid by 10 pages. */
  pages?: number | null;
}

/** A message Fenko prepared for a client (2026-12-26): never sent by Fenko, the coach copies or sends it. */
export interface YoMateClientMessage {
  clientId: string;
  clientName: string | null;
  text: string;
}

export interface YoMateTurn {
  role: 'coach' | 'yomate';
  text: string | null;
  photos: YoMatePhoto[];
  /** Files sent with a coach's message (2026-12-27); missing in older messages. */
  files?: YoMateFile[];
  /**
   * What Fenko prepared in this answer: WEBSITE, WORKOUT:<id>, MEAL_PLAN:<id>, CHECK_IN:<id>, POSTER:<id>, DASHBOARD,
   * BRANDING, CONTACT_FORM, MESSAGE:<clientId>; CREDITS = not enough credits for an action.
   */
  actions: string[];
  /** The messages prepared for clients (one per MESSAGE:<clientId>); missing in older answers. */
  clientMessages?: YoMateClientMessage[];
  error: boolean;
  /**
   * Why the answer did not come: PAUSE (Fenko pauses for everyone), INTERRUPTED, FULL (the conversation is too long
   * for Fenko: a new one is needed, audit 2026-12-28).
   */
  errorKind?: string | null;
  /** Credits this answer cost. */
  credits?: number;
  /** 2026-12-29: 2 or 3 short answers Fenko offers (« Oui, prépare les messages »), shown as buttons; missing before. */
  replies?: string[];
  at: string;
  /** Audit 2026-12-28: the coach reported this answer of Fenko. */
  reported?: boolean | null;
  /** 2026-12-29 (lot 2), coach's message: the page the coach wrote from (client file, program, answers). */
  place?: YoMatePlace | null;
  /** 2026-12-29 (lot 2), coach's message: « Créer » pressed on the price card. */
  confirmed?: boolean;
  /** 2026-12-29 (lot 2), Fenko's answer: what it made, as cards with « Ouvrir »; missing in older answers. */
  results?: YoMateResult[];
  /** 2026-12-29 (lot 2), Fenko's answer: the price shown before a big job. */
  proposal?: YoMateProposal | null;
}

/** 2026-12-29 (lot 2): the page the chat was opened from; sent with the next message. */
export interface YoMatePlaceInput {
  kind: 'CLIENT' | 'PROGRAM' | 'MEAL_PLAN' | 'CHECK_IN';
  id: string;
  /** Shown above the box only (« Fiche de Sami »); never sent: the server reads the name itself. */
  label?: string | null;
}

export interface YoMatePlace {
  kind: 'CLIENT' | 'PROGRAM' | 'MEAL_PLAN' | 'CHECK_IN';
  id: string;
  name: string | null;
  clientId: string | null;
  clientName: string | null;
}

/** Something Fenko made, as its card shows it (2026-12-29). Only what is known is filled. */
export interface YoMateResult {
  kind: 'WORKOUT' | 'MEAL_PLAN' | 'CHECK_IN' | 'WEBSITE' | 'BRANDING' | 'CONTACT_FORM';
  id?: string | null;
  name?: string | null;
  subtitle?: string | null;
  weeks?: number | null;
  daysPerWeek?: number | null;
  exercises?: number | null;
  kcal?: number | null;
  questions?: number | null;
  form?: 'CONTACT' | 'APPLICATION' | null;
  colors?: string[];
  image?: string | null;
}

/** The price card before a big job (2026-12-29). */
export interface YoMateProposal {
  job: string;
  what: string;
  credits: number;
}

/** « Ce que Fenko sait de vous » (2026-12-29). {@code saved} false: filled from the sign-up. */
export interface YoMateProfile {
  specialty: string | null;
  clients: string | null;
  place: string | null;
  tone: string | null;
  equipment: string | null;
  offers: string | null;
  other: string | null;
  saved?: boolean;
  updatedAt?: string | null;
}

export interface YoMateConversation {
  id: string;
  title: string;
  turns: YoMateTurn[];
  /** Fenko is writing its answer. */
  pending: boolean;
  /** The conversation is long: a new one must be started. */
  full: boolean;
  /** 2026-12-30: closed after a long pause (reading it again would cost more than a message); also full. */
  expired?: boolean;
  updatedAt: string;
  /** 2026-12-29: while Fenko writes, what it is doing, in order (EXERCISES, PROGRAM, WEBSITE...); missing before. */
  steps?: string[];
}

export interface YoMatePoster {
  id: string;
  format: 'SQUARE' | 'STORY' | 'LANDSCAPE';
  title: string;
  subtitle: string | null;
  price: string | null;
  action: string | null;
  color: string | null;
  textPlace: 'TOP' | 'CENTER' | 'BOTTOM';
  logo: boolean;
  createdAt: string;
}

export interface YoMateSummary {
  id: string;
  title: string;
  updatedAt: string;
  /** 2026-12-29: what it is about (its icon): PROGRAM, MEAL_PLAN, CHECK_IN, WEBSITE, BRANDING, CONTACT_FORM... */
  topic?: string | null;
}

/**
 * A file sent with a message (2026-12-27): PDF = the PDF in base64 (no prefix); TEXT = the text read here from an
 * Excel, Word, CSV or text file.
 */
export interface YoMateFileInput {
  name: string;
  kind: 'PDF' | 'TEXT';
  data: string;
}

/** Fenko credits offered by YoCoach (2026-12-27): they never expire. */
export interface YoMateGift {
  id: string;
  credits: number;
  /** A few words from YoCoach (optional). */
  note: string | null;
  givenAt: string;
}

/** A photo sent with a message: the coach's upload, and a small preview (base64, no prefix) for Fenko's eyes. */
export interface YoMatePhotoInput {
  url: string;
  name: string;
  preview: string | null;
  mediaType: string | null;
}

/** A pack of Fenko credits on sale (2026-12-27): its credits and its price in dinars and in dollars. */
export interface YoMatePack {
  code: string;
  credits: number;
  priceTnd: number;
  priceUsd: number;
}

/** A pack asked: the payment page to open ({@code redirectUrl}), or PAID when nothing was left to pay. */
export interface YoMatePurchase {
  invoiceId: number;
  credits: number;
  amount: number | null;
  currency: string | null;
  redirectUrl: string | null;
  status: string | null;
}

@Injectable({ providedIn: 'root' })
export class YoMateService {
  private readonly base = `${environment.baseApiUrl}/api/yomate`;

  /** The chat window is open (the floating button, the dashboard card and the menu open it). */
  readonly open = signal(false);
  /** A first message to put in the box when the chat opens (a suggestion of the dashboard card). */
  readonly draft = signal('');
  /**
   * 2026-12-29 (lot 2): the page the chat was opened from (a client's file, a program, answers); sent with the next
   * message, then forgotten (Fenko keeps it with that message).
   */
  readonly place = signal<YoMatePlaceInput | null>(null);
  /** 2026-12-27: the packs of credits are shown in the chat (the « Acheter des crédits » button, the payment return page). */
  readonly showPacks = signal(false);
  /**
   * 2026-12-27: how many message screens (with their writing box at the bottom) are on the page. While one is shown,
   * the floating Fenko button gets small and goes up, so it never hides the send button.
   */
  readonly composersOnPage = signal(0);
  /** 2026-12-27: Fenko is for this person (a coach); false after a 401/403, then its round in the top bar goes away. */
  readonly available = signal(true);
  /** 2026-12-27: Fenko was opened once on this device (the blue « new » dot of its round in the top bar goes away). */
  readonly everOpened = signal(YoMateService.readEverOpened());

  private static readonly EVER_OPENED_KEY = 'yc-fenko-opened';

  private static readonly readEverOpened = (): boolean => {
    try { return localStorage.getItem(YoMateService.EVER_OPENED_KEY) === '1'; } catch { return false; }
  };

  markOpened(): void {
    if (this.everOpened()) return;
    this.everOpened.set(true);
    try { localStorage.setItem(YoMateService.EVER_OPENED_KEY, '1'); } catch { /* private mode */ }
  }

  constructor(private http: HttpClient) {}

  /**
   * 2026-12-29 (« Fenko est long à s'ouvrir »): the last status read (credits, agreement). The chat opens on it at
   * once and reads it again behind, instead of an empty window under the site's « Chargement… ».
   */
  readonly lastStatus = signal<YoMateStatus | null>(null);
  private statusAt = 0;
  /** The status being asked: everyone asking at the same time shares this one call. */
  private statusCall: Observable<YoMateStatus> | null = null;
  /** The coach said « Accepter » on this page: a status read before it was kept must not bring the agreement back. */
  private agreedHere = false;
  /** The list asked before the click (the mouse over Fenko's round), kept a short while for the opening. */
  private warmList: { at: number; call: Observable<YoMateSummary[]> } | null = null;
  /** False while the chat keeps a conversation on screen: the opening then needs no list. Set by the chat. */
  listWanted = true;

  /**
   * 2026-12-29: asks before the click what the opening needs, quietly: the status (the page is calm, or the mouse
   * comes over Fenko's round), and with {@code withList} the list of conversations (only when the coach is about to
   * click: the last one comes back at the opening). Nothing is asked again within a minute.
   */
  warmUp(withList = false): void {
    if (this.open()) return;
    if (!this.statusCall && (!this.lastStatus() || Date.now() - this.statusAt > WARM_MS)) {
      this.status().subscribe({ error: () => {} });
    }
    if (withList && this.listWanted && (!this.warmList || Date.now() - this.warmList.at > WARM_MS)) {
      const call = this.list().pipe(shareReplay(1));
      call.subscribe({ error: () => {} });
      this.warmList = { at: Date.now(), call };
    }
  }

  /** The list {@link warmUp} asked less than a minute ago (given once), else null: the opening asks it then. */
  takeWarmList(): Observable<YoMateSummary[]> | null {
    const warm = this.warmList;
    this.warmList = null;
    return warm && Date.now() - warm.at < WARM_MS ? warm.call : null;
  }

  private remember(status: YoMateStatus): YoMateStatus {
    const kept = this.agreedHere && status && status.agreed === false ? { ...status, agreed: true } : status;
    this.lastStatus.set(kept);
    this.statusAt = Date.now();
    return kept;
  }

  openChat(suggestion = '', place: YoMatePlaceInput | null = null): void {
    if (suggestion) this.draft.set(suggestion);
    this.place.set(place);
    this.open.set(true);
  }

  /** The chat opens on the packs of credits (2026-12-27). */
  openPacks(): void {
    this.showPacks.set(true);
    this.open.set(true);
  }

  packs(): Observable<YoMatePack[]> {
    return this.http.get<YoMatePack[]>(`${this.base}/packs`, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  /** The invoice of the pack, then its payment page (paid like the subscription). */
  buyPack(code: string): Observable<YoMatePurchase> {
    return this.http.post<YoMatePurchase>(`${this.base}/packs/${encodeURIComponent(code)}/buy`, {},
      { headers: { 'X-Skip-Toast': 'true' } });
  }

  /** The packs paid since: the credits added now (0 when nothing new). */
  syncPacks(): Observable<{ added: number }> {
    return this.http.post<{ added: number }>(`${this.base}/packs/sync`, {},
      { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  /**
   * The credits and the agreement. 2026-12-29: quiet (no « Chargement… » over the whole site: the chat shows its
   * own), one call shared by all who ask at the same time, kept in {@link lastStatus}.
   */
  status(): Observable<YoMateStatus> {
    if (!this.statusCall) {
      this.statusCall = this.http.get<YoMateStatus>(`${this.base}/status`, QUIET).pipe(
        map((status) => this.remember(status)),
        finalize(() => (this.statusCall = null)),
        shareReplay(1),
      );
    }
    return this.statusCall;
  }

  /**
   * The coach accepts, once, that Fenko sends what it needs to the AI provider (audit 2026-12-28). 2026-12-29: quiet
   * too; the chat shows Fenko at once and this keeps the « oui » behind.
   */
  agree(): Observable<YoMateStatus> {
    return this.http.post<YoMateStatus>(`${this.base}/agreement`, { from: 'site' }, QUIET).pipe(
      tap(() => (this.agreedHere = true)),
      map((status) => this.remember(status)),
    );
  }

  /**
   * 2027-01-02: a voice message written down (free; the message sent after it costs as usual). {@code seconds}: the
   * length measured here. The text comes back to the box, nothing is sent to Fenko.
   */
  hear(sound: Blob, seconds: number): Observable<{ text: string }> {
    const form = new FormData();
    form.append('file', sound, voiceName(sound.type));
    form.append('seconds', String(Math.max(0, Math.round(seconds))));
    return this.http.post<{ text: string }>(`${this.base}/voice`, form, QUIET);
  }

  /** Credits offered by YoCoach that the coach has not celebrated yet (2026-12-27). */
  newGifts(): Observable<YoMateGift[]> {
    return this.http.get<YoMateGift[]>(`${this.base}/gifts/new`, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  /** The celebration was shown: it does not come back, on any device. */
  giftsSeen(): Observable<void> {
    return this.http.post<void>(`${this.base}/gifts/seen`, {}, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } });
  }

  // Audit 2026-12-28: the chat shows its own messages for these calls (no red toast of the site on top of them).

  /** {@code search} (2026-12-29): only the conversations that hold these words. */
  list(search = ''): Observable<YoMateSummary[]> {
    const q = search.trim();
    return this.http.get<YoMateSummary[]>(`${this.base}/conversations`,
      q ? { ...QUIET, params: { q } } : QUIET);
  }

  get(id: string): Observable<YoMateConversation> {
    return this.http.get<YoMateConversation>(`${this.base}/conversations/${encodeURIComponent(id)}`, QUIET);
  }

  /**
   * A new conversation with its first message (one of the plan's conversations). {@code requestId}: the same id when
   * the coach sends the same message again after a network error, so it is never answered nor paid twice.
   */
  start(text: string, photos: YoMatePhotoInput[], lang?: string, files: YoMateFileInput[] = [],
        requestId?: string, place?: YoMatePlaceInput | null): Observable<YoMateConversation> {
    return this.http.post<YoMateConversation>(`${this.base}/conversations`,
      { text, photos, lang, files, requestId, ...placeOf(place) }, QUIET);
  }

  send(id: string, text: string, photos: YoMatePhotoInput[], lang?: string, files: YoMateFileInput[] = [],
       requestId?: string, place?: YoMatePlaceInput | null): Observable<YoMateConversation> {
    return this.http.post<YoMateConversation>(`${this.base}/conversations/${encodeURIComponent(id)}/messages`,
      { text, photos, lang, files, requestId, ...placeOf(place) }, QUIET);
  }

  /** « Créer » on the price card (2026-12-29): the server writes the message; it costs no credit, only the job does. */
  confirm(id: string, lang?: string, requestId?: string): Observable<YoMateConversation> {
    return this.http.post<YoMateConversation>(`${this.base}/conversations/${encodeURIComponent(id)}/messages`,
      { text: '', photos: [], lang, files: [], requestId, confirm: true }, QUIET);
  }

  /** « Ce que Fenko sait de vous » (2026-12-29); before anything is saved, what the sign-up says, in {@code lang}. */
  profile(lang?: string): Observable<YoMateProfile> {
    return this.http.get<YoMateProfile>(`${this.base}/profile`, lang ? { ...QUIET, params: { lang } } : QUIET);
  }

  saveProfile(profile: YoMateProfile): Observable<YoMateProfile> {
    return this.http.put<YoMateProfile>(`${this.base}/profile`, profile, QUIET);
  }

  /** The coach reports an answer of Fenko (audit 2026-12-28); {@code turn}: its place in the conversation. */
  report(id: string, turn: number, reason: string): Observable<YoMateConversation> {
    return this.http.post<YoMateConversation>(`${this.base}/conversations/${encodeURIComponent(id)}/report`,
      { turn, reason, from: 'site' }, QUIET);
  }

  /** A poster made by Fenko (2026-12-26): its texts; the picture and the logo come as files. */
  poster(id: string): Observable<YoMatePoster> {
    return this.http.get<YoMatePoster>(`${this.base}/posters/${encodeURIComponent(id)}`, { headers: { 'X-Skip-Loader': 'true' } });
  }

  posterImage(id: string): Observable<Blob> {
    return this.http.get(`${this.base}/posters/${encodeURIComponent(id)}/image`,
      { responseType: 'blob', headers: { 'X-Skip-Loader': 'true' } });
  }

  /** The coach's logo of the Branding page; an empty answer when there is none. */
  posterLogo(): Observable<Blob | null> {
    return this.http.get(`${this.base}/posters/logo`, { responseType: 'blob', observe: 'response', headers: { 'X-Skip-Loader': 'true' } })
      .pipe(map((r) => (r.status === 200 && r.body && r.body.size ? r.body : null)));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/conversations/${encodeURIComponent(id)}`, QUIET);
  }
}

const QUIET = { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } };

/** 2027-01-02: the name a recording is sent under (the server reads the format from the sound itself). */
export function voiceName(type: string): string {
  const t = (type || '').toLowerCase();
  if (t.includes('mp4') || t.includes('m4a') || t.includes('aac')) return 'voice.m4a';
  if (t.includes('ogg')) return 'voice.ogg';
  return 'voice.webm';
}

/** 2026-12-29: what {@link YoMateService.warmUp} asked is used for a minute. */
const WARM_MS = 60_000;

/** The page sent with a message: its kind and id only (2026-12-29). */
function placeOf(place?: YoMatePlaceInput | null): { place?: { kind: string; id: string } } {
  return place?.kind && place.id ? { place: { kind: place.kind, id: place.id } } : {};
}

/** An id for one message of the coach (audit 2026-12-28), kept when the same message is sent again. */
export function newRequestId(): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `site-${random}`.slice(0, 64);
}

/** The base64 of a file, without the « data:...;base64, » prefix. */
export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || '');
      resolve(value.slice(value.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
