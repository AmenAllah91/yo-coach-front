import { CommonModule, DatePipe } from '@angular/common';
import { Component, DestroyRef, Input, OnInit, inject } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivityDay, AdminActivityService, CoachActivity, dayLevel, duration, seenAgo } from '../../../service/admin-activity.service';

/**
 * Activité des coachs (2026-12-28): on a coach's page (Vue d'ensemble), the visits of the last 30 days, the coach's
 * « Premiers pas » and the assistants' visits. Reads only.
 */
@Component({
  selector: 'app-coach-activity', standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule],
  providers: [DatePipe],
  templateUrl: './coach-activity.component.html', styleUrl: './coach-activity.component.scss',
})
export class CoachActivityComponent implements OnInit {
  @Input({ required: true }) coachId = '';
  data: CoachActivity | null = null;
  loading = true;
  error = false;
  private destroyRef = inject(DestroyRef);

  constructor(private api: AdminActivityService, private translate: TranslateService, private dates: DatePipe) {}

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading = true; this.error = false;
    this.api.coach(this.coachId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => { this.data = data; this.loading = false; },
      error: () => { this.loading = false; this.error = true; },
    });
  }

  seen(iso: string | null | undefined) { return seenAgo(iso); }
  dur(minutes: number) { return duration(minutes); }
  level(visits: number): number { return dayLevel(visits); }
  dayOfMonth(day: string): string { return String(Number(day.slice(8, 10))); }

  /** « lundi 28 déc. : 3 visites (1 site, 2 téléphone), ≈ 40 min ». */
  dayTitle(day: ActivityDay): string {
    const date = this.dates.transform(`${day.day}T12:00:00`, 'EEEE d MMM') || day.day;
    if (!day.visits && !day.minutes) return this.translate.instant('ADMIN_ACTIVITY.DAY_NONE', { date });
    const time = duration(day.minutes);
    return this.translate.instant('ADMIN_ACTIVITY.DAY_TITLE', {
      date, visits: day.visits, web: day.webVisits, app: day.appVisits,
      time: this.translate.instant(time.key, time.params),
    });
  }

  get stepsDone(): number { return (this.data?.firstSteps || []).filter(s => s.done).length; }
  get stepsTotal(): number { return (this.data?.firstSteps || []).length; }
}
