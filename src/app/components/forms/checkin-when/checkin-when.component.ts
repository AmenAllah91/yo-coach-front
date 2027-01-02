import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  CheckinWhen, WEEK_DAYS, WeekDay, defaultWhen, isoDay, prettyTime, weekdayName, whenError, whenRepeats, whenSentence,
} from './checkin-when';

let nextId = 0;

type Top = 'ONCE' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';

/**
 * « Quand ? » (2026-12-22), the same in every window that sends a check-in: Une fois (Maintenant / Demain / Autre
 * jour), Chaque semaine, Toutes les 2 semaines, Chaque mois. Then one sentence that says what will happen.
 */
@Component({
  selector: 'app-checkin-when',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="cw" role="group" [attr.aria-labelledby]="id + '-label'">
      <p class="cw__label" [id]="id + '-label'">{{ 'CIWHEN.TITLE' | translate }}</p>

      <div data-guide="checkin.when" class="cw__chips" role="radiogroup">
        <button *ngFor="let t of tops" type="button" class="cw__chip" role="radio"
                [class.is-on]="top === t" [attr.aria-checked]="top === t" (click)="pickTop(t)">
          {{ 'CIWHEN.TOP_' + t | translate }}
        </button>
      </div>

      <!-- Une fois -->
      <div class="cw__sub" *ngIf="top === 'ONCE'">
        <div class="cw__chips cw__chips--small" role="radiogroup">
          <button type="button" class="cw__chip" role="radio" [class.is-on]="onceKind === 'NOW'"
                  [attr.aria-checked]="onceKind === 'NOW'" (click)="pickOnce('NOW')">{{ 'CIWHEN.NOW' | translate }}</button>
          <button type="button" class="cw__chip" role="radio" [class.is-on]="onceKind === 'TOMORROW'"
                  [attr.aria-checked]="onceKind === 'TOMORROW'" (click)="pickOnce('TOMORROW')">{{ 'CIWHEN.TOMORROW' | translate }}</button>
          <button type="button" class="cw__chip" role="radio" [class.is-on]="onceKind === 'OTHER'"
                  [attr.aria-checked]="onceKind === 'OTHER'" (click)="pickOnce('OTHER')">{{ 'CIWHEN.OTHER_DAY' | translate }}</button>
        </div>
        <input *ngIf="onceKind === 'OTHER'" class="cw__input" type="date" [min]="todayIso" [value]="when.date"
               [attr.aria-label]="'CIWHEN.OTHER_DAY' | translate" (input)="set({ date: $any($event.target).value })" />
      </div>

      <!-- Chaque semaine / Toutes les 2 semaines -->
      <div class="cw__sub" *ngIf="top === 'WEEKLY' || top === 'BIWEEKLY'">
        <span class="cw__small">{{ 'CIWHEN.WHICH_DAY' | translate }}</span>
        <div class="cw__days" role="radiogroup">
          <button *ngFor="let d of days" type="button" class="cw__day" role="radio"
                  [class.is-on]="when.weekday === d" [attr.aria-checked]="when.weekday === d"
                  [attr.aria-label]="dayName(d)" [title]="dayName(d)" (click)="set({ weekday: d })">
            {{ dayName(d).charAt(0).toUpperCase() }}
          </button>
        </div>
      </div>

      <!-- Chaque mois -->
      <div class="cw__sub" *ngIf="top === 'MONTHLY'">
        <label class="cw__small" [for]="id + '-month'">{{ 'CIWHEN.WHICH_MONTH_DAY' | translate }}</label>
        <select class="cw__input" [id]="id + '-month'" [value]="'' + when.monthDay"
                (change)="setMonthDay($any($event.target).value)">
          <option *ngFor="let n of monthDays" [value]="'' + n" [selected]="when.monthDay === n">
            {{ n === 1 ? ('CIWHEN.MONTH_FIRST' | translate) : ('CIWHEN.MONTH_DAY' | translate: { day: n }) }}
          </option>
          <option value="END" [selected]="when.monthDay === 'END'">{{ 'CIWHEN.MONTH_END' | translate }}</option>
        </select>
      </div>

      <!-- L'heure : 8 h, sauf si le coach la change -->
      <div class="cw__time" *ngIf="when.choice !== 'NOW'">
        <ng-container *ngIf="!editTime; else timeInput">
          <span>{{ 'CIWHEN.AT' | translate: { time: timeText } }}</span>
          <button type="button" class="cw__link" (click)="editTime = true">{{ 'CIWHEN.CHANGE_TIME' | translate }}</button>
        </ng-container>
        <ng-template #timeInput>
          <label class="cw__small" [for]="id + '-time'">{{ 'CIWHEN.TIME' | translate }}</label>
          <input class="cw__input cw__input--time" type="time" [id]="id + '-time'" [value]="when.time"
                 (input)="set({ time: $any($event.target).value || '08:00' })" />
        </ng-template>
      </div>

      <p class="cw__sentence" aria-live="polite">{{ sentence }}</p>
      <!-- This client already has this check-in on a rhythm: said before, never a second series (2026-12-22) -->
      <p class="cw__replace" *ngIf="replaces && repeats">{{ 'CIWHEN.REPLACES' | translate: { line: replaces } }}</p>
      <p class="cw__error" role="alert" *ngIf="showErrors && error">{{ error | translate }}</p>
    </div>
  `,
  styles: [`
    .cw { display: grid; gap: 10px; }
    .cw__label { margin: 0; font-size: 14px; font-weight: 700; color: light-dark(#0f172a, #e8ecf6); }
    .cw__chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .cw__chip {
      height: 38px; padding: 0 14px; border-radius: 999px; cursor: pointer; font: inherit; font-size: 14px; font-weight: 600;
      border: 1px solid light-dark(#cbd5e1, #3a4149); background: light-dark(#fff, #121e32); color: light-dark(#334155, #d5dae3);
    }
    .cw__chips--small .cw__chip { height: 34px; font-size: 13px; }
    .cw__chip.is-on { border-color: #2563eb; background: #2563eb; color: #fff; }
    .cw__sub { display: grid; gap: 8px; padding-left: 2px; }
    .cw__small { font-size: 13px; font-weight: 600; color: light-dark(#475569, #a5abb4); }
    .cw__days { display: flex; flex-wrap: wrap; gap: 6px; }
    .cw__day {
      width: 38px; height: 38px; border-radius: 50%; cursor: pointer; font: inherit; font-size: 14px; font-weight: 700;
      border: 1px solid light-dark(#cbd5e1, #3a4149); background: light-dark(#fff, #121e32); color: light-dark(#334155, #d5dae3);
    }
    .cw__day.is-on { border-color: #2563eb; background: #2563eb; color: #fff; }
    .cw__input {
      max-width: 240px; height: 40px; padding: 0 10px; border-radius: 8px; font: inherit;
      border: 1px solid light-dark(#cbd5e1, #3a4149); background: light-dark(#fff, #121e32); color: inherit;
    }
    .cw__input--time { max-width: 140px; }
    .cw__time { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 14px; color: light-dark(#334155, #d5dae3); }
    .cw__link { padding: 0; border: 0; background: none; cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; color: #2563eb; text-decoration: underline; }
    .cw__sentence {
      margin: 2px 0 0; padding: 12px 14px; border-radius: 10px; font-size: 14px; line-height: 1.5;
      background: light-dark(#eff6ff, #172338); color: light-dark(#1e3a8a, #c7d8ff);
    }
    .cw__replace {
      margin: 0; padding: 10px 14px; border-radius: 10px; font-size: 13px; line-height: 1.45;
      background: light-dark(#fff7ed, #2a1d10); color: light-dark(#9a3412, #fdba74);
    }
    .cw__error { margin: 0; font-size: 13px; font-weight: 600; color: light-dark(#b91c1c, #ff8a7d); }
  `],
})
export class CheckinWhenComponent {
  readonly id = `checkin-when-${++nextId}`;
  readonly tops: Top[] = ['ONCE', 'WEEKLY', 'BIWEEKLY', 'MONTHLY'];
  readonly days = WEEK_DAYS;
  readonly monthDays = Array.from({ length: 28 }, (_, i) => i + 1);

  @Input() when: CheckinWhen = defaultWhen();
  /** The client's first name, or « Chacun de vos 3 clients ». */
  @Input() who = '';
  /** The check-in's title. */
  @Input() title = '';
  @Input() showErrors = false;
  /** The rhythm this client already has for this check-in (« Chaque lundi à 8 h »): the new one replaces it. */
  @Input() replaces = '';
  /** Sends on hold (read-only account, plan without check-ins): the sentence says it leaves once unblocked. */
  @Input() paused = false;
  /** The client's zone, when known (client file): « 8 h (heure de Julie) » if the coach's clock differs. */
  @Input() clientTimeZone: string | null | undefined = '';
  @Output() whenChange = new EventEmitter<CheckinWhen>();

  editTime = false;
  private otherDay = false;

  constructor(private translate: TranslateService) {}

  get lang(): string {
    return this.translate.currentLang || this.translate.defaultLang || 'fr';
  }

  get todayIso(): string {
    return isoDay(new Date());
  }

  get top(): Top {
    return this.when.choice === 'NOW' ? 'ONCE' : this.when.choice;
  }

  get onceKind(): 'NOW' | 'TOMORROW' | 'OTHER' {
    if (this.when.choice === 'NOW') return 'NOW';
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return !this.otherDay && this.when.date === isoDay(tomorrow) ? 'TOMORROW' : 'OTHER';
  }

  get timeText(): string {
    return prettyTime(this.when.time, this.lang);
  }

  get sentence(): string {
    return whenSentence(this.translate, this.when, this.who, this.title, this.lang, new Date(),
      { paused: this.paused, clientTimeZone: this.clientTimeZone });
  }

  get repeats(): boolean {
    return whenRepeats(this.when);
  }

  get error(): string | null {
    return whenError(this.when);
  }

  dayName(day: WeekDay): string {
    return weekdayName(day, this.lang);
  }

  pickTop(top: Top): void {
    if (top === this.top) return;
    this.otherDay = false;
    this.set({ choice: top === 'ONCE' ? 'NOW' : top });
  }

  pickOnce(kind: 'NOW' | 'TOMORROW' | 'OTHER'): void {
    this.otherDay = kind === 'OTHER';
    if (kind === 'NOW') return this.set({ choice: 'NOW' });
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    this.set({ choice: 'ONCE', date: kind === 'TOMORROW' || !this.when.date ? isoDay(tomorrow) : this.when.date });
  }

  setMonthDay(value: string): void {
    this.set({ monthDay: value === 'END' ? 'END' : Number(value) });
  }

  set(patch: Partial<CheckinWhen>): void {
    this.when = { ...this.when, ...patch };
    this.whenChange.emit(this.when);
  }
}
