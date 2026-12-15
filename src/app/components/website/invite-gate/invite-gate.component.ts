import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, DestroyRef, ElementRef, NgZone, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { timeout } from 'rxjs';

import { AuthService } from '../../../config/auth.service';
import { CoachInvitesService, InviteCheck } from '../../../service/coach-invites.service';
import { LanguageService } from '../../../service/language.service';

/** The public site: the logo goes back to it. */
const SITE_URL = 'https://yo-coach.app';
/**
 * A coach without a code applies on Instagram (2026-12-13): follows the account, then sends « WAVE » (same word in every language) in
 * a direct message. The admin invites only followers. Empty while the account does not exist: the bar is hidden.
 */
export const INSTAGRAM_HANDLE = '';
/** Time the « your place is ready » screen stays before the sign-up opens. */
const WELCOME_DELAY_MS = 1600;

/** The 8 letters and figures of a code from what was typed or pasted, without « YO », dashes or spaces. */
export function inviteCodeBody(value: string | null | undefined): string {
  let raw = (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length > 8 && raw.startsWith('YO')) raw = raw.slice(2);
  return raw.slice(0, 8);
}

/** XXXX-XXXX, as the field shows it while typing. */
export function formatInviteBody(body: string): string {
  return body.length > 4 ? `${body.slice(0, 4)}-${body.slice(4)}` : body;
}

/**
 * The closed door of YoCoach (2026-12-13): while the sign-up is open to invited coaches only (switch « signup.open »
 * turned off in Admin › Features), the plans page and the sign-up page send here. A valid code opens the sign-up
 * (/register?invite=CODE). Same look as the plans and sign-up pages (night, blue glow, grid, glass card).
 */
