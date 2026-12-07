import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';

import { AiConnectService, AiConnectStatus } from 'app/service/ai-connect.service';

/**
 * MCP lot 4: "ChatGPT / Claude" tab of the coach settings. The address to paste in ChatGPT or Claude, how to do it,
 * and the requests of this month. The AI is the coach's own ChatGPT / Claude: it is not counted in the AI
 * generations of the plan.
 */
@Component({
  selector: 'app-ai-connect-tab',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, FeatherModule],
  templateUrl: './ai-connect-tab.component.html',
  styleUrl: './ai-connect-tab.component.scss',
})
export class AiConnectTabComponent implements OnInit {
  /** "See my plan" for a blocked subscription: the settings open the "Plan & Billing" tab. */
  @Output() openPlan = new EventEmitter<void>();

  status: AiConnectStatus | null = null;
  loading = true;
  loadError = false;
  /** The address was just copied ("Copied!" for 2 s). */
  copied = false;
  private copiedTimer?: ReturnType<typeof setTimeout>;

  constructor(private connect: AiConnectService) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.loadError = false;
    this.connect.status().subscribe({
      next: (status) => {
        this.status = status;
        this.loading = false;
      },
      error: () => {
        this.loadError = true;
        this.loading = false;
      },
    });
  }

  /** Width of the usage bar, from 0 to 100 (0 without a limit). */
  get usagePercent(): number {
    const s = this.status;
    if (!s || !s.limit || s.limit <= 0) return 0;
    return Math.min(100, Math.round((s.used / s.limit) * 100));
  }

  /** No request left this month. */
  get exhausted(): boolean {
    const s = this.status;
    return !!s && s.included && s.limit !== null && (s.remaining ?? 0) <= 0;
  }

  /** dd/MM/yyyy of the day the count starts again (Tunis time, like the count). */
  get resetDay(): string {
    return this.status?.resetAt ? AiConnectTabComponent.day(this.status.resetAt, 'Africa/Tunis') : '';
  }

  /** dd/MM/yyyy HH:mm of the last request that worked, in the coach's time. */
  get lastUsed(): string {
    const at = this.status?.lastUsedAt;
    if (!at) return '';
    const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(new Date(at));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${AiConnectTabComponent.day(at)} ${get('hour')}:${get('minute')}`;
  }

  copyUrl(): void {
    const url = this.status?.url;
    if (!url) return;
    const done = () => {
      this.copied = true;
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => (this.copied = false), 2000);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(done, () => undefined);
    }
  }

  /** dd/MM/yyyy of an instant, in the given time zone (the browser's when none). */
  static day(instant: string, timeZone?: string): string {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date(instant));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('day')}/${get('month')}/${get('year')}`;
  }
}
