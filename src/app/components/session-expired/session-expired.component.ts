import { CommonModule } from '@angular/common';
import { Component, ElementRef, ViewChild } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { SessionExpiryService } from '../../service/session-expiry.service';

/**
 * « Your session has expired » (2026-12-27): one window over every page instead of a red « Failed to retrieve data. »
 * per request. The button opens the sign-in page and comes back to the same page; nothing reloads by itself.
 */
@Component({
  selector: 'app-session-expired',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `<div class="session-expired" *ngIf="sessionExpiry.expired$ | async" role="alertdialog" aria-modal="true"
      aria-labelledby="session-expired-title" aria-describedby="session-expired-text">
    <section>
      <div class="icon" aria-hidden="true"><i class="fas fa-lock"></i></div>
      <h2 id="session-expired-title">{{ 'SESSION_EXPIRED_TITLE' | translate }}</h2>
      <p id="session-expired-text">{{ 'SESSION_EXPIRED_MESSAGE' | translate }}</p>
      <button type="button" #reconnectButton (click)="reconnect()" [disabled]="opening">
        <i class="fas" [class.fa-sign-in-alt]="!opening" [class.fa-spinner]="opening" [class.fa-spin]="opening" aria-hidden="true"></i>
        {{ (opening ? 'SESSION_EXPIRED_OPENING' : 'SESSION_EXPIRED_BUTTON') | translate }}
      </button>
    </section>
  </div>`,
  styles: [`
    .session-expired {
      position: fixed; inset: 0; z-index: 50000;
      display: grid; place-items: center; padding: 24px;
      background: light-dark(rgba(2, 12, 32, .45), rgba(3, 8, 18, .7));
      backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
    }
    section {
      width: 100%; max-width: 440px; text-align: center;
      background: light-dark(#ffffff, #121e32); color: light-dark(#020c20, #e9eff9);
      border: 1px solid light-dark(#e2e8f0, #24344c); border-radius: 18px;
      padding: 36px 28px 30px; box-shadow: 0 24px 60px -20px rgba(2, 12, 32, .55);
    }
    .icon {
      width: 56px; height: 56px; margin: 0 auto 18px; border-radius: 50%;
      display: grid; place-items: center; font-size: 22px;
      background: light-dark(#e8f6fd, #16303d); color: light-dark(#0a78ab, #4fb5fa);
    }
    h2 { font-size: 22px; font-weight: 700; margin: 0 0 12px; }
    p { margin: 0 0 24px; line-height: 1.6; color: light-dark(#475569, #a5abb4); }
    button {
      display: inline-flex; align-items: center; justify-content: center; gap: 10px;
      min-width: 220px; padding: 13px 22px; border: 0; border-radius: 10px; cursor: pointer;
      font-size: 15px; font-weight: 600; color: #fff;
      background: var(--yc-btn-night, #0f2747); box-shadow: var(--yc-btn-night-shadow, none);
    }
    button:hover:not(:disabled), button:focus-visible {
      background: var(--yc-btn-night-hover, #0f2747); box-shadow: var(--yc-btn-night-shadow-hover, none);
    }
    button:focus-visible { outline: 2px solid #5cc6ff; outline-offset: 2px; }
    button:active:not(:disabled) { box-shadow: var(--yc-btn-night-shadow-active, none); }
    button:disabled { opacity: .7; cursor: progress; }
    :host-context([dir='rtl']) .fa-sign-in-alt { transform: scaleX(-1); }
  `],
})
export class SessionExpiredComponent {
  opening = false;

  constructor(public sessionExpiry: SessionExpiryService) {}

  /** The button gets the focus as soon as the window shows: Enter signs in again. */
  @ViewChild('reconnectButton') set reconnectButton(button: ElementRef<HTMLButtonElement> | undefined) {
    button?.nativeElement.focus();
  }

  reconnect(): void {
    this.opening = true;
    // The sign-in page could not open (no network): the button comes back.
    this.sessionExpiry.reconnect().catch(() => undefined).finally(() => { this.opening = false; });
  }
}
