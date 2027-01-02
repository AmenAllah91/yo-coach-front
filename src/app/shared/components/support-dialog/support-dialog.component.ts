import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subject, takeUntil } from 'rxjs';
import { SUPPORT_EMAIL } from 'app/shared/support-contact';
import { SUPPORT_MESSAGE_MAX, SupportService, SupportTopic } from 'app/service/support.service';
import { AuthService } from 'app/config/auth.service';

/**
 * « Aide » (2026-12-15): a topic, a message, « Envoyer ». The page, the version and the browser are added by
 * themselves. If the sending fails, the support address is shown with « Copier » so the coach is never stuck.
 */
@Component({
  selector: 'app-support-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule],
  templateUrl: './support-dialog.component.html',
  styleUrls: ['./support-dialog.component.scss'],
})
export class SupportDialogComponent implements OnInit, OnDestroy {
  readonly topics: SupportTopic[] = ['BUG', 'QUESTION', 'BILLING', 'IDEA', 'OTHER'];
  readonly max = SUPPORT_MESSAGE_MAX;
  readonly supportEmail = SUPPORT_EMAIL;

  isOpen = false;
  topic: SupportTopic = 'QUESTION';
  message = '';
  state: 'form' | 'sending' | 'sent' | 'failed' | 'tooMany' = 'form';
  copied = false;
  /** A client (Réglages › Aide): the buttons take the coach's color, not YoCoach's night (2026-12-27). */
  forClient = false;
  /**
   * « Support YoCoach » (2027-01-02): a coach talks live with the team in app-support-chat; this e-mail window stays
   * for the other accounts. Nothing is shown before the roles are known.
   */
  chatInstead = true;

  private readonly destroy$ = new Subject<void>();

  constructor(private support: SupportService, private translate: TranslateService, private auth: AuthService) {}

  ngOnInit(): void {
    this.auth.extractRoles().then(
      roles => (this.forClient = roles.includes('ROLE_CLIENT') && !roles.includes('ROLE_COACH')),
      () => undefined,
    );
    this.auth.realRoles().then(
      roles => (this.chatInstead = roles.includes('ROLE_COACH')),
      () => (this.chatInstead = false),
    );
    this.support.isOpen$.pipe(takeUntil(this.destroy$)).subscribe(open => {
      if (open && !this.isOpen) {
        this.state = 'form';
        this.copied = false;
      }
      this.isOpen = open;
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get canSend(): boolean {
    return this.state === 'form' && this.message.trim().length > 0 && this.message.length <= this.max;
  }

  send(): void {
    if (!this.canSend) return;
    this.state = 'sending';
    this.support.send({
      topic: this.topic,
      message: this.message.trim(),
      page: window.location.href,
      appVersion: '',
      browser: navigator.userAgent,
      language: this.translate.currentLang ?? '',
    }).subscribe({
      next: () => {
        this.state = 'sent';
        this.message = '';
        this.topic = 'QUESTION';
      },
      error: (error: HttpErrorResponse) => {
        this.state = error.status === 429 ? 'tooMany' : 'failed';
      },
    });
  }

  /** Back to the form with the text kept (after a failure). */
  retry(): void {
    this.state = 'form';
  }

  copyAddress(): void {
    navigator.clipboard?.writeText(this.supportEmail).then(() => (this.copied = true), () => (this.copied = false));
  }

  /** A click beside the window closes it only when nothing is typed: the text is never lost by mistake. */
  onBackdropClick(): void {
    if (this.state === 'sending') return;
    if (this.state === 'form' && this.message.trim()) return;
    this.close();
  }

  close(): void {
    if (this.state === 'sending') return;
    this.support.close();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen && !this.chatInstead) this.onBackdropClick();
  }

  onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      this.send();
    }
  }
}
