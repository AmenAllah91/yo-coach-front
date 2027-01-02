import {
  Component, DestroyRef, ElementRef, HostListener, OnInit, ViewChild, effect, inject, signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { AuthService } from 'app/config/auth.service';
import { SupportService } from 'app/service/support.service';
import {
  SUPPORT_CHAT_MAX, SUPPORT_FILE_MAX, SupportChatService, SupportLine,
} from 'app/service/support-chat.service';

/** The text of a centered line of the thread (« Amen, de l'équipe YoCoach, a rejoint la conversation »). */
export function supportEventKey(line: SupportLine): string {
  switch (line.event) {
    case 'RECEIVED': return line.detail === 'ONLINE' ? 'SUPPORT_CHAT.EVENT_RECEIVED_ONLINE' : 'SUPPORT_CHAT.EVENT_RECEIVED_OFFLINE';
    case 'NEW_REQUEST': return 'SUPPORT_CHAT.EVENT_NEW_REQUEST';
    case 'JOINED': return 'SUPPORT_CHAT.EVENT_JOINED';
    case 'HANDED_OVER': return 'SUPPORT_CHAT.EVENT_HANDED_OVER';
    case 'CLOSED': return 'SUPPORT_CHAT.EVENT_CLOSED';
    case 'AUTO_CLOSED': return 'SUPPORT_CHAT.EVENT_AUTO_CLOSED';
    case 'RESOLVED': return 'SUPPORT_CHAT.EVENT_RESOLVED';
    case 'REOPENED': return 'SUPPORT_CHAT.EVENT_REOPENED';
    default: return '';
  }
}

/**
 * « Support YoCoach » (2027-01-02): the coach's conversation with the YoCoach team, in a window like the Messages
 * bubble (bottom right). Opened by « ? › Contacter le support », the name menu, Réglages › Aide, the pinned row of
 * Messages and the notifications. Placed once in the main layout; closing it keeps what was typed.
 */
@Component({
  selector: 'app-support-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule],
  templateUrl: './support-chat.component.html',
  styleUrls: ['./support-chat.component.scss'],
})
export class SupportChatComponent implements OnInit {
  readonly chat = inject(SupportChatService);
  private readonly support = inject(SupportService);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly max = SUPPORT_CHAT_MAX;
  readonly faces: { value: 1 | 2 | 3; emoji: string; label: string }[] = [
    { value: 1, emoji: '🙁', label: 'SUPPORT_CHAT.RATE_BAD' },
    { value: 2, emoji: '🙂', label: 'SUPPORT_CHAT.RATE_OK' },
    { value: 3, emoji: '😀', label: 'SUPPORT_CHAT.RATE_GREAT' },
  ];

  /** A coach account: the window exists only for them (the others keep the e-mail window). */
  isCoach = false;
  text = '';
  file: File | null = null;
  filePreview: string | null = null;
  error: string | null = null;
  answering = false;
  rated = signal(false);
  loadingOlder = false;
  /** Short-lived addresses of the pictures and files, by message. */
  readonly urls: Record<string, string> = {};
  private readonly asked = new Set<string>();
  /** Pictures being sent: the local picture, until the server's line comes back. */
  private readonly localPictures = new Map<string, string>();
  private stickToBottom = true;

  @ViewChild('scroller') scroller?: ElementRef<HTMLElement>;
  @ViewChild('field') field?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;

  constructor() {
    // New lines, the typing line or the cards: down to the last line, unless the coach reads older ones.
    effect(() => {
      this.chat.lines();
      this.chat.typingName();
      this.chat.ticket();
      if (this.stickToBottom) this.scrollToBottom();
    });
  }

  ngOnInit(): void {
    this.auth.realRoles().then(roles => {
      this.isCoach = roles.includes('ROLE_COACH');
      if (this.isCoach) void this.chat.start();
    }, () => undefined);
    this.support.isOpen$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(async open => {
      const roles = await this.auth.realRoles().catch(() => [] as string[]);
      if (!roles.includes('ROLE_COACH')) return;
      this.isCoach = true;
      if (open && !this.chat.open()) {
        this.stickToBottom = true;
        this.rated.set(false);
        this.error = null;
        this.chat.show();
        setTimeout(() => this.field?.nativeElement.focus(), 60);
      } else if (!open && this.chat.open()) {
        this.chat.hide();
      }
    });
  }

  close(): void {
    this.support.close();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.chat.open()) this.close();
  }

  // ── The header ─────────────────────────────────────────────────────────────
  get assigneeName(): string | null {
    const ticket = this.chat.ticket();
    return ticket?.status === 'IN_PROGRESS' && ticket.assigneeName ? ticket.assigneeName : null;
  }

  // ── The lines ──────────────────────────────────────────────────────────────
  eventKey(line: SupportLine): string {
    return supportEventKey(line);
  }

  eventParams(line: SupportLine): Record<string, string> {
    return {
      name: line.authorName || this.translate.instant('SUPPORT_CHAT.TEAM'),
      date: new Date(line.createdAt).toLocaleDateString(this.locale(), { day: 'numeric', month: 'long' }),
    };
  }

  isMine(line: SupportLine): boolean {
    return line.authorRole === 'COACH';
  }

  /** The name above a message of the team, only where the author changes. */
  showAuthor(index: number): boolean {
    const lines = this.chat.lines();
    const line = lines[index];
    if (line.authorRole !== 'SUPPORT') return false;
    const before = lines[index - 1];
    return !before || before.authorRole !== 'SUPPORT' || before.authorName !== line.authorName;
  }

  /** « Aujourd'hui », « Hier » or the date, above the first line of each day. */
  dayLabel(index: number): string | null {
    const lines = this.chat.lines();
    const day = lines[index].createdAt.slice(0, 10);
    const local = (iso: string) => new Date(iso).toDateString();
    if (index > 0 && local(lines[index - 1].createdAt) === local(lines[index].createdAt)) return null;
    const date = new Date(lines[index].createdAt);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return this.translate.instant('SUPPORT_CHAT.TODAY');
    if (date.toDateString() === yesterday.toDateString()) return this.translate.instant('SUPPORT_CHAT.YESTERDAY');
    return day ? date.toLocaleDateString(this.locale(), { weekday: 'long', day: 'numeric', month: 'long' }) : null;
  }

  time(line: SupportLine): string {
    return new Date(line.createdAt).toLocaleTimeString(this.locale(), { hour: '2-digit', minute: '2-digit' });
  }

  /** « Vu » under the coach's last message, once the team has read it. */
  seen(line: SupportLine): boolean {
    const last = this.chat.lastCoachLine();
    const readAt = this.chat.supportLastReadAt();
    return !!last && last.id === line.id && !!readAt && readAt >= line.createdAt;
  }

  pictureUrl(line: SupportLine): string | null {
    if (line.pending || line.failed) return this.localPictures.get(line.id) ?? null;
    return this.fileUrlOf(line);
  }

  fileUrlOf(line: SupportLine): string | null {
    if (!line.hasAttachment || line.pending || line.failed) return null;
    if (this.urls[line.id]) return this.urls[line.id];
    if (!this.asked.has(line.id)) {
      this.asked.add(line.id);
      this.chat.fileUrl(line.id).subscribe({ next: url => (this.urls[line.id] = url), error: () => undefined });
    }
    return null;
  }

  sizeLabel(bytes?: number | null): string {
    if (!bytes) return '';
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  }

  onScroll(): void {
    const el = this.scroller?.nativeElement;
    if (!el) return;
    this.stickToBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  loadOlder(): void {
    const el = this.scroller?.nativeElement;
    if (this.loadingOlder || !el) return;
    this.loadingOlder = true;
    const before = el.scrollHeight;
    this.stickToBottom = false;
    this.chat.loadOlder().subscribe({
      next: () => {
        this.loadingOlder = false;
        // The line read stays where it was.
        requestAnimationFrame(() => (el.scrollTop += el.scrollHeight - before));
      },
      error: () => (this.loadingOlder = false),
    });
  }

  // ── « C'est réglé ? » and the faces ────────────────────────────────────────
  answer(resolved: boolean): void {
    if (this.answering) return;
    this.answering = true;
    this.stickToBottom = true;
    this.chat.answer(resolved).subscribe({
      next: () => (this.answering = false),
      error: () => {
        this.answering = false;
        this.error = 'SUPPORT_CHAT.ERROR';
      },
    });
  }

  rate(value: 1 | 2 | 3): void {
    if (this.answering) return;
    this.answering = true;
    this.chat.rate(value).subscribe({
      next: () => {
        this.answering = false;
        this.rated.set(true);
      },
      error: () => {
        this.answering = false;
        this.error = 'SUPPORT_CHAT.ERROR';
      },
    });
  }

  // ── Writing ────────────────────────────────────────────────────────────────
  get canSend(): boolean {
    return (!!this.text.trim() || !!this.file) && this.text.length <= this.max;
  }

  onInput(): void {
    this.error = null;
    this.autoGrow();
    if (this.text.trim()) this.chat.typing();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.send();
    }
  }

  pickFile(): void {
    this.fileInput?.nativeElement.click();
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    if (file.size > SUPPORT_FILE_MAX) {
      this.error = 'SUPPORT_CHAT.FILE_TOO_BIG';
      return;
    }
    if (file.type.startsWith('audio/') || file.type.startsWith('video/')) {
      this.error = 'SUPPORT_CHAT.FILE_REFUSED';
      return;
    }
    this.removeFile();
    this.file = file;
    this.filePreview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    this.error = null;
    this.field?.nativeElement.focus();
  }

  removeFile(): void {
    if (this.filePreview) URL.revokeObjectURL(this.filePreview);
    this.file = null;
    this.filePreview = null;
  }

  /** A picture pasted in the field (a screenshot) is attached. */
  onPaste(event: ClipboardEvent): void {
    const item = Array.from(event.clipboardData?.items ?? []).find(i => i.kind === 'file' && i.type.startsWith('image/'));
    const pasted = item?.getAsFile();
    if (!pasted) return;
    event.preventDefault();
    const name = pasted.name && pasted.name !== 'image.png' ? pasted.name : `capture-${Date.now()}.png`;
    this.onFile({ target: { files: [new File([pasted], name, { type: pasted.type })], value: '' } } as any);
  }

  send(): void {
    if (!this.canSend) return;
    const text = this.text.trim();
    const file = this.file;
    const preview = this.filePreview;
    this.text = '';
    this.file = null;
    this.filePreview = null;
    this.error = null;
    this.stickToBottom = true;
    this.autoGrow();
    const request = file ? this.chat.sendFile(file, text) : this.chat.send(text);
    if (file && preview) {
      const pending = this.chat.lines()[this.chat.lines().length - 1];
      if (pending?.pending) this.localPictures.set(pending.id, preview);
    }
    request.subscribe({
      next: () => undefined,
      error: (error: HttpErrorResponse) => {
        this.error = error.status === 429 ? 'SUPPORT_CHAT.TOO_MANY'
          : error.status === 413 ? 'SUPPORT_CHAT.FILE_TOO_BIG'
          : error.status === 400 && file ? 'SUPPORT_CHAT.FILE_REFUSED'
          : 'SUPPORT_CHAT.SEND_FAILED';
      },
    });
  }

  /** A line that did not leave: its text goes back in the field, the line goes. */
  retry(line: SupportLine): void {
    this.chat.dropFailed(line.id);
    if (line.content && !this.text.trim()) this.text = line.content;
    this.localPictures.delete(line.id);
    this.error = null;
    setTimeout(() => {
      this.autoGrow();
      this.field?.nativeElement.focus();
    });
  }

  private autoGrow(): void {
    const el = this.field?.nativeElement;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }

  private scrollToBottom(): void {
    requestAnimationFrame(() => {
      const el = this.scroller?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  private locale(): string {
    const lang = this.translate.currentLang || 'fr';
    return lang === 'ar' ? 'ar-TN' : lang === 'en' ? 'en-GB' : 'fr-FR';
  }
}
