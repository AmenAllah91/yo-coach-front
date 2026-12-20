import { Component, Injectable, OnDestroy, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Subscription } from 'rxjs';
import { environment } from '@env/environment';
import { foundingNumber } from '@shared/components/founding-badge/founding-badge.component';

/** What the welcome window shows: the coach's first name and number. Null: closed. */
export interface FoundingWelcome {
  firstName: string;
  number: number | null | undefined;
}

/**
 * « Welcome, Founding Coach » (2026-12-18): shown once, the first time the coach opens YoCoach with the badge (after
 * the sign-up, or after an admin gave it). The server remembers it was seen, so it never comes back, on any device.
 */
@Injectable({ providedIn: 'root' })
export class FoundingWelcomeService {
  private http = inject(HttpClient);
  readonly welcome$ = new BehaviorSubject<FoundingWelcome | null>(null);
  private shown = false;
  /** The signed-in coach has the badge (set by the menu, which reads the account): the dashboard shows the tag. */
  readonly isFoundingCoach = signal(false);

  /** Called with the account read by the menu: opens the window when the server says it was never seen. */
  showIfPending(user: { foundingCoach?: boolean; foundingWelcomePending?: boolean; firstName?: string; foundingCoachNumber?: number | null }): void {
    if (this.shown || !user?.foundingCoach || !user.foundingWelcomePending) return;
    this.shown = true;
    this.welcome$.next({ firstName: (user.firstName || '').trim(), number: user.foundingCoachNumber });
  }

  /** Closed: not shown again. A failed call only means it may come back once at the next opening. */
  close(): void {
    this.welcome$.next(null);
    this.http.post(`${environment.baseApiUrl}/api/users/me/founding-welcome`, {}, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } })
      .subscribe({ error: () => undefined });
  }
}

const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 53) % 20) / 10,
  color: ['#1877f2', '#f3d27a', '#5dcaa5', '#f0997b', '#ffffff'][i % 5],
  turn: (i * 71) % 360,
}));

@Component({
  selector: 'app-founding-welcome',
  standalone: true,
  imports: [TranslateModule],
  template: `
    @if (welcome) {
      <div class="fw-backdrop" role="presentation">
        <section class="fw-card" role="dialog" aria-modal="true" aria-labelledby="fw-title">
          <div class="fw-confetti" aria-hidden="true">
            @for (piece of confetti; track $index) {
              <i [style.left.%]="piece.left" [style.animation-delay.s]="piece.delay" [style.background]="piece.color"
                 [style.transform]="'rotate(' + piece.turn + 'deg)'"></i>
            }
          </div>
          <div class="fw-hero">
            <div class="fw-seal">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#1877F2" d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3-1-3L5.2 6.3l1-3 3.2.1z"/>
                <path d="M8 12.3l2.6 2.6L16.2 9.3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
            <p class="fw-kicker">FOUNDING COACH</p>
            @if (numberLabel) {
              <p class="fw-number">{{ 'FOUNDING_NUMBER' | translate: { n: numberLabel } }}</p>
            }
          </div>
          <div class="fw-body">
            <h2 id="fw-title">
              {{ welcome.firstName ? ('FOUNDING_WELCOME_TITLE' | translate: { name: welcome.firstName }) : ('FOUNDING_WELCOME_TITLE_NO_NAME' | translate) }}
            </h2>
            <p>{{ 'FOUNDING_WELCOME_TEXT' | translate }}</p>
            <button type="button" class="fw-button" (click)="close()">{{ 'FOUNDING_WELCOME_BUTTON' | translate }}</button>
          </div>
        </section>
      </div>
    }
  `,
  styles: [`
    .fw-backdrop {
      position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center;
      padding: 16px; background: rgba(5, 10, 20, 0.62); backdrop-filter: blur(3px);
    }
    .fw-card {
      position: relative; width: 100%; max-width: 400px; overflow: hidden; border-radius: 22px; background: #fff;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35); animation: fw-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
    }
    .fw-hero {
      position: relative; padding: 34px 24px 26px; text-align: center; color: #fff;
      background: radial-gradient(circle at 50% 30%, #1d3a6e 0%, #0b1424 70%);
    }
    .fw-seal {
      width: 92px; height: 92px; margin: 0 auto; border-radius: 50%; padding: 6px;
      background: conic-gradient(from 0deg, #f3d27a, #fff3c4, #c99a3b, #f3d27a);
      box-shadow: 0 0 0 6px rgba(243, 210, 122, 0.15), 0 0 40px rgba(24, 119, 242, 0.55);
      animation: fw-glow 2.4s ease-in-out infinite;
    }
    .fw-seal svg { width: 100%; height: 100%; display: block; background: #0b1424; border-radius: 50%; padding: 6px; box-sizing: border-box; }
    .fw-kicker { margin: 18px 0 2px; font-size: 12px; font-weight: 700; letter-spacing: 4px; color: #f3d27a; }
    .fw-number { margin: 0; font-size: 30px; font-weight: 800; letter-spacing: 1px; }
    .fw-body { padding: 24px 26px 26px; text-align: center; }
    .fw-body h2 { margin: 0 0 10px; font-size: 22px; font-weight: 700; color: #1c1e21; }
    .fw-body p { margin: 0 0 22px; font-size: 15px; line-height: 1.55; color: #65676b; }
    .fw-button {
      width: 100%; padding: 13px; border: 0; border-radius: 10px; background: #1877f2; color: #fff;
      font-size: 15px; font-weight: 600; cursor: pointer;
    }
    .fw-button:hover { background: #166fe0; }
    .fw-button:focus-visible { outline: 3px solid #f3d27a; outline-offset: 2px; }
    .fw-confetti { position: absolute; inset: 0; pointer-events: none; z-index: 1; overflow: hidden; }
    .fw-confetti i {
      position: absolute; top: -14px; width: 7px; height: 12px; border-radius: 2px; opacity: 0;
      animation: fw-fall 2.6s ease-in 1 both;
    }
    @keyframes fw-in { from { opacity: 0; transform: translateY(16px) scale(0.96); } to { opacity: 1; transform: none; } }
    @keyframes fw-glow {
      0%, 100% { box-shadow: 0 0 0 6px rgba(243, 210, 122, 0.15), 0 0 32px rgba(24, 119, 242, 0.45); }
      50% { box-shadow: 0 0 0 9px rgba(243, 210, 122, 0.22), 0 0 52px rgba(24, 119, 242, 0.7); }
    }
    @keyframes fw-fall { 0% { opacity: 1; top: -14px; } 85% { opacity: 1; } 100% { opacity: 0; top: 105%; } }
    @media (prefers-reduced-motion: reduce) {
      .fw-card, .fw-seal { animation: none; }
      .fw-confetti { display: none; }
    }
  `],
})
export class FoundingWelcomeComponent implements OnDestroy {
  private service = inject(FoundingWelcomeService);
  welcome: FoundingWelcome | null = null;
  readonly confetti = CONFETTI;
  private subscription: Subscription = this.service.welcome$.subscribe((value) => (this.welcome = value));

  get numberLabel(): string {
    return foundingNumber(this.welcome?.number);
  }

  close(): void {
    this.service.close();
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }
}
