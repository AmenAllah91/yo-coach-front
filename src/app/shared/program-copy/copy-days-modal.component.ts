import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';
import { DAYS_PER_WEEK, DayCopy, weekCopies } from './program-day-copy';

export type CopyDaysMode = 'day' | 'week' | 'paste' | 'meal';

/**
 * Picks where a day (or a week) is copied, in one click per target:
 *  - day: the selected day onto other days (or kept for another program),
 *  - week: a whole week onto other weeks (its empty days are not copied),
 *  - paste: the day kept from another program onto several days,
 *  - meal: one meal of the selected day onto other days (« Copier ce repas vers d'autres jours », 2026-12-09).
 * Past days of a client's program are locked: their history is not overwritten.
 * Same rule on every screen (editor, client page, Calendrier): only the empty days receive the copy, unless the coach
 * ticks « Remplacer aussi les jours déjà remplis » (then the warning says how many are replaced).
 */
@Component({
  selector: 'app-copy-days-modal',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule],
  template: `
    <div class="cd" role="dialog" aria-modal="true" aria-labelledby="cd-title" (keydown.escape)="close.emit()">
      <div class="cd__backdrop" (click)="close.emit()"></div>
      <section class="cd__card">
        <header class="cd__head">
          <span class="cd__icon"><i-feather [name]="mode === 'paste' ? 'clipboard' : 'copy'"></i-feather></span>
          <div class="cd__headText">
            <h2 id="cd-title" class="cd__title">
              <ng-container [ngSwitch]="mode">
                <ng-container *ngSwitchCase="'week'">
                  <ng-container *ngIf="startDate; else weekNumberTitle">{{ 'COPY_DAYS.TITLE_WEEK_DATES_TO' | translate:{ from: weekDay(sourceWeek, 0), to: weekDay(sourceWeek, 6) } }}</ng-container>
                  <ng-template #weekNumberTitle>{{ 'COPY_DAYS.TITLE_WEEK_TO' | translate:{ week: sourceWeek } }}</ng-template>
                </ng-container>
                <ng-container *ngSwitchCase="'paste'">{{ 'COPY_DAYS.TITLE_PASTE' | translate }}</ng-container>
                <ng-container *ngSwitchCase="'meal'">{{ 'COPY_DAYS.TITLE_MEAL' | translate:{ meal: mealName } }}</ng-container>
                <ng-container *ngSwitchDefault>{{ 'COPY_DAYS.TITLE_DAY' | translate:{ week: weekOf(sourceIndex ?? 0), day: ((sourceIndex ?? 0) % 7) + 1 } }}</ng-container>
              </ng-container>
            </h2>
            <p class="cd__sub">
              <ng-container [ngSwitch]="mode">
                <ng-container *ngSwitchCase="'week'">{{ 'COPY_DAYS.SUB_WEEK' | translate }}</ng-container>
                <ng-container *ngSwitchCase="'paste'">{{ sourceLabel }}</ng-container>
                <ng-container *ngSwitchCase="'meal'">{{ (mealNamed ? 'COPY_DAYS.SUB_MEAL' : 'COPY_DAYS.SUB_MEAL_NUMBER') | translate:{ meal: mealName } }}</ng-container>
                <ng-container *ngSwitchDefault>{{ 'COPY_DAYS.SUB_DAY' | translate }}</ng-container>
              </ng-container>
            </p>
          </div>
          <button type="button" class="cd__close" [attr.aria-label]="'CLOSE' | translate" (click)="close.emit()">
            <i-feather name="x"></i-feather>
          </button>
        </header>

        <div class="cd__chips">
          <ng-container *ngIf="mode === 'week'; else dayChips">
            <button type="button" class="cd__chip" [disabled]="sourceWeek >= weekCount" (click)="selectNextWeek()">{{ 'COPY_DAYS.NEXT_WEEK' | translate }}</button>
            <button type="button" class="cd__chip" [disabled]="sourceWeek >= weekCount" (click)="selectFollowingWeeks()">{{ 'COPY_DAYS.FOLLOWING_WEEKS' | translate }}</button>
          </ng-container>
          <ng-template #dayChips>
            <button type="button" class="cd__chip" *ngIf="sourceIndex !== null && weekCount > 1" (click)="selectSameWeekday()">
              {{ 'COPY_DAYS.SAME_DAY_EVERY_WEEK' | translate:{ day: (sourceIndex % 7) + 1 } }}
            </button>
            <button type="button" class="cd__chip" *ngIf="mode !== 'meal'" (click)="selectEmptyDays()">{{ 'COPY_DAYS.EMPTY_DAYS' | translate }}</button>
            <button type="button" class="cd__chip" (click)="selectAll()">{{ 'COPY_DAYS.ALL_DAYS' | translate }}</button>
          </ng-template>
          <button type="button" class="cd__chip cd__chip--ghost" *ngIf="selected.size" (click)="selected.clear()">{{ 'COPY_DAYS.CLEAR' | translate }}</button>
        </div>

        <div class="cd__body">
          <!-- Weeks: one row each, with how many of its days are filled. -->
          <ng-container *ngIf="mode === 'week'; else daysGrid">
            <button
              *ngFor="let week of weeks"
              type="button"
              class="cd__week"
              [class.is-on]="selected.has(week)"
              [class.is-source]="week === sourceWeek"
              [disabled]="week === sourceWeek || weekLocked(week)"
              [attr.aria-pressed]="selected.has(week)"
              (click)="toggle(week)"
            >
              <span class="cd__check"><i-feather name="check"></i-feather></span>
              <strong *ngIf="startDate; else weekNumber">{{ weekDay(week, 0) }} – {{ weekDay(week, 6) }}</strong>
              <ng-template #weekNumber><strong>{{ 'WEEK_NUMBER' | translate:{ number: week } }}</strong></ng-template>
              <small *ngIf="week === sourceWeek; else weekInfo">{{ 'COPY_DAYS.SOURCE_WEEK' | translate }}</small>
              <ng-template #weekInfo>
                <small *ngIf="weekLocked(week); else weekFill">{{ 'COPY_DAYS.PAST_WEEK' | translate }}</small>
                <ng-template #weekFill><small>{{ 'PROGRAM_DAYS_FILLED_SHORT' | translate:{ count: filledInWeek(week), total: daysInWeek(week) } }}</small></ng-template>
              </ng-template>
            </button>
            <p class="cd__note"><i-feather name="info"></i-feather>{{ 'COPY_DAYS.WEEK_EMPTY_SKIPPED' | translate }}</p>
          </ng-container>

          <!-- Days: weeks in rows, the 7 days in columns; a dot marks a day that already has content. -->
          <ng-template #daysGrid>
            <div class="cd__grid" *ngFor="let week of weeks">
              <span class="cd__weekLabel">{{ 'COPY_DAYS.WEEK_SHORT' | translate:{ number: week } }}</span>
              <div class="cd__days">
                <button
                  *ngFor="let index of daysOf(week)"
                  type="button"
                  class="cd__day"
                  [class.is-on]="selected.has(index)"
                  [class.is-source]="index === sourceIndex"
                  [class.is-locked]="isLocked(index) && index !== sourceIndex"
                  [disabled]="index === sourceIndex || isLocked(index)"
                  [attr.aria-pressed]="selected.has(index)"
                  [attr.title]="dayTitle(index, week) | translate:{ week: week, day: (index % 7) + 1, meal: mealName, replaced: replacedMeals[index] || '' }"
                  (click)="toggle(index)"
                >
                  <!-- The copied day shows as the source, even when it is past (copying from it changes nothing). -->
                  <i-feather *ngIf="isLocked(index) && index !== sourceIndex; else dayNumber" name="lock" class="cd__lock"></i-feather>
                  <ng-template #dayNumber>{{ (index % 7) + 1 }}</ng-template>
                  <span class="cd__dot" *ngIf="filled[index] && index !== sourceIndex && !isLocked(index)"></span>
                </button>
              </div>
            </div>
            <div class="cd__legend">
              <span><span class="cd__dot cd__dot--legend"></span>{{ (mode === 'meal' ? 'COPY_DAYS.LEGEND_HAS_MEAL' : 'COPY_DAYS.LEGEND_FILLED') | translate:{ meal: mealName } }}</span>
              <span *ngIf="hasLocked"><i-feather name="lock" class="cd__lock cd__lock--legend"></i-feather>{{ (mode === 'meal' ? 'COPY_DAYS.LEGEND_MEAL_LOCKED' : 'COPY_DAYS.LEGEND_PAST') | translate }}</span>
            </div>
          </ng-template>
        </div>

        <footer class="cd__foot">
          <label class="cd__replace" *ngIf="mode !== 'meal'">
            <input type="checkbox" [checked]="replaceFilled" (change)="replaceFilled = $any($event.target).checked" />
            <span>{{ 'COPY_DAYS.REPLACE_FILLED' | translate }}</span>
          </label>
          <p class="cd__warn cd__warn--info" *ngIf="keptCount" role="status">
            <i-feather name="info"></i-feather>
            {{ (keptCount === 1 ? 'COPY_DAYS.KEEP_FILLED_ONE' : 'COPY_DAYS.KEEP_FILLED') | translate:{ count: keptCount } }}
          </p>
          <p class="cd__warn" *ngIf="overwriteCount" role="status">
            <i-feather name="alert-triangle"></i-feather>
            {{ overwriteKey | translate:{ count: overwriteCount, meal: mealName, replaced: overwriteNames } }}
          </p>
          <div class="cd__actions">
            <button type="button" class="cd__link" *ngIf="mode === 'day'" (click)="keep.emit()">
              <i-feather name="external-link"></i-feather>{{ 'COPY_DAYS.KEEP_FOR_OTHER' | translate }}
            </button>
            <span class="cd__spacer"></span>
            <button type="button" class="cd__btn cd__btn--ghost" (click)="close.emit()">{{ 'CANCEL' | translate }}</button>
            <button type="button" class="cd__btn cd__btn--primary" [disabled]="!copies.length" (click)="confirm.emit(copies)">
              {{ (copies.length === 1 ? 'COPY_DAYS.CONFIRM_ONE' : copies.length ? 'COPY_DAYS.CONFIRM' : 'COPY_DAYS.CONFIRM_NONE') | translate:{ count: copies.length } }}
            </button>
          </div>
        </footer>
      </section>
    </div>
  `,
  styles: [`
    .cd { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; padding: 24px; }
    .cd__backdrop { position: absolute; inset: 0; background: rgba(15, 23, 42, .48); backdrop-filter: blur(2px); }
    .cd__card {
      position: relative; width: min(580px, 100%); max-height: calc(100vh - 48px); display: flex; flex-direction: column;
      border-radius: 14px; border: 1px solid light-dark(#dbeafe, #313943); background: light-dark(#fff, #1d2125); box-shadow: 0 24px 70px rgba(15, 23, 42, .22); overflow: hidden;
    }
    .cd__head { display: flex; align-items: flex-start; gap: 12px; padding: 22px 22px 14px; }
    .cd__icon { flex: 0 0 auto; width: 42px; height: 42px; border-radius: 11px; display: grid; place-items: center; color: light-dark(#0c86c8, #4fb5fa); background: light-dark(#e8f3fa, #20323d); }
    .cd__icon i-feather { width: 20px; height: 20px; }
    .cd__headText { flex: 1 1 auto; min-width: 0; }
    .cd__title { margin: 0; color: light-dark(#0f172a, #e8ecf6); font-size: 18px; font-weight: 700; line-height: 1.3; }
    .cd__sub { margin: 4px 0 0; color: light-dark(#64748b, #a5abb4); font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
    .cd__close { border: 0; background: transparent; color: light-dark(#64748b, #a5abb4); cursor: pointer; padding: 2px; }
    .cd__close i-feather { width: 20px; height: 20px; }

    .cd__chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 22px 14px; }
    .cd__chip {
      min-height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid light-dark(#bfdbfe, #324966); background: light-dark(#eff6ff, #242f3d);
      color: light-dark(#0369a1, #68baf7); font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer;
    }
    .cd__chip:hover:not(:disabled) { background: light-dark(#dbeafe, #1c3350); }
    .cd__chip:disabled { opacity: .45; cursor: not-allowed; }
    .cd__chip--ghost { border-color: light-dark(#e2e8f0, #34393f); background: light-dark(#fff, #1d2125); color: light-dark(#475569, #bfc5ce); }

    .cd__body { flex: 1 1 auto; overflow-y: auto; padding: 4px 22px 16px; display: grid; gap: 10px; align-content: start; }
    .cd__grid { display: grid; grid-template-columns: 44px minmax(0, 1fr); align-items: center; gap: 10px; }
    .cd__weekLabel { color: light-dark(#475569, #bfc5ce); font-size: 12.5px; font-weight: 700; }
    .cd__days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
    .cd__day {
      position: relative; height: 40px; border-radius: 9px; border: 1px solid light-dark(#e2e8f0, #34393f); background: light-dark(#fff, #1d2125);
      color: light-dark(#0f172a, #e8ecf6); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; transition: background-color .12s, border-color .12s;
    }
    .cd__day:hover:not(:disabled) { border-color: light-dark(#93c5fd, #2a4a6c); background: light-dark(#f8fbff, #181b1f); }
    .cd__day.is-on { border-color: #0c86c8; background: #0c86c8; color: #fff; }
    .cd__day.is-source { border: 2px solid #0c86c8; background: light-dark(#e8f3fa, #20323d); color: light-dark(#0c86c8, #4fb5fa); cursor: default; }
    .cd__day.is-locked { border-style: dashed; background: light-dark(#f8fafc, #171a1f); color: light-dark(#94a3b8, #8c919a); cursor: not-allowed; }
    .cd__lock { width: 14px; height: 14px; }
    .cd__lock--legend { width: 13px; height: 13px; color: light-dark(#94a3b8, #8c919a); }
    .cd__dot { position: absolute; top: 5px; inset-inline-end: 5px; width: 6px; height: 6px; border-radius: 50%; background: #f59e0b; }
    .cd__day.is-on .cd__dot { background: #fde68a; }
    .cd__legend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 4px 0 0; color: light-dark(#64748b, #a5abb4); font-size: 12px; }
    .cd__legend > span { display: inline-flex; align-items: center; gap: 6px; }
    .cd__dot--legend { position: static; }

    .cd__week {
      display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: center; gap: 10px; min-height: 46px;
      padding: 0 14px; border-radius: 10px; border: 1px solid light-dark(#e2e8f0, #34393f); background: light-dark(#fff, #1d2125); color: light-dark(#0f172a, #e8ecf6);
      font: inherit; font-size: 14px; text-align: start; cursor: pointer;
    }
    .cd__week small { color: light-dark(#64748b, #a5abb4); font-size: 12.5px; }
    .cd__week.is-on { border-color: #0c86c8; background: light-dark(#f0f9ff, #1f303b); }
    .cd__week.is-source { border: 2px solid #0c86c8; background: light-dark(#e8f3fa, #20323d); color: light-dark(#0c86c8, #4fb5fa); cursor: default; }
    .cd__week:disabled:not(.is-source) { border-style: dashed; background: light-dark(#f8fafc, #171a1f); color: light-dark(#94a3b8, #8c919a); cursor: not-allowed; }
    .cd__check { width: 20px; height: 20px; border-radius: 6px; border: 1.5px solid light-dark(#cbd5e1, #363e47); display: grid; place-items: center; color: transparent; }
    .cd__check i-feather { width: 14px; height: 14px; }
    .cd__week.is-on .cd__check { border-color: #0c86c8; background: #0c86c8; color: #fff; }
    .cd__week.is-source .cd__check { border-color: #0c86c8; background: #0c86c8; color: #fff; }
    .cd__note { display: flex; align-items: center; gap: 6px; margin: 2px 0 0; color: light-dark(#64748b, #a5abb4); font-size: 12.5px; }
    .cd__note i-feather { flex: 0 0 auto; width: 14px; height: 14px; }

    .cd__replace { display: flex; align-items: center; gap: 8px; margin: 0; color: light-dark(#334155, #d4d8de); font-size: 13.5px; cursor: pointer; }
    .cd__replace input { width: 16px; height: 16px; margin: 0; accent-color: #0c86c8; cursor: pointer; }
    .cd__foot { border-top: 1px solid light-dark(#eef2f6, #32363c); padding: 14px 22px 18px; display: grid; gap: 12px; }
    .cd__warn { display: flex; align-items: center; gap: 8px; margin: 0; padding: 9px 12px; border-radius: 9px; background: light-dark(#fffbeb, #332c12); color: light-dark(#92400e, #f4996c); font-size: 13px; }
    .cd__warn i-feather { flex: 0 0 auto; width: 16px; height: 16px; }
    .cd__warn--info { background: light-dark(#eff6ff, #242f3d); color: light-dark(#1e40af, #9fbdff); }
    .cd__actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .cd__spacer { flex: 1 1 auto; }
    .cd__link {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 2px; border: 0; background: transparent;
      color: light-dark(#0369a1, #68baf7); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; text-align: start;
    }
    .cd__link:hover { text-decoration: underline; }
    .cd__link i-feather { width: 14px; height: 14px; }
    .cd__btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 42px; padding: 0 18px; border-radius: 9px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
    .cd__btn:disabled { opacity: .5; cursor: not-allowed; }
    .cd__btn--ghost { border: 1px solid light-dark(#cbd5e1, #363e47); background: light-dark(#fff, #1d2125); color: light-dark(#0f172a, #e8ecf6); }
    .cd__btn--primary { border: 1px solid #0c86c8; background: #0c86c8; color: #fff; }
    /* Main buttons: « Nuit lumineuse » (2026-12-25), the night of the side menu with the logo's blue light, the same on every page. The colors are in one place: --yc-btn-night* in src/styles.scss. */ .cd__btn--primary { background: var(--yc-btn-night) !important; border-color: transparent !important; color: #fff !important; box-shadow: var(--yc-btn-night-shadow) !important; } .cd__btn--primary:hover:not(:disabled), .cd__btn--primary:focus-visible { background: var(--yc-btn-night-hover) !important; border-color: transparent !important; color: #fff !important; box-shadow: var(--yc-btn-night-shadow-hover) !important; } .cd__btn--primary:focus-visible { outline: 2px solid #5cc6ff !important; outline-offset: 2px; } .cd__btn--primary:active:not(:disabled) { box-shadow: var(--yc-btn-night-shadow-active) !important; } .cd__btn--primary:disabled { opacity: .55 !important; box-shadow: none !important; cursor: not-allowed !important; }
    @media (max-width: 520px) {
      .cd { padding: 0; align-items: end; }
      .cd__card { width: 100%; max-height: 92vh; border-radius: 16px 16px 0 0; }
      .cd__grid { grid-template-columns: 34px minmax(0, 1fr); gap: 6px; }
      .cd__days { gap: 4px; }
      .cd__day { height: 38px; font-size: 13px; }
      .cd__spacer { display: none; }
      .cd__link { order: 3; width: 100%; justify-content: center; }
      .cd__btn { flex: 1 1 0; }
    }
  `],
})
export class CopyDaysModalComponent implements OnChanges {
  @Input() mode: CopyDaysMode = 'day';
  @Input() dayCount = 0;
  /** Day copied (mode day). */
  @Input() sourceIndex: number | null = null;
  /** Week copied, 1-based (mode week). */
  @Input() sourceWeek = 1;
  /**
   * Calendar (check 2026-12-25): the weeks are the calendar's (the 7 days shown, Monday to Sunday), not the program's.
   * `weekOffset` is the day index where week 1 starts (0, or negative when the program starts in the middle of a week);
   * `startDate` (day 1 of the program) shows each week by its dates instead of « Semaine 3 ».
   */
  @Input() weekOffset = 0;
  @Input() startDate: string | null = null;
  @Input() locale = 'fr-FR';
  /** Days that already have content (replaced by the copy; an empty source day is not copied). */
  @Input() filled: boolean[] = [];
  /** Past days of a client's program: never targets. */
  @Input() locked: boolean[] = [];
  /** Meal copied (mode meal): « filled » then means « has a filled meal that the copy replaces ». */
  @Input() mealName = '';
  /** Mode meal: the copied meal has a name typed by the coach (it replaces the meal of the same name). */
  @Input() mealNamed = false;
  /** Mode meal: per day, the name of the filled meal the copy replaces (shown in the warning), else ''. */
  @Input() replacedMeals: string[] = [];
  /** Day kept from another program (mode paste). */
  @Input() sourceLabel = '';
  /**
   * « Remplacer aussi les jours déjà remplis », unchecked when the window opens: only the empty days receive the copy.
   * Checked: the filled days are replaced too (with the warning). A copied meal always replaces its meal (mode meal).
   */
  replaceFilled = false;

