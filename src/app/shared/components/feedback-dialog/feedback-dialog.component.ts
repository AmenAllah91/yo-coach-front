import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subject, takeUntil } from 'rxjs';
import { AppFeedbackService, FEEDBACK_MESSAGE_MAX, FeedbackMood } from 'app/service/app-feedback.service';

/**
 * « Ton avis » (2026-12-14): three faces, an optional sentence, « Envoyer ». Opened only from the account menu, never
 * by itself, so it does not bother anyone. The page is added by itself (path only).
 */
@Component({
  selector: 'app-feedback-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule],
  templateUrl: './feedback-dialog.component.html',
  styleUrls: ['../support-dialog/support-dialog.component.scss', './feedback-dialog.component.scss'],
})
export class FeedbackDialogComponent implements OnInit, OnDestroy {
  readonly moods: { value: FeedbackMood; face: string; label: string }[] = [
    { value: 'BAD', face: '🙁', label: 'FEEDBACK.MOOD_BAD' },
    { value: 'OK', face: '😐', label: 'FEEDBACK.MOOD_OK' },
    { value: 'GOOD', face: '😍', label: 'FEEDBACK.MOOD_GOOD' },
  ];
  readonly max = FEEDBACK_MESSAGE_MAX;

  isOpen = false;
  mood: FeedbackMood | null = null;
  message = '';
  state: 'form' | 'sending' | 'sent' | 'failed' | 'tooMany' = 'form';

  private readonly destroy$ = new Subject<void>();
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private feedback: AppFeedbackService) {}

  ngOnInit(): void {
    this.feedback.isOpen$.pipe(takeUntil(this.destroy$)).subscribe(open => {
      if (open && !this.isOpen) this.state = 'form';
      this.isOpen = open;
    });
  }

  ngOnDestroy(): void {
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  get canSend(): boolean {
    return this.state === 'form' && (!!this.mood || this.message.trim().length > 0) && this.message.length <= this.max;
  }

  pick(mood: FeedbackMood): void {
    if (this.state !== 'form') return;
    this.mood = this.mood === mood ? null : mood;
  }

  send(): void {
    if (!this.canSend) return;
    this.state = 'sending';
    this.feedback.send({ mood: this.mood, message: this.message.trim() || null, page: window.location.pathname }).subscribe({
      next: () => {
        this.state = 'sent';
        this.mood = null;
        this.message = '';
        // The thank-you goes away by itself: nothing more to click.
        this.closeTimer = setTimeout(() => this.close(), 2500);
      },
      error: (error: HttpErrorResponse) => { this.state = error.status === 429 ? 'tooMany' : 'failed'; },
    });
  }

  retry(): void { this.state = 'form'; }

  /** A click beside the window closes it only when nothing is typed: the text is never lost by mistake. */
  onBackdropClick(): void {
    if (this.state === 'sending') return;
    if (this.state === 'form' && this.message.trim()) return;
    this.close();
  }

  close(): void {
    if (this.state === 'sending') return;
    if (this.closeTimer) { clearTimeout(this.closeTimer); this.closeTimer = null; }
    this.feedback.close();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void { if (this.isOpen) this.onBackdropClick(); }

  onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); this.send(); }
  }
}
