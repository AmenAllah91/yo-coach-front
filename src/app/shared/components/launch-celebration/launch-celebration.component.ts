import { Component, ElementRef, HostListener, OnDestroy, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { LaunchCelebration, PlatformLaunchService } from 'app/service/platform-launch.service';

/** Pieces of confetti over the whole screen (fixed positions: the same picture each time, no random). */
const CONFETTI = Array.from({ length: 64 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  delay: ((i * 53) % 30) / 10,
  duration: 3.2 + ((i * 29) % 20) / 10,
  color: ['#1fa9ec', '#5cc6ff', '#ffffff', '#f3d27a', '#18abe9', '#9fe3ff'][i % 6],
  width: 6 + (i % 3) * 2,
  height: 10 + (i % 4) * 2,
  turn: (i * 71) % 360,
  round: i % 7 === 0,
}));

/** Fireworks around the card. */
const BURSTS = [
  { x: 16, y: 22, delay: 0.3, color: '#5cc6ff' },
  { x: 84, y: 18, delay: 0.75, color: '#f3d27a' },
  { x: 10, y: 70, delay: 1.2, color: '#ffffff' },
  { x: 90, y: 66, delay: 1.65, color: '#1fa9ec' },
  { x: 50, y: 10, delay: 2.1, color: '#9fe3ff' },
  { x: 26, y: 88, delay: 2.55, color: '#f3d27a' },
  { x: 76, y: 90, delay: 3.0, color: '#5cc6ff' },
];
const RAYS = Array.from({ length: 20 }, (_, i) => (360 / 20) * i);

/**
 * Official launch (2026-12-29): the celebration window a coach sees once after YoCoach is officially launched, on the
 * night blue of the showcase site, with confetti and fireworks. An invited coach reads the last day of his offered
 * access and what comes after; the others read that nothing changes. The admin can open it as a preview.
 */
