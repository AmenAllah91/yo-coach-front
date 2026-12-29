import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy, SimpleChanges, inject } from '@angular/core';
import { Subscription } from 'rxjs';
import { CoachDashboardService } from 'app/service/coach-dashboard.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { ClientWinRecord, ClientWins, winsEmpty } from 'app/template/client-insights';
import { localDate } from '@shared/models/program-schedule';
import { arLocaleOr, enOrAr } from '@shared/i18n/app-lang';

/**
 * Fiche client D4 (2026-12-29): what the client won lately, as the client sees it in the app — the run of sessions
 * in a row, the records of the last 4 weeks and the habits done several days in a row. A good reason to write to
 * the client: « Bravo pour ton record au squat ! ».
 */
@Component({
  selector: 'app-client-wins',
  standalone: true,
  imports: [CommonModule],
  styleUrls: ['./overview.scss', './client-wins.component.scss'],
  template: `
    <article class="ov-card cw" *ngIf="wins">
      <header class="ov-head ov-head--main">
        <span class="ov-tile ov-tile--amber"><i class="fas fa-trophy"></i></span>
        <span class="ov-head__titles">
          <h3>{{ t('Recent wins', 'Victoires récentes') }}</h3>
          <small>{{ t('Last 4 weeks', '4 dernières semaines') }}</small>
        </span>
      </header>

      <p class="cw-empty" *ngIf="empty; else list">{{ t('No win yet in the last 4 weeks.', 'Pas encore de victoire ces 4 dernières semaines.') }}</p>

      <ng-template #list>
        <ul class="cw-list">
          <li *ngIf="wins.streak >= 2" class="cw-item" data-test="win-streak">
            <span class="cw-icon" aria-hidden="true">🔥</span>
            <span class="cw-copy">
              <strong>{{ t(wins.streak + ' workouts in a row', wins.streak + ' séances d’affilée') }}</strong>
              <small *ngIf="wins.bestStreak > wins.streak">{{ t('Best', 'Record') }} : {{ wins.bestStreak }}</small>
              <small *ngIf="wins.bestStreak <= wins.streak">{{ t('Best run so far', 'Sa meilleure série') }}</small>
            </span>
          </li>
          <li *ngFor="let record of wins.records" class="cw-item" data-test="win-record">
            <span class="cw-icon" aria-hidden="true">🏆</span>
            <span class="cw-copy">
              <strong>{{ record.name }} · {{ amount(record, record.value) }}</strong>
              <small>
                <ng-container *ngIf="record.previous != null">{{ t('before', 'avant') }} {{ amount(record, record.previous) }} · </ng-container>
                {{ day(record.date) }}
              </small>
            </span>
          </li>
          <li *ngFor="let habit of wins.habits" class="cw-item" data-test="win-habit">
            <span class="cw-icon" aria-hidden="true">✅</span>
            <span class="cw-copy">
              <strong>{{ habit.name }}</strong>
              <small>{{ t(habit.days + ' days in a row', habit.days + ' jours d’affilée') }}</small>
            </span>
          </li>
        </ul>
      </ng-template>
    </article>
  `,
})
export class ClientWinsComponent implements OnChanges, OnDestroy {
  @Input() clientId: string | null = null;
  @Input() fr = false;

  private readonly dashboard = inject(CoachDashboardService);
  private readonly settings = inject(CoachSettingsService);
  private sub?: Subscription;

  wins: ClientWins | null = null;
  empty = true;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['clientId']) this.load();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  get locale(): string {
    return this.fr ? 'fr' : arLocaleOr('en');
  }

  t(en: string, fr: string): string {
    return this.fr ? fr : enOrAr(en);
  }

  /** « 95 kg », « 1:30 », « 25 min », « 12 reps », in the coach's weight unit. */
  amount(record: ClientWinRecord, raw: number): string {
    const number = (value: number) => new Intl.NumberFormat(this.locale, { maximumFractionDigits: 1 }).format(value);
    switch (record.metric) {
      case 'WEIGHT': {
        const converted = this.settings.convertWeightFromKg(raw);
        return `${number(converted ?? raw)} ${this.settings.getWeightUnit()}`;
      }
      case 'SEC': {
        const seconds = Math.round(raw);
        if (seconds < 60) return `${seconds} s`;
        return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      }
      case 'MIN':
        return `${number(raw)} min`;
      default:
        return `${number(raw)} ${this.t('reps', 'rép.')}`;
    }
  }

  day(value: string): string {
    const date = localDate(value);
    return date ? new Intl.DateTimeFormat(this.locale, { day: 'numeric', month: 'short' }).format(date) : '';
  }

  apply(wins: ClientWins | null): void {
    this.wins = wins;
    this.empty = winsEmpty(wins);
  }

  private load(): void {
    this.sub?.unsubscribe();
    this.wins = null;
    const clientId = this.clientId;
    if (!clientId) return;
    this.sub = this.dashboard.getClientWins(clientId).subscribe({
      next: (wins) => {
        if (clientId === this.clientId) this.apply(wins);
      },
      // A card that cannot load stays hidden.
      error: () => { this.wins = null; },
    });
  }
}