  private get emptyOnly(): boolean {
    return this.mode !== 'meal' && !this.replaceFilled;
  }
  /** A week: the weeks chosen when the window opens (the next one; « Répéter »: every week after it). */
  @Input() preselect: 'next' | 'following' = 'next';
  @Output() close = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<DayCopy[]>();
  /** « Copier vers un autre programme » (mode day). */
  @Output() keep = new EventEmitter<void>();

  /** Day indexes (modes day / paste) or week numbers (mode week). */
  selected = new Set<number>();

  get weekCount(): number {
    return Math.ceil((this.dayCount - this.weekOffset) / DAYS_PER_WEEK);
  }

  /** A day of a week, as « lun. 5 janv. » (`offset`: 0 = its first day, 6 = its last). */
  weekDay(week: number, offset: number): string {
    const [year, month, day] = (this.startDate || '').slice(0, 10).split('-').map(Number);
    if (!year || !month || !day) return '';
    const date = new Date(year, month - 1, day + this.weekOffset + (week - 1) * DAYS_PER_WEEK + offset);
    return date.toLocaleDateString(this.locale, { weekday: 'short', day: 'numeric', month: 'short' });
  }

  get weeks(): number[] {
    return Array.from({ length: this.weekCount }, (_, i) => i + 1);
  }

