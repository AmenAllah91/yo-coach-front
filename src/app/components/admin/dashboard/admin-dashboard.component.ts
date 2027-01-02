import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AdminBillingStats, AdminDashboardService, AdminUserStats } from '../../../service/admin-dashboard.service';
import { ActivityDashboard, AdminActivityService, seenAgo } from '../../../service/admin-activity.service';
import { goBackInApp } from '../../../service/back-navigation.service';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslateModule, FeatherModule],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.scss'
})
export class AdminDashboardComponent implements OnInit {
  users: AdminUserStats | null = null;
  billing: AdminBillingStats | null = null;
  usersLoading = false;
  billingLoading = false;
  usersError = false;
  billingError = false;
  /** Activité des coachs (2026-12-28): coaches seen, trials ending soon, first steps. */
  activity: ActivityDashboard | null = null;
  activityLoading = false;
  activityError = false;
  private destroyRef = inject(DestroyRef);

  constructor(private service: AdminDashboardService, private location: Location, private activityApi: AdminActivityService) {}
  ngOnInit(): void { this.refresh(); }
  goBack(): void { goBackInApp('/'); }

  refresh(): void {
    if (this.usersLoading || this.billingLoading || this.activityLoading) return;
    this.usersLoading = this.billingLoading = this.activityLoading = true;
    this.usersError = this.billingError = this.activityError = false;
    this.users = this.billing = null;
    this.activity = null;
    this.activityApi.dashboard().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.activityLoading = false))
      .subscribe({ next: data => this.activity = data, error: () => this.activityError = true });
    this.service.getUsers().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.usersLoading = false))
      .subscribe({ next: data => this.users = data, error: () => this.usersError = true });
    this.service.getBilling().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.billingLoading = false))
      .subscribe({ next: data => this.billing = data, error: () => this.billingError = true });
  }

  /** « Il y a 3 h ». */
  seen(iso: string | null | undefined) { return seenAgo(iso); }

  /** The share of the visits of the last 30 days made on the phone, 0 to 100 (null: no visit yet). */
  get appShare(): number | null {
    const a = this.activity?.activity;
    const total = (a?.webVisits30Days || 0) + (a?.appVisits30Days || 0);
    return a && total ? Math.round(100 * a.appVisits30Days / total) : null;
  }

  /** Width of a first-steps bar, 0 to 100. */
  share(count: number): number {
    const total = this.activity?.funnelCoaches || 0;
    return total ? Math.round(100 * count / total) : 0;
  }
}
