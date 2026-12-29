import { CommonModule, Location } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { AppFeedback, AppFeedbackService, FeedbackStatus } from 'app/service/app-feedback.service';
import { goBackInApp } from '../../../service/back-navigation.service';

/**
 * « Avis » (2026-12-14): what coaches and clients said with « Ton avis », newest first. Administrators and Support
 * read them and mark them read or done. Nothing is sent back to the person.
 */
@Component({
  selector: 'app-admin-app-feedback',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule],
  templateUrl: './admin-app-feedback.component.html',
  styleUrls: ['./admin-app-feedback.component.scss'],
})
export class AdminAppFeedbackComponent implements OnInit {
  readonly filters: { value: FeedbackStatus | ''; label: string }[] = [
    { value: 'NEW', label: 'APP_FEEDBACK_FILTER_NEW' },
    { value: '', label: 'APP_FEEDBACK_FILTER_ALL' },
    { value: 'DONE', label: 'APP_FEEDBACK_FILTER_DONE' },
  ];
  readonly faces: Record<string, string> = { GOOD: '😍', OK: '😐', BAD: '🙁' };

  filter: FeedbackStatus | '' = 'NEW';
  items: AppFeedback[] = [];
  total = 0;
  unread = 0;
  page = 0;
  readonly size = 20;
  loading = false;
  error = false;
  busyId: string | null = null;

  constructor(private feedback: AppFeedbackService, private location: Location) {}

  ngOnInit(): void { this.load(); }

  back(): void { goBackInApp('/'); }

  setFilter(value: FeedbackStatus | ''): void {
    if (this.filter === value) return;
    this.filter = value;
    this.page = 0;
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = false;
    this.feedback.list(this.filter, this.page, this.size).subscribe({
      next: res => {
        this.items = res.content;
        this.total = res.totalElements;
        this.unread = res.unread;
        this.loading = false;
      },
      error: () => { this.items = []; this.loading = false; this.error = true; },
    });
  }

  get pages(): number { return Math.max(1, Math.ceil(this.total / this.size)); }

  go(delta: number): void {
    const next = this.page + delta;
    if (next < 0 || next >= this.pages) return;
    this.page = next;
    this.load();
  }

  mark(item: AppFeedback, status: FeedbackStatus): void {
    if (this.busyId) return;
    this.busyId = item.id;
    this.feedback.mark(item.id, status).subscribe({
      next: () => { this.busyId = null; this.load(); },
      error: () => { this.busyId = null; this.error = true; },
    });
  }

  roleLabel(role?: string | null): string {
    return role === 'COACH' ? 'COACH' : role === 'CLIENT' ? 'CLIENT' : 'APP_FEEDBACK_ROLE_OTHER';
  }
}
