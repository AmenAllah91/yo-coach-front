import { CommonModule, Location } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { ChatReport, ChatReportsService, ChatReportStatus } from 'app/service/chat-reports.service';
import { goBackInApp } from '../../../service/back-navigation.service';

/**
 * « Signalements » (messages audit 2026-12-25, G5): what coaches and clients reported in a conversation, newest first.
 * Administrators and Support remove the message (text and file, for everyone) or close the report, within 24 hours.
 */
@Component({
  selector: 'app-admin-chat-reports',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule],
  templateUrl: './admin-chat-reports.component.html',
  styleUrls: ['./admin-chat-reports.component.scss'],
})
export class AdminChatReportsComponent implements OnInit {
  readonly filters: { value: ChatReportStatus | ''; label: string }[] = [
    { value: 'NEW', label: 'CHAT_REPORTS_FILTER_NEW' },
    { value: '', label: 'CHAT_REPORTS_FILTER_ALL' },
    { value: 'REMOVED', label: 'CHAT_REPORTS_FILTER_REMOVED' },
  ];

  filter: ChatReportStatus | '' = 'NEW';
  items: ChatReport[] = [];
  total = 0;
  unread = 0;
  page = 0;
  readonly size = 20;
  loading = false;
  error = false;
  busyId: string | null = null;

  constructor(private reports: ChatReportsService, private location: Location, private translate: TranslateService) {}

  private readonly confirmDialog = inject(ConfirmDialogService);

  ngOnInit(): void { this.load(); }

  back(): void { goBackInApp('/'); }

  setFilter(value: ChatReportStatus | ''): void {
    if (this.filter === value) return;
    this.filter = value;
    this.page = 0;
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = false;
    this.reports.list(this.filter, this.page, this.size).subscribe({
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

  mark(item: ChatReport, status: 'NEW' | 'DONE'): void {
    if (this.busyId) return;
    this.busyId = item.id;
    this.reports.mark(item.id, status).subscribe({
      next: () => { this.busyId = null; this.load(); },
      error: () => { this.busyId = null; this.error = true; },
    });
  }

  async removeMessage(item: ChatReport): Promise<void> {
    if (this.busyId || !item.messageId) return;
    // The site's delete window look (2026-12-28), instead of the browser's grey window.
    const confirmed = await this.confirmDialog.ask({ title: 'CHAT_REPORTS_REMOVE', text: 'CHAT_REPORTS_REMOVE_CONFIRM', confirm: 'CHAT_REPORTS_REMOVE', icon: 'trash-2' });
    if (!confirmed || this.busyId) return;
    this.busyId = item.id;
    this.reports.removeMessage(item.id).subscribe({
      next: () => { this.busyId = null; this.load(); },
      error: () => { this.busyId = null; this.error = true; },
    });
  }
}
