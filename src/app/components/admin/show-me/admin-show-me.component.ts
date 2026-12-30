import { CommonModule, Location } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { ShowMeService } from 'app/components/show-me/show-me.service';
import {
  ShowMeSearchCount, ShowMeStats, ShowMeStatsService, ShowMeStatsSource, ShowMeStepCount,
} from 'app/service/show-me-stats.service';

export interface ShowMeStatsStep {
  label: string;
  count: number;
}

export interface ShowMeStatsRow {
  id: string;
  title: string;
  runs: number;
  done: number;
  /** Finished, in percent of the guides started. */
  rate: number;
  people: number;
  stops: ShowMeStatsStep[];
  missing: ShowMeStatsStep[];
}

const SOURCES: ShowMeStatsSource[] = ['LIST', 'HERE', 'FENKO', 'FIRST_STEPS', 'PAGE'];
/** The steps shown per guide (where they stop, buttons not found): the most frequent. */
const SHOWN_STEPS = 3;

/**
 * « Guides » (2026-12-29): which « Montre-moi » guides the coaches follow, how many they finish, at which step they
 * stop and which buttons the guide could not find. Administrators only; test accounts are not counted.
 */
@Component({
  selector: 'app-admin-show-me',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule],
  templateUrl: './admin-show-me.component.html',
  styleUrls: ['./admin-show-me.component.scss'],
})
export class AdminShowMeComponent implements OnInit {
  private readonly statsService = inject(ShowMeStatsService);
  private readonly showMe = inject(ShowMeService);
  private readonly translate = inject(TranslateService);
  private readonly location = inject(Location);

  readonly periods = [7, 30, 90, 365];
  days = 30;
  stats: ShowMeStats | null = null;
  rows: ShowMeStatsRow[] = [];
  sources: { id: ShowMeStatsSource; runs: number; done: number }[] = [];
  /** The guides nobody started in the period. */
  never: string[] = [];
  /** 2026-12-30: what the coaches searched with no guide found, most first: the guides to write next. */
  searches: ShowMeSearchCount[] = [];
  loading = false;
  error = false;

  ngOnInit(): void {
    // The guides give the titles and the steps' words (their own small file).
    void this.showMe.load().then(() => this.load());
  }

  back(): void {
    this.location.back();
  }

  setDays(days: number): void {
    if (this.days === days || this.loading) return;
    this.days = days;
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = false;
    this.statsService.stats(this.days).subscribe({
      next: (stats) => {
        this.stats = stats;
        this.build(stats);
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.error = true;
      },
    });
  }

  rate(done: number, runs: number): number {
    return runs ? Math.round((done * 100) / runs) : 0;
  }

  private build(stats: ShowMeStats): void {
    this.rows = (stats.guides ?? []).map((guide) => ({
      id: guide.guide,
      title: this.titleOf(guide.guide),
      runs: guide.runs,
      done: guide.done,
      rate: this.rate(guide.done, guide.runs),
      people: guide.people,
      stops: this.steps(guide.guide, guide.stops),
      missing: this.steps(guide.guide, guide.missing),
    }));
    this.sources = SOURCES.map((id) => ({ id, runs: stats.sources?.[id]?.runs ?? 0, done: stats.sources?.[id]?.done ?? 0 }));
    this.searches = stats.searches ?? [];
    const started = new Set(this.rows.map((row) => row.id));
    this.never = this.showMe.guides().filter((guide) => !started.has(guide.id)).map((guide) => this.showMe.say(guide.title));
  }

  private steps(guideId: string, counts: ShowMeStepCount[] | null | undefined): ShowMeStatsStep[] {
    return (counts ?? []).slice(0, SHOWN_STEPS).map((count) => ({ label: this.stepLabel(guideId, count.step), count: count.count }));
  }

  private titleOf(guideId: string): string {
    const guide = this.showMe.guide(guideId);
    return guide ? this.showMe.say(guide.title) : guideId;
  }

  /**
   * « Étape 2 · Cliquez sur Créer un repas » (the words of the guide, without the bold marks). 2026-12-30: « Liste vide ·
   * Étape 2… » when the page had nothing to choose yet, « Message d'erreur · Étape 3… » when the save did not work.
   */
  stepLabel(guideId: string, target: string): string {
    if (!target) return this.translate.instant('SHOW_ME_STATS.UNKNOWN_STEP');
    const kind = /^(empty|failed):(.+)$/.exec(target);
    if (kind) {
      const key = kind[1] === 'empty' ? 'SHOW_ME_STATS.EMPTY_STEP' : 'SHOW_ME_STATS.FAILED_STEP';
      return this.translate.instant(key, { step: this.stepLabel(guideId, kind[2]) });
    }
    if (target.startsWith('menu:')) return this.translate.instant('SHOW_ME_STATS.MENU');
    const guide = this.showMe.guide(guideId);
    const index = guide?.steps.findIndex((step) => step.target === target) ?? -1;
    if (!guide || index < 0) return target;
    const words = this.showMe.say(guide.steps[index].text).replace(/\*\*/g, '');
    return `${this.translate.instant('SHOW_ME_STATS.STEP', { number: index + 1 })} · ${words}`;
  }
}
