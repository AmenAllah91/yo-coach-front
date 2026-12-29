import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy, SimpleChanges, inject } from '@angular/core';
import { Subscription } from 'rxjs';
import { CoachDashboardService } from 'app/service/coach-dashboard.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import {
  AttendanceTrend, ClientTrends, EatenTrend, WeightTrend, attendanceTrend, eatenTrend, trendsEmpty, weightLine, weightTrend,
} from 'app/template/client-insights';
import { localDate } from '@shared/models/program-schedule';
import { arLocaleOr, enOrAr } from '@shared/i18n/app-lang';

type TrendTab = 'attendance' | 'eaten' | 'weight';

/**
 * Fiche client D3 (2026-12-29): the last 8 weeks at a glance, as Trainerize / Everfit show them on the client's page:
 * attendance (sessions done / planned), what the client reported eating (kcal against the target) and the weight
 * (weekly average). One chart at a time, chosen by three tabs; a tab the reader does not see (assistant) is not there.
 */
@Component({
  selector: 'app-client-trends',
  standalone: true,
  imports: [CommonModule],
  styleUrls: ['./overview.scss', './client-trends.component.scss'],
  template: `
    <article class="ov-card ct" *ngIf="loaded && tabs.length">
      <header class="ov-head ov-head--main">
        <span class="ov-tile ov-tile--slate"><i class="fas fa-chart-column"></i></span>
        <span class="ov-head__titles">
          <h3>{{ t('Last 8 weeks', '8 dernières semaines') }}</h3>
          <small>{{ summary }}</small>
        </span>
      </header>

      <div class="ct-tabs" role="tablist" *ngIf="tabs.length > 1">
        <button *ngFor="let item of tabs" type="button" role="tab" [class.is-active]="tab === item"
                [attr.aria-selected]="tab === item" [attr.data-test]="'trend-tab-' + item" (click)="tab = item">
          {{ tabLabel(item) }}
        </button>
      </div>

      <p class="ct-empty" *ngIf="empty; else charts">{{ t('The curves appear after the first week of sessions, meals or weigh-ins.', 'Les courbes apparaissent après la première semaine de séances, de repas ou de pesées.') }}</p>

      <ng-template #charts>
        <!-- Attendance: one bar per week, its height the % done, « 3/4 » under it. -->
        <div class="ct-chart" *ngIf="tab === 'attendance' && attendance as a" data-test="trend-attendance">
          <div class="ct-bars">
            <span *ngFor="let bar of a.bars" class="ct-bar" [class.is-empty]="bar.height === null" [attr.data-tone]="bar.tone"
                  [attr.title]="weekOf(bar.from) + ' · ' + (bar.value === null ? t('nothing planned', 'rien de prévu') : bar.value + ' %')">
              <i [style.height.%]="bar.height ?? 0"></i>
              <small>{{ bar.label }}</small>
            </span>
          </div>
          <div class="ct-axis"><span *ngFor="let bar of a.bars">{{ shortWeek(bar.from) }}</span></div>
        </div>

        <!-- Eaten: the average of the days the client reported a meal eaten, the dashed line the average target. -->
        <div class="ct-chart" *ngIf="tab === 'eaten' && eaten as e" data-test="trend-eaten">
          <div class="ct-bars">
            <span *ngIf="e.targetHeight !== null" class="ct-plot" aria-hidden="true">
              <span class="ct-target" [style.bottom.%]="e.targetHeight"><em>{{ t('Target', 'Objectif') }} {{ kcal(e.target || 0) }}</em></span>
            </span>
            <span *ngFor="let bar of e.bars" class="ct-bar ct-bar--kcal" [class.is-empty]="bar.height === null" [attr.data-tone]="bar.tone"
                  [attr.title]="weekOf(bar.from) + ' · ' + (bar.value === null ? t('no meal reported', 'aucun repas indiqué') : bar.value + ' kcal')">
              <i [style.height.%]="bar.height ?? 0"></i>
              <small>{{ bar.value === null ? '–' : kcal(bar.value) }}</small>
            </span>
          </div>
          <div class="ct-axis"><span *ngFor="let bar of e.bars">{{ shortWeek(bar.from) }}</span></div>
          <p class="ct-foot" *ngIf="e.last as last">
            {{ t('Week of', 'Semaine du') }} {{ shortWeek(last.from) }} :
            <strong>{{ last.calories }} kcal</strong>
            · P {{ last.protein ?? 0 }} g · {{ t('C', 'G') }} {{ last.carbs ?? 0 }} g · {{ t('F', 'L') }} {{ last.fat ?? 0 }} g
            <span class="ct-foot__hint">({{ daysLabel(last.loggedDays ?? 0) }})</span>
          </p>
        </div>

        <!-- Weight: the weekly averages joined, the dashed line the target weight when it is near. -->
        <div class="ct-chart" *ngIf="tab === 'weight' && weight as w" data-test="trend-weight">
          <ng-container *ngIf="w.points.length; else noWeight">
            <div class="ct-line">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <line *ngIf="w.goalY !== null" class="ct-line__goal" x1="0" x2="100" [attr.y1]="w.goalY" [attr.y2]="w.goalY" vector-effect="non-scaling-stroke" />
                <polyline [attr.points]="line" vector-effect="non-scaling-stroke" />
              </svg>
              <span *ngFor="let point of w.points" class="ct-dot" [style.left.%]="point.x" [style.top.%]="point.y"
                    [attr.title]="weekOf(point.from) + ' · ' + value(point.kg) + ' ' + unit">
                <small>{{ value(point.kg) }}</small>
              </span>
            </div>
            <div class="ct-axis"><span *ngFor="let week of weeks">{{ shortWeek(week.from) }}</span></div>
            <p class="ct-foot" *ngIf="w.change !== null">
              {{ t('Change over the period', 'Évolution sur la période') }} :
              <strong>{{ w.change > 0 ? '+' : '' }}{{ value(w.change) }} {{ unit }}</strong>
            </p>
          </ng-container>
          <ng-template #noWeight><p class="ct-empty">{{ t('No weigh-in in the last 8 weeks.', 'Aucune pesée ces 8 dernières semaines.') }}</p></ng-template>
        </div>
      </ng-template>
    </article>
  `,
})
export class ClientTrendsComponent implements OnChanges, OnDestroy {
  @Input() clientId: string | null = null;
  @Input() fr = false;

