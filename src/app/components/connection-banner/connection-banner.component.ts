import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { ConnectionStatusService } from '../../service/connection-status.service';

/**
 * « You're offline » / « YoCoach isn't responding right now » (2026-12-27): one banner at the bottom of every page
 * instead of a red message per request; it goes by itself when the connection is back. Nothing to click.
 */
@Component({
  selector: 'app-connection-banner',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `<div class="connection-banner" *ngIf="connection.problem$ | async as problem" role="status" aria-live="polite">
    <span class="icon" aria-hidden="true"><i class="fas" [ngClass]="problem === 'offline' ? 'fa-wifi' : 'fa-server'"></i></span>
    <span class="text">
      <strong>{{ (problem === 'offline' ? 'CONNECTION_OFFLINE_TITLE' : 'CONNECTION_UNREACHABLE_TITLE') | translate }}</strong>
      <span>{{ (problem === 'offline' ? 'CONNECTION_OFFLINE_TEXT' : 'CONNECTION_UNREACHABLE_TEXT') | translate }}</span>
    </span>
    <span class="waiting" aria-hidden="true"></span>
  </div>`,
  styles: [`
    .connection-banner {
      position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 14000;
      width: max-content; max-width: min(620px, calc(100vw - 24px));
      display: flex; align-items: center; gap: 14px; padding: 14px 18px;
      border-radius: 14px; color: #fff;
      background: linear-gradient(180deg, #0f2747 0%, #071327 100%);
      box-shadow: inset 0 0 0 1px rgba(120, 190, 255, .28), 0 14px 34px -12px rgba(2, 12, 32, .6);
      animation: connection-banner-in .25s ease-out;
    }
    .icon {
      flex: none; width: 36px; height: 36px; border-radius: 50%;
      display: grid; place-items: center; font-size: 16px;
      background: rgba(251, 191, 36, .16); color: #fbbf24;
    }
    .text { display: flex; flex-direction: column; gap: 2px; line-height: 1.4; }
    strong { font-size: 14.5px; font-weight: 700; }
    .text span { font-size: 13px; color: #c9d4e3; }
    .waiting {
      flex: none; width: 8px; height: 8px; border-radius: 50%; background: #fbbf24;
      animation: connection-banner-wait 1.4s ease-in-out infinite;
    }
    @keyframes connection-banner-in { from { opacity: 0; transform: translate(-50%, 12px); } }
    @keyframes connection-banner-wait { 50% { opacity: .25; } }
    @media (prefers-reduced-motion: reduce) { .connection-banner, .waiting { animation: none; } }
    @media (max-width: 600px) { .connection-banner { bottom: 12px; padding: 12px 14px; gap: 12px; } }
  `],
})
export class ConnectionBannerComponent {
  constructor(public connection: ConnectionStatusService) {}
}
