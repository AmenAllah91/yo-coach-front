import { CommonModule } from '@angular/common';
import {
  AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges, ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';

import { CoachInvite } from 'app/service/coach-invites.service';
import { ToastService } from 'app/service/toast.service';
import { CARD_HEIGHT, CARD_WIDTH, InviteCardTexts, drawInviteCard } from './invite-card.drawing';

/**
 * 2026-12-24: the invitation card of a coach, as a story image. The admin types the first and last name shown on it,
 * can hide the code (to post in a story), then downloads or shares the picture.
 * 2027-01-01: it also opens for a code already used, so the coach can share it: the code is always hidden then (it no
 * longer works) and there is no private message (its link leads to a used code).
 */
@Component({
  selector: 'app-invite-card',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule],
  templateUrl: './invite-card.component.html',
  styleUrl: './invite-card.component.scss',
})
export class InviteCardComponent implements OnChanges, AfterViewInit {
  @Input({ required: true }) invite!: CoachInvite;
  /** The private message (link + code) to send with the card. */
  @Input() message = '';
  /** 2027-01-01: the coach's own Founding Coach badge, for a code already used (null: the code's box). */
  @Input() founding: boolean | null = null;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('canvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  readonly width = CARD_WIDTH;
  readonly height = CARD_HEIGHT;
  name = '';
  hideCode = false;
  busy = false;
  private logo: HTMLImageElement | null = null;

  constructor(private translate: TranslateService, private toast: ToastService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['invite']) {
      // The name typed when the code was made, without what follows a comma (« Sami, coach salle X » → « Sami »).
      // Only when the invitation changes: the badge read afterwards must not undo a name being typed.
      this.name = (this.invite?.name ?? '').split(',')[0].trim();
      this.hideCode = this.used;
    }
    this.draw();
  }

  /** 2027-01-01: the coach already signed up with this code: the card is only for their story. */
  get used(): boolean {
    return this.invite?.status === 'USED';
  }

  ngAfterViewInit(): void {
    const img = new Image();
    img.onload = () => {
      this.logo = img;
      this.draw();
    };
    img.src = 'assets/logo/yocoach-logo-transparent.png';
    this.draw();
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.closed.emit();
  }

  get canShare(): boolean {
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    try {
      return typeof nav.share === 'function' && !!nav.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] });
    } catch {
      return false;
    }
  }

  private texts(): InviteCardTexts {
    const tr = (k: string) => this.translate.instant(k);
    return {
      eyebrow: tr('INVITE_CARD_EYEBROW'),
      forLabel: tr('INVITE_CARD_FOR'),
      headline: tr('INVITE_CARD_HEADLINE'),
      lead: tr('INVITE_CARD_LEAD'),
      founding: tr('INVITE_CARD_FOUNDING'),
      early: tr('INVITE_CARD_EARLY'),
      codeLabel: tr('INVITE_CARD_CODE_LABEL'),
      codeHidden: tr('INVITE_CARD_CODE_HIDDEN'),
      footer: tr('INVITE_CARD_FOOTER'),
      site: 'yo-coach.app',
    };
  }

  draw(): void {
    const canvas = this.canvasRef?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !this.invite) return;
    drawInviteCard(ctx, {
      name: this.name,
      code: this.invite.code,
      founding: this.founding ?? !!this.invite.foundingCoach,
      hideCode: this.hideCode || this.used,
      rtl: document.documentElement.dir === 'rtl' || this.translate.currentLang === 'ar',
      texts: this.texts(),
    }, this.logo);
  }

  private fileName(): string {
    const slug = (this.name || 'coach').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'coach';
    return `invitation-yocoach-${slug}${this.hideCode ? '-story' : ''}.png`;
  }

  private blob(): Promise<Blob | null> {
    this.draw();
    return new Promise((resolve) => {
      const canvas = this.canvasRef?.nativeElement;
      if (!canvas) return resolve(null);
      canvas.toBlob((b) => resolve(b), 'image/png');
    });
  }

  async download(): Promise<void> {
    this.busy = true;
    const blob = await this.blob();
    this.busy = false;
    if (!blob) {
      this.toast.show({ type: 'error', title: this.translate.instant('INVITE_CARD_ERROR') });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.fileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async share(): Promise<void> {
    this.busy = true;
    const blob = await this.blob();
    this.busy = false;
    if (!blob) return;
    const file = new File([blob], this.fileName(), { type: 'image/png' });
    try {
      await navigator.share({ files: [file], text: this.hideCode ? this.caption : this.privateMessage });
    } catch {
      /* closed by the admin: nothing to say */
    }
  }

  /** The text a coach can put under the story. */
  get caption(): string {
    return this.translate.instant('INVITE_CARD_CAPTION');
  }

  get privateMessage(): string {
    return this.message;
  }

  async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.show({ type: 'success', title: this.translate.instant('INVITE_COPIED') });
    } catch {
      this.toast.show({ type: 'error', title: this.translate.instant('INVITE_COPY_ERROR') });
    }
  }
}