  get hasLocked(): boolean {
    return this.locked.some(Boolean);
  }

  /** The host passes values set once when it opens the modal: a change starts a new selection. */
  ngOnChanges(): void {
    this.selected.clear();
    this.replaceFilled = false;
    // Most common case: the week goes onto the next one; « Répéter »: onto every week after it.
    if (this.mode !== 'week') return;
    if (this.preselect === 'following') this.selectFollowingWeeks();
    else this.selectNextWeek();
  }

  /** Every copy the selection asks for (empty source days and locked targets left out). */
  private get asked(): DayCopy[] {
    const sorted = [...this.selected].sort((a, b) => a - b);
    if (this.mode === 'week') {
      // Empty days of the copied week are skipped: they would only erase the target days.
      return weekCopies(this.sourceWeek, sorted, this.dayCount, this.weekOffset).filter(
        (copy) => this.filled[copy.from as number] && !this.isLocked(copy.to),
      );
    }
    const from = this.mode === 'paste' ? null : this.sourceIndex;
    return sorted.filter((to) => !this.isLocked(to)).map((to) => ({ from, to }));
  }

  get copies(): DayCopy[] {
    return this.emptyOnly ? this.asked.filter((copy) => !this.filled[copy.to]) : this.asked;
  }

  get overwriteCount(): number {
    return this.emptyOnly ? 0 : this.copies.filter((copy) => this.filled[copy.to]).length;
  }