@Component({
  selector: 'app-invite-gate',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './invite-gate.component.html',
  styleUrl: './invite-gate.component.scss'
})
export class InviteGateComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly invites = inject(CoachInvitesService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly languageService = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);

  @ViewChild('codeInput') codeInput?: ElementRef<HTMLInputElement>;
  @ViewChild('seal') seal?: ElementRef<HTMLElement>;

  readonly siteUrl = SITE_URL;
  readonly languages = this.languageService.languages;
  /** Time before the sign-up opens after a valid code; 0 in the tests. */
  welcomeDelayMs = WELCOME_DELAY_MS;

  lang = this.languageService.getCurrentLanguage();
  /** The 8 letters and figures typed (after « YO- »). */
  body = '';
  status: 'idle' | 'checking' | 'valid' | 'unknown' | 'used' | 'cancelled' | 'error' | 'incomplete' = 'idle';
  invite: InviteCheck | null = null;
  /** The field shakes once after a refused code. */
  shake = false;
  private checkId = 0;
  private openTimer: ReturnType<typeof setTimeout> | null = null;
  /** The tick-tock of the seal: the hand moves one notch (6°) every second. Atmosphere only: no date, no promise. */
  private ticker: ReturnType<typeof setInterval> | null = null;
  private ticks = 0;

  ngOnInit(): void {
    this.translate.use(this.lang);
    this.translate.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      // The new language comes with the event: it is saved only after (LanguageService.setLanguage).
      this.lang = event?.lang ?? this.languageService.getCurrentLanguage();
    });
    // The sign-up is open to everyone again: the plans page.
    this.invites.check(null, true).pipe(timeout(10000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (answer) => {
        if (answer && answer.inviteOnly === false) {
          void this.router.navigate(['/plans-landing'], { replaceUrl: true });
        }
      },
      // Unknown: the door stays; the code is checked when typed.
      error: () => undefined
    });
  }

  ngAfterViewInit(): void {
    // Outside Angular: one tick a second must not run the change detection of the page.
    this.zone.runOutsideAngular(() => {
      this.ticker = setInterval(() => this.tick(), 1000);
    });
  }

  ngOnDestroy(): void {
    if (this.openTimer) clearTimeout(this.openTimer);
    if (this.ticker) clearInterval(this.ticker);
  }

  get code(): string {
    return `YO-${formatInviteBody(this.body)}`;
  }

  get display(): string {
    return formatInviteBody(this.body);
  }

  get isError(): boolean {
    return ['incomplete', 'unknown', 'used', 'cancelled', 'error'].includes(this.status);
  }

  get complete(): boolean {
    return this.body.length === 8;
  }

  /** What the code gives, e.g. « 3 months » / « 1 month » (no « month(s) »). */
  get period(): string {
    const i = this.invite;
    if (!i?.duration) return '';
    const count = i.amount ?? 0;
    switch (i.duration) {
      case 'DAYS':
        return this.translate.instant(count === 1 ? 'INVITE_GATE_PERIOD_DAY' : 'INVITE_GATE_PERIOD_DAYS', { count });
      case 'MONTHS':
        return this.translate.instant(count === 1 ? 'INVITE_GATE_PERIOD_MONTH' : 'INVITE_GATE_PERIOD_MONTHS', { count });
      case 'DATE':
        return this.translate.instant('INVITE_GATE_PERIOD_DATE', {
          date: i.endDate ? i.endDate.split('-').reverse().join('/') : ''
        });
      default:
        return this.translate.instant('INVITE_GATE_PERIOD_INDEFINITE');
    }
  }

  /** The code as the pass shows it while typing: typed letters, then dots. */
  get passCode(): string {
    const body = (this.body + '••••••••').slice(0, 8);
    return `YO-${body.slice(0, 4)}-${body.slice(4)}`;
  }

  /** The light of the pass follows the pointer, as on the cards of the plans page. */
  spotlight(event: PointerEvent): void {
    const card = event.currentTarget as HTMLElement | null;
    if (!card) return;
    const box = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - box.left}px`);
    card.style.setProperty('--my', `${event.clientY - box.top}px`);
  }

  /** The Instagram account, without « @ »; empty: no « No code? » bar. */
  instagramAccount = INSTAGRAM_HANDLE;

  get instagramHandle(): string {
    return `@${this.instagramAccount}`;
  }

  /** Opens the conversation with the account (Instagram app on a phone, instagram.com on a computer). */
  get instagramDmUrl(): string {
    return `https://ig.me/m/${encodeURIComponent(this.instagramAccount)}`;
  }

  onInput(input: HTMLInputElement): void {
    this.body = inviteCodeBody(input.value);
    // Shown formatted (XXXX-XXXX) at once; the caret stays at the end, where one types.
    input.value = this.display;
    this.checkId++;
    if (this.status !== 'checking') this.status = 'idle';
    this.invite = null;
  }

  submit(): void {
    if (this.status === 'checking' || this.status === 'valid') return;
    if (!this.complete) {
      this.refuse('incomplete');
      return;
    }
    const id = ++this.checkId;
    const code = this.code;
    this.status = 'checking';
    this.invites.check(code, true).pipe(timeout(15000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (answer) => {
        if (id !== this.checkId) return;
        switch (answer?.status) {
          case 'VALID':
            this.invite = answer;
            this.status = 'valid';
            this.openTimer = setTimeout(() => this.open(), this.welcomeDelayMs);
            break;
          case 'USED':
            this.refuse('used');
            break;
          case 'CANCELLED':
            this.refuse('cancelled');
            break;
          default:
            this.refuse('unknown');
        }
      },
      error: () => {
        if (id === this.checkId) this.refuse('error');
      }
    });
  }

  /** The sign-up, with the code (its plan and free period come with it). */
  open(): void {
    if (this.openTimer) {
      clearTimeout(this.openTimer);
      this.openTimer = null;
    }
    void this.router.navigate(['/register'], { queryParams: { invite: this.invite?.code ?? this.code } });
  }

  setLanguage(lang: string): void {
    this.languageService.setLanguage(lang);
  }

  signIn(): void {
    void this.authService.login(new URL('/', window.location.origin).toString()).catch((error) => {
      console.error('Unable to start authentication:', error);
    });
  }

  private tick(): void {
    const seal = this.seal?.nativeElement;
    if (!seal || this.status === 'valid') return;
    this.ticks++;
    seal.style.setProperty('--ig-angle', `${this.ticks * 6}deg`);
    // On the same tick: the beat of the lock starts again, and the next circle goes out.
    // 2026-12-14: started with the Web Animations API. Taking a class off and putting it back did not restart a CSS
    // animation (the circles never went out on the website online).
    if (this.reducedMotion() || typeof seal.animate !== 'function') return;
    const rings = seal.querySelectorAll<HTMLElement>('.ig-ring');
    const ring = rings.length ? rings[this.ticks % rings.length] : null;
    ring?.animate(
      [
        { opacity: 0, transform: 'scale(0.75)' },
        { opacity: 1, transform: 'scale(0.9)', offset: 0.12 },
        { opacity: 0, transform: 'scale(2.1)' }
      ],
      { duration: 2400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
    const core = seal.querySelector<HTMLElement>('.ig-seal__core');
    try {
      core?.animate(
        [
          { opacity: 0.8, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(1.22)' }
        ],
        { duration: 900, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::after' }
      );
    } catch {
      // An old browser without animations of ::after: the circles are enough.
    }
  }

  private reducedMotion(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  private refuse(status: 'incomplete' | 'unknown' | 'used' | 'cancelled' | 'error'): void {
    this.status = status;
    this.shake = false;
    // Restarted on the next frame so a second refusal shakes again.
    requestAnimationFrame(() => (this.shake = true));
    this.codeInput?.nativeElement.focus();
  }
}
