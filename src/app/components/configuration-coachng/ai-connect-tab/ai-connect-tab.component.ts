import { Component, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Observable } from 'rxjs';

import { AiConnectService, AiConnectStatus } from 'app/service/ai-connect.service';
import { ConfirmDialogService, ConfirmOptions } from '@shared/components/confirm-dialog/confirm-dialog.service';

/** The client ID to paste in ChatGPT / Claude when the server does not send one. */
const DEFAULT_CLIENT_ID = 'yocoach-mcp';

/** « Couper l'accès », asked in the site's own window (2026-12-25). */
const CUT_QUESTION: ConfirmOptions = {
  title: 'AI_CONNECT.CUT_CONFIRM_TITLE',
  text: 'AI_CONNECT.CUT_CONFIRM_TEXT',
  confirm: 'AI_CONNECT.CUT',
  icon: 'slash',
};

/**
 * MCP lot 4: "ChatGPT / Claude" tab of the coach settings. First the warning to accept (what ChatGPT / Claude will
 * read), then the address and the client ID to paste, the state of the link (with « Couper l'accès »), how to do it,
 * and the requests of this month. The AI is the coach's own ChatGPT / Claude subscription.
 */
@Component({
  selector: 'app-ai-connect-tab',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, FeatherModule],
  templateUrl: './ai-connect-tab.component.html',
  styleUrl: './ai-connect-tab.component.scss',
})
export class AiConnectTabComponent implements OnInit, OnDestroy {
  /** "See my plan" for a blocked subscription: the settings open the "Plan & Billing" tab. */
  @Output() openPlan = new EventEmitter<void>();

  status: AiConnectStatus | null = null;
  loading = true;
  loadError = false;
  /** The address was just copied ("Copied!" for 2 s). */
  copied = false;
  /** The client ID was just copied ("ID copied" for 2 s). */
  idCopied = false;
  /** « J'accepte », « Couper l'accès » or « Rétablir l'accès » is being sent: its button waits. */
  saving = false;
  /** The last of these actions failed: the tab says it (never the global English toast). */
  saveError = false;
  private copiedTimer?: ReturnType<typeof setTimeout>;
  private idCopiedTimer?: ReturnType<typeof setTimeout>;

  constructor(private connect: AiConnectService, private confirmDialog: ConfirmDialogService) {}

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.copiedTimer);
    clearTimeout(this.idCopiedTimer);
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

  /** « J'ai compris, j'accepte »: the address and the steps appear. */
  agree(): void {
    this.send(this.connect.agree());
  }

  /** « Couper l'accès », after the question. */
  async cutAccess(): Promise<void> {
    if (this.saving) return;
    if (!(await this.confirmDialog.ask(CUT_QUESTION))) return;
    this.send(this.connect.cut());
  }

  /** « Rétablir l'accès ». */
  restoreAccess(): void {
    this.send(this.connect.restore());
  }

  private send(request: Observable<AiConnectStatus>): void {
    if (this.saving) return;
    this.saving = true;
    this.saveError = false;
    request.subscribe({
      next: (status) => {
        this.status = status;
        this.saving = false;
      },
      error: () => {
        this.saveError = true;
        this.saving = false;
      },
    });
  }

  /** The client ID to paste in ChatGPT / Claude (the server's, else the usual one). */
  get clientId(): string {
    return this.status?.clientId || DEFAULT_CLIENT_ID;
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

  /** dd/MM/yyyy of the last request that worked, in the coach's time. */
  get lastUsedDay(): string {
    return this.status?.lastUsedAt ? AiConnectTabComponent.day(this.status.lastUsedAt) : '';
  }

  /** dd/MM/yyyy of the day the coach cut off the access, in the coach's time. */
  get cutDay(): string {
    return this.status?.cutAt ? AiConnectTabComponent.day(this.status.cutAt) : '';
  }

  copyUrl(): void {
    const url = this.status?.url;
    if (!url) return;
    this.copy(url, () => {
      this.copied = true;
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => (this.copied = false), 2000);
    });
  }

  copyClientId(): void {
    this.copy(this.clientId, () => {
      this.idCopied = true;
      clearTimeout(this.idCopiedTimer);
      this.idCopiedTimer = setTimeout(() => (this.idCopied = false), 2000);
    });
  }

  private copy(text: string, done: () => void): void {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done, () => undefined);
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
