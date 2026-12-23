import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Observable } from 'rxjs';
import { MyMoodService } from 'app/service/my-mood.service';
import { isoDate } from '@shared/models/program-schedule';
import { arLocaleOr, enOrAr } from '@shared/i18n/app-lang';

export const MOOD_FACES = ['😞', '😐', '🙂'];

/** The last 7 days, oldest first, today last. */
export function moodWeek(now: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i));
}

/** The face of `mood` (1, 2 or 3), « · » when there is none. */
export function moodFace(mood: number | undefined): string {
  return mood && mood >= 1 && mood <= 3 ? MOOD_FACES[mood - 1] : '·';
}

/**
 * « Humeur du jour » (2026-12-23), same as the app's MoodOfTheDayCard: the client touches one of 3 faces, once a day,
 * for themself only (the coach never sees it). Touching the same face takes it away. Below, their last 7 days.
 */
@Component({
  selector: 'app-mood-of-the-day',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="yc-card mood-card">
      <h3 class="yc-card-title">{{ fr ? 'Comment ça va aujourd’hui ?' : enOrAr('How are you today?') }}</h3>
      <p class="yc-subtitle">{{ fr ? 'Pour vous seul : votre coach ne le voit pas.' : enOrAr('Just for you: your coach does not see it.') }}</p>
      <div class="mood-card__faces">
        <button *ngFor="let face of faces; let i = index" type="button" class="mood-card__face"
                [class.is-chosen]="today === i + 1" [class.is-dimmed]="today && today !== i + 1"
                [attr.aria-pressed]="today === i + 1" [attr.aria-label]="labels[i]" [disabled]="saving"
                (click)="touch(i + 1)">{{ face }}</button>
      </div>
      <div *ngIf="hasWeek" class="mood-card__week">
        <span *ngFor="let day of week" class="mood-card__day">
          <span class="mood-card__day-face">{{ face(moods[key(day)]) }}</span>
          <span class="mood-card__day-name">{{ day | date: 'EEE' : undefined : locale }}</span>
        </span>
      </div>
    </section>
  `,
  styles: [`
    .mood-card { display: flex; flex-direction: column; gap: 2px; }
    .mood-card .yc-subtitle { margin: 0; font-size: 12.5px; }
    .mood-card__faces { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
    .mood-card__face {
      height: 56px; border-radius: 14px; border: 2px solid transparent; background: var(--yc-background);
      font-size: 30px; line-height: 1; cursor: pointer; transition: transform .12s, opacity .12s, border-color .12s;
    }
    .mood-card__face:hover:not(:disabled) { transform: scale(1.05); }
    .mood-card__face.is-chosen { border-color: var(--yc-primary); background: color-mix(in srgb, var(--yc-primary) 12%, transparent); }
    .mood-card__face.is-dimmed { opacity: .4; }
    .mood-card__week { display: flex; justify-content: space-between; margin-top: 14px; }
    .mood-card__day { display: flex; flex-direction: column; align-items: center; gap: 2px; }
    .mood-card__day-face { font-size: 18px; }
    .mood-card__day-name { font-size: 11px; color: var(--yc-text-secondary); }
  `],
})
export class MoodOfTheDayComponent implements OnInit {
  @Input() fr = false;
  /** The save failed: the page shows the message. */
  @Output() failed = new EventEmitter<string>();

  protected readonly enOrAr = enOrAr;
  readonly faces = MOOD_FACES;
  moods: Record<string, number> = {};
  saving = false;
  week = moodWeek(new Date());

  constructor(private api: MyMoodService) {}

  get locale(): string { return this.fr ? 'fr-FR' : arLocaleOr('en-US'); }
  get labels(): string[] {
    return this.fr ? ['Pas bien', 'Moyen', 'Bien'] : [enOrAr('Bad'), enOrAr('So-so'), enOrAr('Good')];
  }
  get today(): number | undefined { return this.moods[isoDate(new Date())]; }
  get hasWeek(): boolean { return this.week.some(day => !!this.moods[this.key(day)]); }

  key(day: Date): string { return isoDate(day); }
  face(mood: number | undefined): string { return moodFace(mood); }

  ngOnInit(): void {
    this.api.mine(7).subscribe({
      next: list => {
        const moods: Record<string, number> = {};
        for (const item of list || []) if (item?.date && item.mood >= 1 && item.mood <= 3) moods[item.date] = item.mood;
        this.moods = moods;
      },
      // No network: the faces stay empty, the client can still touch one later.
      error: () => {},
    });
  }

  touch(mood: number): void {
    if (this.saving) return;
    this.week = moodWeek(new Date());
    const day = isoDate(new Date());
    const before = this.moods[day];
    const clear = before === mood;
    const next = { ...this.moods };
    if (clear) delete next[day]; else next[day] = mood;
    this.moods = next;
    this.saving = true;
    const call: Observable<unknown> = clear ? this.api.clear(day) : this.api.set(day, mood);
    call.subscribe({
      next: () => (this.saving = false),
      error: () => {
        const back = { ...this.moods };
        if (before === undefined) delete back[day]; else back[day] = before;
        this.moods = back;
        this.saving = false;
        this.failed.emit(this.fr ? 'Pas de connexion. Réessayez.' : enOrAr('No connection. Try again.'));
      },
    });
  }
}