  /** Mode meal: the names of the meals the copy replaces, each once (« Déjeuner », or « Repas 2, Collation »). */
  private get replacedNames(): string[] {
    const names = this.copies.filter((copy) => this.filled[copy.to]).map((copy) => this.replacedMeals[copy.to] || '').filter(Boolean);
    return [...new Set(names)];
  }

  get overwriteNames(): string {
    return this.replacedNames.join(', ');
  }

  get overwriteKey(): string {
    if (this.mode === 'meal') {
      if (this.replacedNames.length > 1) return 'COPY_DAYS.OVERWRITE_MEALS';
      return this.overwriteCount === 1 ? 'COPY_DAYS.OVERWRITE_MEAL_ONE' : 'COPY_DAYS.OVERWRITE_MEAL';
    }
    return this.overwriteCount === 1 ? 'COPY_DAYS.OVERWRITE_ONE' : 'COPY_DAYS.OVERWRITE';
  }

  /** Days already planned that the copy leaves alone (empty days only). */
  get keptCount(): number {
    return this.emptyOnly ? this.asked.filter((copy) => this.filled[copy.to]).length : 0;
  }

  isLocked(index: number): boolean {
    return !!this.locked[index];
  }

  /** A week whose days are all past (or locked) cannot receive the copy. */
  weekLocked(week: number): boolean {
    const days = this.daysOf(week);
    return days.length > 0 && days.every((index) => this.isLocked(index));
  }