  private readonly dashboard = inject(CoachDashboardService);
  private readonly settings = inject(CoachSettingsService);
  private sub?: Subscription;

  trends: ClientTrends | null = null;
  loaded = false;
  tab: TrendTab = 'attendance';
  tabs: TrendTab[] = [];
  attendance: AttendanceTrend | null = null;
  eaten: EatenTrend | null = null;
  weight: WeightTrend | null = null;
  line = '';
  empty = true;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['clientId']) this.load();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  get weeks() {
    return this.trends?.weeks || [];
  }

  get locale(): string {
    return this.fr ? 'fr' : arLocaleOr('en');
  }

  get unit(): string {
    return this.settings.getWeightUnit();
  }

  /** « Assiduité 82 % » or the eaten average, under the title. */
  get summary(): string {
    if (this.attendance?.rate != null) {
      return this.t(`Attendance ${this.attendance.rate}% (${this.attendance.done}/${this.attendance.planned})`,
        `Assiduité ${this.attendance.rate} % (${this.attendance.done}/${this.attendance.planned})`);
    }
    return this.t('Workouts, nutrition and weight, week by week', 'Séances, nutrition et poids, semaine par semaine');
  }

  t(en: string, fr: string): string {
    return this.fr ? fr : enOrAr(en);
  }

  tabLabel(tab: TrendTab): string {
    switch (tab) {
      case 'attendance': return this.t('Workouts', 'Séances');
      case 'eaten': return this.t('Nutrition', 'Nutrition');
      default: return this.t('Weight', 'Poids');
    }
  }

  /** « 3 nov. » under a bar. */
  shortWeek(from: string): string {
    const date = localDate(from);
    return date ? new Intl.DateTimeFormat(this.locale, { day: 'numeric', month: 'short' }).format(date) : '';
  }

  weekOf(from: string): string {
    return `${this.t('Week of', 'Semaine du')} ${this.shortWeek(from)}`;
  }

  /** « 1,9k » under a bar of kcal (the full figure in the tooltip and the line below). */
  kcal(value: number): string {
    if (value < 1000) return String(value);
    return `${new Intl.NumberFormat(this.locale, { maximumFractionDigits: 1 }).format(value / 1000)}k`;
  }

  value(kg: number): string {
    const converted = this.settings.convertWeightFromKg(kg);
    return converted === null ? '--' : new Intl.NumberFormat(this.locale, { maximumFractionDigits: 1 }).format(converted);
  }

  daysLabel(days: number): string {
    return days === 1 ? this.t('1 day reported', '1 jour indiqué') : this.t(`${days} days reported`, `${days} jours indiqués`);
  }

  private load(): void {
    this.sub?.unsubscribe();
    this.trends = null;
    this.loaded = false;
    const clientId = this.clientId;
    if (!clientId) return;
    this.sub = this.dashboard.getClientTrends(clientId).subscribe({
      next: (trends) => {
        if (clientId !== this.clientId) return;
        this.apply(trends);
      },
      // A card that cannot load stays hidden: the rest of the fiche is unchanged.
      error: () => { this.loaded = false; },
    });
  }

  apply(trends: ClientTrends | null): void {
    this.trends = trends;
    this.attendance = attendanceTrend(trends);
    this.eaten = eatenTrend(trends);
    this.weight = weightTrend(trends);
    this.line = weightLine(this.weight);
    this.empty = trendsEmpty(trends);
    this.tabs = [
      ...(trends?.training ? ['attendance' as TrendTab] : []),
      ...(trends?.nutrition ? ['eaten' as TrendTab] : []),
      ...(trends?.tracking ? ['weight' as TrendTab] : []),
    ];
    // The first tab with something to show.
    const filled: TrendTab[] = [
      ...(this.attendance?.planned ? ['attendance' as TrendTab] : []),
      ...(this.eaten?.last ? ['eaten' as TrendTab] : []),
      ...(this.weight?.points.length ? ['weight' as TrendTab] : []),
    ];
    this.tab = filled[0] ?? this.tabs[0] ?? 'attendance';
    this.loaded = !!trends;
  }
}
