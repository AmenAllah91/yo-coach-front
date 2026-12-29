import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from '../../../../../environments/environment';

/** A coach's reaction to a workout their client did (CE ClientMotivationService.Reaction). */
export interface WorkoutReaction {
  id: string;
  planId: string;
  dayId: string;
  emoji: string;
  note: string | null;
  createdAt: string;
  seen: boolean;
  /** Équipe 2026-12-29: the assistant who reacted; null = the head coach. */
  authorName?: string | null;
}

/** The reactions the coach can choose (the same as the server and the app). */
export const WORKOUT_REACTION_EMOJIS = ['👏', '💪', '🔥', '❤️', '🏆'];
export const WORKOUT_REACTION_NOTE_MAX = 200;

/**
 * « Féliciter votre client » (2026-12-23): an emoji and, if the coach wants, a short word on a workout the client did.
 * The client gets it as a notification and sees it on their Home and on the workout. Two clicks, no chat needed.
 */
@Component({
  selector: 'app-workout-reaction',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  template: `
    <section class="workout-reaction" *ngIf="clientId && planId && dayId">
      <strong>{{ (saved ? 'WORKOUT_REACTION_YOURS' : 'WORKOUT_REACTION_TITLE') | translate }}</strong>
      <small class="workout-reaction__by" *ngIf="saved?.authorName">{{ 'WORKOUT_REACTION_BY' | translate:{ name: saved?.authorName } }}</small>
      <div class="workout-reaction__emojis" role="group" [attr.aria-label]="'WORKOUT_REACTION_TITLE' | translate">
        <button type="button" *ngFor="let choice of emojis" [class.is-selected]="emoji === choice"
                [attr.aria-pressed]="emoji === choice" [disabled]="loading" (click)="emoji = choice">{{ choice }}</button>
      </div>
      <textarea rows="2" [maxlength]="noteMax" [(ngModel)]="note" [disabled]="loading"
                [placeholder]="'WORKOUT_REACTION_NOTE' | translate"></textarea>
      <div class="workout-reaction__actions">
        <span class="workout-reaction__error" *ngIf="failed">{{ 'WORKOUT_REACTION_FAILED' | translate }}</span>
        <button type="button" class="workout-reaction__send" [disabled]="!changed || sending" (click)="send()">
          {{ (sending ? 'WORKOUT_REACTION_SENDING' : saved && !changed ? 'WORKOUT_REACTION_SENT' : 'WORKOUT_REACTION_SEND') | translate }}
        </button>
      </div>
    </section>
  `,
  styles: [`
    .workout-reaction { margin: 14px 0 4px; padding: 14px 16px; border: 1px solid var(--border-color, #e5e7eb); border-radius: 14px; background: var(--card-bg, #fff); display: flex; flex-direction: column; gap: 10px; }
    .workout-reaction > strong { font-size: 14px; }
    .workout-reaction__by { margin-top: -6px; font-size: 12px; opacity: .7; }
    .workout-reaction__emojis { display: flex; gap: 10px; flex-wrap: wrap; }
    .workout-reaction__emojis button { width: 46px; height: 46px; border-radius: 50%; border: 1.5px solid var(--border-color, #e5e7eb); background: transparent; font-size: 22px; line-height: 1; cursor: pointer; transition: transform .12s, border-color .12s, background .12s; }
    .workout-reaction__emojis button:hover:not(:disabled) { transform: scale(1.08); }
    .workout-reaction__emojis button.is-selected { border-color: var(--primary-color, #0c86c8); background: color-mix(in srgb, var(--primary-color, #0c86c8) 14%, transparent); }
    .workout-reaction textarea { width: 100%; resize: vertical; border: 1px solid var(--border-color, #e5e7eb); border-radius: 10px; padding: 8px 10px; font: inherit; font-size: 14px; background: transparent; color: inherit; }
    .workout-reaction__actions { display: flex; align-items: center; justify-content: flex-end; gap: 12px; }
    .workout-reaction__error { color: #d93a3a; font-size: 13px; margin-right: auto; }
    .workout-reaction__send { border: 0; border-radius: 10px; padding: 8px 18px; font-weight: 600; background: var(--primary-color, #0c86c8); color: #fff; cursor: pointer; }
    .workout-reaction__send:disabled { opacity: .55; cursor: default; }
  `],
})
export class WorkoutReactionComponent implements OnChanges {
  @Input() clientId = '';
  @Input() planId = '';
  @Input() dayId = '';

  readonly emojis = WORKOUT_REACTION_EMOJIS;
  readonly noteMax = WORKOUT_REACTION_NOTE_MAX;
  private readonly url = `${environment.baseApiUrl}/api/program-schedule/workout-reactions`;

  saved: WorkoutReaction | null = null;
  emoji: string | null = null;
  note = '';
  loading = false;
  sending = false;
  failed = false;

  constructor(private http: HttpClient) {}

  get changed(): boolean {
    return !!this.emoji && (this.emoji !== this.saved?.emoji || this.note.trim() !== (this.saved?.note ?? ''));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.clientId || !this.planId || !this.dayId) return;
    if (changes['clientId'] || changes['planId'] || changes['dayId']) this.load();
  }

  private load(): void {
    this.saved = null;
    this.emoji = null;
    this.note = '';
    this.failed = false;
    this.loading = true;
    const wanted = { planId: this.planId, dayId: this.dayId };
    this.http.get<WorkoutReaction[]>(this.url, { params: { clientId: this.clientId } }).subscribe({
      next: (all) => {
        if (wanted.planId !== this.planId || wanted.dayId !== this.dayId) return;
        const mine = (all || []).find((r) => r.planId === this.planId && r.dayId === this.dayId) || null;
        this.saved = mine;
        this.emoji = mine?.emoji ?? null;
        this.note = mine?.note ?? '';
        this.loading = false;
      },
      // An older server: the coach can still react.
      error: () => { this.loading = false; },
    });
  }

  send(): void {
    if (!this.emoji || this.sending) return;
    this.sending = true;
    this.failed = false;
    const note = this.note.trim();
    this.http.put<WorkoutReaction>(this.url, {
      clientId: this.clientId, planId: this.planId, dayId: this.dayId, emoji: this.emoji, note: note || null,
    }).subscribe({
      next: (saved) => {
        this.saved = saved;
        this.note = saved.note ?? '';
        this.sending = false;
      },
      error: () => {
        this.failed = true;
        this.sending = false;
      },
    });
  }
}