  dayTitle(index: number, _week: number): string {
    if (index === this.sourceIndex) return 'COPY_DAYS.SOURCE';
    if (this.mode === 'meal' && !this.isLocked(index) && this.filled[index] && this.replacedMeals[index]) return 'COPY_DAYS.DAY_MEAL_REPLACED';
    if (!this.isLocked(index)) return 'COPY_DAYS.DAY_OF_WEEK';
    return this.mode === 'meal' ? 'COPY_DAYS.MEAL_DAY_LOCKED' : 'COPY_DAYS.PAST_DAY';
  }

  daysOf(week: number): number[] {
    const start = this.weekOffset + (week - 1) * DAYS_PER_WEEK;
    const first = Math.max(0, start);
    const end = Math.min(start + DAYS_PER_WEEK, this.dayCount);
    return Array.from({ length: Math.max(0, end - first) }, (_, i) => first + i);
  }

  daysInWeek(week: number): number {
    return this.daysOf(week).length;
  }

  filledInWeek(week: number): number {
    return this.daysOf(week).filter((index) => this.filled[index]).length;
  }

  weekOf(index: number): number {
    return Math.floor((index - this.weekOffset) / DAYS_PER_WEEK) + 1;
  }

  toggle(value: number): void {
    if (this.selected.has(value)) this.selected.delete(value);
    else this.selected.add(value);
  }

  private selectable(index: number): boolean {
    return index !== this.sourceIndex && !this.isLocked(index);
  }

  selectSameWeekday(): void {
    if (this.sourceIndex === null) return;
    for (let index = this.sourceIndex % DAYS_PER_WEEK; index < this.dayCount; index += DAYS_PER_WEEK) {
      if (this.selectable(index)) this.selected.add(index);
    }
  }

  selectEmptyDays(): void {
    for (let index = 0; index < this.dayCount; index++) {
      if (!this.filled[index] && this.selectable(index)) this.selected.add(index);
    }
  }

  selectAll(): void {
    for (let index = 0; index < this.dayCount; index++) {
      if (this.selectable(index)) this.selected.add(index);
    }
  }

  selectNextWeek(): void {
    for (let week = this.sourceWeek + 1; week <= this.weekCount; week++) {
      if (!this.weekLocked(week)) {
        this.selected.add(week);
        return;
      }
    }
  }

  selectFollowingWeeks(): void {
    for (let week = this.sourceWeek + 1; week <= this.weekCount; week++) {
      if (!this.weekLocked(week)) this.selected.add(week);
    }
  }
}