@Component({
  selector: 'app-launch-celebration',
  standalone: true,
  imports: [TranslateModule],
  template: `
    @if (c) {
      <div class="lc-backdrop" role="presentation">
        <div class="lc-sky" aria-hidden="true">
          @for (b of bursts; track $index) {
            <span class="lc-burst" [style.left.%]="b.x" [style.top.%]="b.y" [style.animation-delay.s]="b.delay" [style.color]="b.color">
              @for (r of rays; track $index) {
                <i [style.transform]="'rotate(' + r + 'deg)'"><b [style.animation-delay.s]="b.delay"></b></i>
              }
            </span>
          }
          @for (p of confetti; track $index) {
            <i class="lc-confetti" [class.round]="p.round" [style.left.%]="p.left" [style.animation-delay.s]="p.delay"
               [style.animation-duration.s]="p.duration" [style.background]="p.color" [style.width.px]="p.width"
               [style.height.px]="p.round ? p.width : p.height" [style.--turn]="p.turn + 'deg'"></i>
          }
        </div>

        <section class="lc-card" role="dialog" aria-modal="true" aria-labelledby="lc-title" aria-describedby="lc-lead">
          @if (c.preview) {
            <span class="lc-preview">{{ 'LAUNCH_PREVIEW_TAG' | translate }}</span>
          }
          <div class="lc-hero">
            <div class="lc-rays" aria-hidden="true"></div>
            <div class="lc-glow" aria-hidden="true"></div>
            <div class="lc-logo"><img src="assets/logo/yocoach-logo.svg" alt="YoCoach" /></div>
            <p class="lc-kicker"><span aria-hidden="true">✦</span> {{ 'LAUNCH_KICKER' | translate }} <span aria-hidden="true">✦</span></p>
          </div>

          <div class="lc-body">
            <h2 id="lc-title" class="lc-title">{{ 'LAUNCH_TITLE' | translate }}</h2>
            <p id="lc-lead" class="lc-lead">
              {{ firstName ? ('LAUNCH_LEAD' | translate: { name: firstName }) : ('LAUNCH_LEAD_NO_NAME' | translate) }}
            </p>

            @if (c.invited) {
              <div class="lc-ticket">
                @if (c.lastDay) {
                  <span class="lc-ticket-label">{{ 'LAUNCH_TICKET_LABEL' | translate }}</span>
                  <strong class="lc-ticket-date">{{ longDate(c.lastDay) }}</strong>
                  <span class="lc-ticket-after">
                    {{ c.freeMax ? ('LAUNCH_TICKET_AFTER' | translate: { max: c.freeMax }) : ('LAUNCH_TICKET_AFTER_NO_FREE' | translate) }}
                  </span>
                } @else {
                  <strong class="lc-ticket-plain">{{ 'LAUNCH_TICKET_NO_END' | translate }}</strong>
                }
              </div>
            } @else {
              <div class="lc-ticket">
                <strong class="lc-ticket-plain">{{ 'LAUNCH_NOTHING_CHANGES' | translate }}</strong>
              </div>
            }

            @if (c.launchDate) {
              <p class="lc-launched"><span aria-hidden="true">🚀</span> {{ 'LAUNCH_LAUNCHED_ON' | translate: { date: longDate(c.launchDate) } }}</p>
            }

            <div class="lc-actions">
              <button #go type="button" class="lc-go" (click)="close()">{{ 'LAUNCH_GO' | translate }}</button>
              @if (c.invited && c.lastDay) {
                <button type="button" class="lc-plans" (click)="seePlans()">{{ 'LAUNCH_SEE_PLANS' | translate }}</button>
              }
            </div>
          </div>
        </section>
      </div>
    }
  `,
  styles: [`
    :host { --lc-night: #040b16; --lc-night-2: #071327; --lc-blue: #1fa9ec; --lc-light: #5cc6ff; --lc-gold: #f3d27a; }
    .lc-backdrop {
      position: fixed; inset: 0; z-index: 2100; display: flex; align-items: center; justify-content: center; padding: 16px;
      background: radial-gradient(circle at 50% 40%, rgba(11, 44, 77, 0.72), rgba(2, 6, 14, 0.9));
      backdrop-filter: blur(6px); animation: lc-fade 0.4s ease-out both;
    }
    .lc-sky { position: fixed; inset: 0; overflow: hidden; pointer-events: none; }

    /* Confetti over the whole screen, twice, then still. */
    .lc-confetti {
      position: absolute; top: -20px; border-radius: 2px; opacity: 0;
      animation-name: lc-fall; animation-timing-function: cubic-bezier(0.35, 0.2, 0.6, 1); animation-iteration-count: 2;
      animation-fill-mode: both;
    }
    .lc-confetti.round { border-radius: 50%; }

    /* Fireworks: thin rays that shoot out and fade, three times. */
    .lc-burst { position: absolute; width: 0; height: 0; }
    /* The flash where the rocket bursts. */
    .lc-burst::before {
      content: ''; position: absolute; left: -60px; top: -60px; width: 120px; height: 120px; border-radius: 50%; opacity: 0;
      background: radial-gradient(circle, currentColor 0%, transparent 65%);
      animation: lc-flash 1.8s ease-out 3 both; animation-delay: inherit;
    }
    .lc-burst i { position: absolute; left: 0; top: 0; width: 3px; height: 150px; transform-origin: 1.5px 0; }
    .lc-burst b {
      display: block; width: 3px; height: 34px; border-radius: 3px; opacity: 0;
      background: linear-gradient(currentColor, transparent); box-shadow: 0 0 12px currentColor, 0 0 3px #fff;
      animation: lc-ray 1.8s cubic-bezier(.15, .7, .3, 1) 3 both;
    }

    .lc-card {
      position: relative; width: 100%; max-width: 460px; max-height: calc(100vh - 32px); overflow: auto; border-radius: 26px;
      color: #fff; text-align: center;
      background:
        radial-gradient(120% 70% at 50% 0%, rgba(31, 169, 236, 0.5) 0%, rgba(31, 169, 236, 0) 62%),
        linear-gradient(180deg, var(--lc-night-2) 0%, var(--lc-night) 100%);
      border: 1px solid rgba(120, 190, 255, 0.22);
      box-shadow: 0 30px 90px rgba(0, 0, 0, 0.6), 0 0 80px rgba(31, 169, 236, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.08);
      animation: lc-in 0.75s cubic-bezier(0.2, 0.9, 0.25, 1.15) both;
    }
    .lc-preview {
      position: absolute; top: 14px; inset-inline-start: 14px; z-index: 2; padding: 4px 10px; border-radius: 999px;
      background: rgba(243, 210, 122, 0.16); color: var(--lc-gold); font-size: 11px; font-weight: 700; letter-spacing: 1px;
    }

    .lc-hero { position: relative; padding: 40px 24px 8px; overflow: hidden; }
    .lc-rays {
      position: absolute; left: 50%; top: 92px; width: 520px; height: 520px; margin: -260px 0 0 -260px; opacity: 0.55;
      background: repeating-conic-gradient(from 0deg, rgba(92, 198, 255, 0.22) 0deg 6deg, rgba(92, 198, 255, 0) 6deg 22deg);
      -webkit-mask-image: radial-gradient(circle, #000 0%, transparent 62%); mask-image: radial-gradient(circle, #000 0%, transparent 62%);
      animation: lc-spin 22s linear infinite;
    }
    .lc-glow {
      position: absolute; left: 50%; top: 92px; width: 220px; height: 220px; margin: -110px 0 0 -110px; border-radius: 50%;
      background: radial-gradient(circle, rgba(31, 169, 236, 0.55), rgba(31, 169, 236, 0) 70%);
      animation: lc-breathe 2.6s ease-in-out infinite;
    }
    .lc-logo {
      position: relative; display: inline-flex; align-items: center; justify-content: center;
      padding: 18px 26px; border-radius: 22px; background: rgba(4, 11, 22, 0.55);
      border: 1px solid rgba(120, 190, 255, 0.3); box-shadow: 0 0 0 6px rgba(31, 169, 236, 0.08), 0 0 44px rgba(31, 169, 236, 0.45);
      animation: lc-pop 0.9s 0.25s cubic-bezier(0.2, 0.9, 0.25, 1.35) both;
    }
    .lc-logo img { display: block; width: 170px; height: auto; filter: drop-shadow(0 0 14px rgba(92, 198, 255, 0.55)); }
    .lc-kicker {
      position: relative; margin: 22px 0 0; font-size: 12px; font-weight: 800; letter-spacing: 5px; color: var(--lc-light);
      text-shadow: 0 0 16px rgba(92, 198, 255, 0.7); animation: lc-up 0.6s 0.55s ease-out both;
    }

    .lc-body { position: relative; padding: 10px 28px 28px; }
    .lc-title {
      margin: 8px 0 12px; font-size: 27px; line-height: 1.22; font-weight: 800; letter-spacing: -0.2px;
      background: linear-gradient(100deg, #ffffff 0%, #ffffff 35%, var(--lc-light) 50%, #ffffff 65%, #ffffff 100%);
      background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
      animation: lc-up 0.6s 0.7s ease-out both, lc-shine 3.6s 1.4s ease-in-out infinite;
    }
    .lc-lead { margin: 0 0 20px; font-size: 15px; line-height: 1.6; color: rgba(226, 238, 250, 0.86); animation: lc-up 0.6s 0.85s ease-out both; }

    /* The coach's own line, as a ticket. */
    .lc-ticket {
      position: relative; display: grid; gap: 6px; margin: 0 0 16px; padding: 18px 18px 16px; border-radius: 16px;
      background: linear-gradient(180deg, rgba(31, 169, 236, 0.16), rgba(31, 169, 236, 0.06));
      border: 1px solid rgba(120, 190, 255, 0.28); animation: lc-up 0.6s 1s ease-out both;
      -webkit-mask: radial-gradient(circle 9px at 0 50%, transparent 98%, #000) left / 51% 100% no-repeat,
                    radial-gradient(circle 9px at 100% 50%, transparent 98%, #000) right / 51% 100% no-repeat;
              mask: radial-gradient(circle 9px at 0 50%, transparent 98%, #000) left / 51% 100% no-repeat,
                    radial-gradient(circle 9px at 100% 50%, transparent 98%, #000) right / 51% 100% no-repeat;
    }
    .lc-ticket-label { font-size: 11px; font-weight: 700; letter-spacing: 1.6px; text-transform: uppercase; color: var(--lc-light); }
    .lc-ticket-date { font-size: 26px; font-weight: 800; color: #fff; text-shadow: 0 0 22px rgba(92, 198, 255, 0.55); }
    .lc-ticket-after { font-size: 13px; line-height: 1.5; color: rgba(226, 238, 250, 0.78); }
    .lc-ticket-plain { font-size: 15px; font-weight: 600; line-height: 1.5; color: #fff; }

    .lc-launched { margin: 0 0 20px; font-size: 13px; color: rgba(226, 238, 250, 0.7); animation: lc-up 0.6s 1.1s ease-out both; }

    .lc-actions { display: grid; gap: 10px; animation: lc-up 0.6s 1.2s ease-out both; }
    .lc-go {
      width: 100%; padding: 15px; border: 0; border-radius: 14px; cursor: pointer; color: #fff; font-size: 16px; font-weight: 800;
      background: linear-gradient(135deg, #2bb8f5 0%, var(--lc-blue) 45%, #0a78ab 100%);
      box-shadow: 0 10px 30px rgba(31, 169, 236, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.35);
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    .lc-go:hover { transform: translateY(-1px); box-shadow: 0 14px 38px rgba(31, 169, 236, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.35); }
    .lc-go:focus-visible, .lc-plans:focus-visible { outline: 3px solid var(--lc-gold); outline-offset: 3px; }
    .lc-plans {
      width: 100%; padding: 12px; border-radius: 14px; cursor: pointer; font-size: 14px; font-weight: 700;
      background: transparent; color: var(--lc-light); border: 1px solid rgba(120, 190, 255, 0.35);
    }
    .lc-plans:hover { background: rgba(31, 169, 236, 0.12); }

    @keyframes lc-fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes lc-in { from { opacity: 0; transform: translateY(30px) scale(0.86); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }
    @keyframes lc-pop { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: none; } }
    @keyframes lc-up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
    @keyframes lc-spin { to { transform: rotate(360deg); } }
    @keyframes lc-breathe { 0%, 100% { transform: scale(0.9); opacity: 0.75; } 50% { transform: scale(1.12); opacity: 1; } }
    @keyframes lc-shine { 0%, 100% { background-position: 100% 0; } 50% { background-position: 0 0; } }
    @keyframes lc-fall {
      0% { opacity: 1; top: -20px; transform: translateX(0) rotate(var(--turn, 0deg)); }
      85% { opacity: 1; }
      100% { opacity: 0; top: 105%; transform: translateX(40px) rotate(calc(var(--turn, 0deg) + 540deg)); }
    }
    @keyframes lc-ray {
      0% { opacity: 0; transform: translateY(0) scaleY(0.3); }
      12% { opacity: 1; }
      70% { opacity: 0.9; }
      100% { opacity: 0; transform: translateY(118px) scaleY(1); }
    }
    @keyframes lc-flash {
      0% { opacity: 0; transform: scale(0.2); }
      10% { opacity: 0.55; }
      100% { opacity: 0; transform: scale(1.6); }
    }
    @media (max-width: 480px) {
      .lc-title { font-size: 23px; }
      .lc-body { padding: 8px 20px 22px; }
      .lc-logo img { width: 140px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .lc-backdrop, .lc-card, .lc-logo, .lc-kicker, .lc-title, .lc-lead, .lc-ticket, .lc-launched, .lc-actions, .lc-rays, .lc-glow { animation: none; }
      .lc-sky { display: none; }
    }
  `],
})
export class LaunchCelebrationComponent implements OnDestroy {
  private service = inject(PlatformLaunchService);
  private translate = inject(TranslateService);
  private router = inject(Router);
  readonly confetti = CONFETTI;
  readonly bursts = BURSTS;
  readonly rays = RAYS;
  c: LaunchCelebration | null = null;
  @ViewChild('go') go?: ElementRef<HTMLButtonElement>;

  private subscription: Subscription = this.service.celebration$.subscribe((value) => {
    this.c = value;
    if (value) setTimeout(() => this.go?.nativeElement.focus(), 900);
  });

  get firstName(): string {
    return (this.c?.firstName || '').trim();
  }

  /** « 15 mars 2027 » in the language of the site. */
  longDate(day: string | null | undefined): string {
    if (!day) return '';
    const [y, m, d] = day.split('-').map(Number);
    const lang = this.translate.currentLang || this.translate.defaultLang || 'fr';
    try {
      return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(Date.UTC(y, m - 1, d)));
    } catch {
      return day;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.c) this.close();
  }

  close(): void {
    this.service.close();
  }

  seePlans(): void {
    const preview = !!this.c?.preview;
    this.service.close();
    if (!preview) this.router.navigateByUrl('/subscription');
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }
}
