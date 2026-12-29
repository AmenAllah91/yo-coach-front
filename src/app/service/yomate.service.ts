import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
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
}

export interface YoMateConversation {
  id: string;
  title: string;
  turns: YoMateTurn[];
  /** Fenko is writing its answer. */
  pending: boolean;
  /** The conversation is long: a new one must be started. */
  full: boolean;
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

  openChat(suggestion = ''): void {
    if (suggestion) this.draft.set(suggestion);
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

  status(): Observable<YoMateStatus> {
    return this.http.get<YoMateStatus>(`${this.base}/status`);
  }

  /** The coach accepts, once, that Fenko sends what it needs to the AI provider (audit 2026-12-28). */
  agree(): Observable<YoMateStatus> {
    return this.http.post<YoMateStatus>(`${this.base}/agreement`, { from: 'site' }, { headers: { 'X-Skip-Toast': 'true' } });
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

  list(): Observable<YoMateSummary[]> {
    return this.http.get<YoMateSummary[]>(`${this.base}/conversations`, QUIET);
  }

  get(id: string): Observable<YoMateConversation> {
    return this.http.get<YoMateConversation>(`${this.base}/conversations/${encodeURIComponent(id)}`, QUIET);
  }

  /**
   * A new conversation with its first message (one of the plan's conversations). {@code requestId}: the same id when
   * the coach sends the same message again after a network error, so it is never answered nor paid twice.
   */
  start(text: string, photos: YoMatePhotoInput[], lang?: string, files: YoMateFileInput[] = [],
        requestId?: string): Observable<YoMateConversation> {
    return this.http.post<YoMateConversation>(`${this.base}/conversations`, { text, photos, lang, files, requestId }, QUIET);
  }

  send(id: string, text: string, photos: YoMatePhotoInput[], lang?: string, files: YoMateFileInput[] = [],
       requestId?: string): Observable<YoMateConversation> {
    return this.http.post<YoMateConversation>(`${this.base}/conversations/${encodeURIComponent(id)}/messages`,
      { text, photos, lang, files, requestId }, QUIET);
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
