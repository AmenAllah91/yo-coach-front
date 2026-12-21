import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CalendarDayWindow } from './day-window';
import { pickText } from '@shared/i18n/app-lang';

/** The top of the day window: previous / next day, its title, « Tout le programme », ✕. */
@Component({
  selector: 'app-day-window-head',
  standalone: true,
  imports: [CommonModule, FeatherModule],
  template: `
    <div class="dw-bar">
      <button type="button" class="dw-nav" [disabled]="!win.canPrev" (click)="win.step(-1)">
        <i-feather name="chevron-left" class="dw-ico"></i-feather><span class="dw-navlabel">{{ ht('Previous day', 'Jour précédent') }}</span>
      </button>
      <strong class="dw-title">{{ win.title }}</strong>
      <button type="button" class="dw-nav" [disabled]="!win.canNext" (click)="win.step(1)">
        <span class="dw-navlabel">{{ ht('Next day', 'Jour suivant') }}</span><i-feather name="chevron-right" class="dw-ico"></i-feather>
      </button>
      <button type="button" class="dw-nav" (click)="win.whole()" [title]="ht('See the whole program, on this day', 'Voir tout le programme, sur ce jour')">
        <i-feather name="list" class="dw-ico"></i-feather><span class="dw-navlabel">{{ ht('Whole program', 'Tout le programme') }}</span>
      </button>
      <button type="button" class="dw-nav dw-close" [attr.aria-label]="ht('Close', 'Fermer')" [title]="ht('Close', 'Fermer')" (click)="win.requestClose()">
        <i-feather name="x" class="dw-ico"></i-feather>
      </button>
    </div>
  `,
  styleUrls: ['./day-window-bars.scss'],
  host: { class: 'dw-host--head' },
})
export class DayWindowHeadComponent {
  @Input({ required: true }) win!: CalendarDayWindow<unknown>;
  private readonly translate = inject(TranslateService);
  ht(en: string, fr: string): string { return pickText(this.translate.currentLang, en, fr); }
}

/** The bottom of the day window: the save state, « Fermer », « Enregistrer »; the question when closing with changes. */
@Component({
  selector: 'app-day-window-foot',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="dw-bar dw-foot dw-ask" *ngIf="win.ask; else plain" role="alertdialog" [attr.aria-label]="ht('Unsaved changes', 'Changements non enregistrés')">
      <span class="dw-asktext"><span class="dw-dot" aria-hidden="true"></span>{{ ht('You changed this program without saving.', 'Vous avez modifié le programme sans enregistrer.') }}</span>
      <button type="button" class="dw-btn dw-btn--danger" (click)="win.discard()">{{ ht('Discard changes', 'Abandonner les changements') }}</button>
      <button type="button" class="dw-btn" (click)="win.ask = false">{{ ht('Keep editing', 'Continuer') }}</button>
      <button type="button" class="dw-btn dw-btn--primary" [disabled]="saving" (click)="win.saveAndClose()">{{ ht('Save and close', 'Enregistrer et fermer') }}</button>
    </div>
    <ng-template #plain>
      <div class="dw-bar dw-foot">
        <span class="dw-status" [class.is-error]="!saving && error" [class.is-unsaved]="!saving && !error && unsaved" role="status" aria-live="polite">
          <ng-container *ngIf="saving">{{ 'SAVING' | translate }}</ng-container>
          <ng-container *ngIf="!saving && error">{{ error }}</ng-container>
          <ng-container *ngIf="!saving && !error && unsaved"><span class="dw-dot" aria-hidden="true"></span>{{ ht('Unsaved changes', 'Modifications non enregistrées') }}</ng-container>
          <ng-container *ngIf="!saving && !error && !unsaved && savedAt">✓ {{ 'WORKOUT_SAVED' | translate }} {{ savedAt | date:'HH:mm' }}</ng-container>
        </span>
        <button type="button" class="dw-btn" (click)="win.requestClose()">{{ ht('Close', 'Fermer') }}</button>
        <button type="button" class="dw-btn dw-btn--primary" [class.has-changes]="unsaved && !saving" [disabled]="saving" (click)="win.saveInWindow()">
          {{ (saving ? 'SAVING' : 'SAVE') | translate }}
        </button>
      </div>
    </ng-template>
  `,
  styleUrls: ['./day-window-bars.scss'],
  host: { class: 'dw-host--foot' },
})
export class DayWindowFootComponent {
  @Input({ required: true }) win!: CalendarDayWindow<unknown>;
  @Input() saving = false;
  @Input() error: string | null | undefined = '';
  @Input() unsaved = false;
  @Input() savedAt: Date | null | undefined = null;
  private readonly translate = inject(TranslateService);
  ht(en: string, fr: string): string { return pickText(this.translate.currentLang, en, fr); }
}

/** « Liste | Calendrier » lives in its own file; kept importable from here. */
export { ViewSwitchComponent } from './view-switch.component';

/**
 * The editor's choice kept in this browser: the cards' content. The view (Liste / Calendrier) is not kept here: an
 * editor opens with the coach's setting (day-outlet.ts `startingEditorView`), the switch changes it for the visit.
 */
export const CALENDAR_PREFS = {
  detailed(key: string): boolean {
    try { return localStorage.getItem(key) !== '1'; } catch { return true; }
  },
  setDetailed(key: string, on: boolean): void {
    try { localStorage.setItem(key, on ? '0' : '1'); } catch { /* idem */ }
  },
};
