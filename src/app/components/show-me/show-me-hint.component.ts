import { Component, Input, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { ShowMeService } from './show-me.service';

/** The left menu may come a moment after the page: the guide is looked at again then. */
const LOOK_AGAIN_MS = [400, 1500];

/**
 * « Montre-moi comment » (2026-12-29): on an empty page (no client, no program yet...), a small link that starts the
 * guide of what the page is for, right there. Free, no AI. Shown only when the guide can be done here (the coach's
 * plan, a team space), and not while a guide is on screen.
 */
@Component({
  selector: 'app-show-me-hint',
  standalone: true,
  imports: [TranslateModule],
  template: `
    @if (visible()) {
      <button type="button" class="sm-hint" (click)="start()" [title]="title()">
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>
        {{ 'SHOW_ME.PAGE_HINT' | translate }}
      </button>
    }
  `,
  styles: [`
    :host { display: contents; }
    .sm-hint {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      min-height: 2rem;
      margin-top: 0.25rem;
      padding: 0.3rem 0.85rem 0.3rem 0.7rem;
      border: 1px solid light-dark(rgba(24, 171, 233, 0.45), rgba(92, 198, 255, 0.45));
      border-radius: 999px;
      background: transparent;
      color: light-dark(#0a78ab, #5cc6ff);
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      line-height: 1.3;
      cursor: pointer;
    }
    .sm-hint:hover,
    .sm-hint:focus-visible { background: light-dark(rgba(24, 171, 233, 0.08), rgba(92, 198, 255, 0.12)); }
    .sm-hint:focus-visible { outline: 2px solid #5cc6ff; outline-offset: 2px; }
    .sm-hint svg { flex: none; }
  `],
})
export class ShowMeHintComponent implements OnInit, OnDestroy {
  /** The guide to start (an id of show-me.guides.ts). */
  @Input({ required: true }) guide = '';
  /** For a guide of one client: started on this client's page. */
  @Input() clientId: string | null = null;

  private readonly showMe = inject(ShowMeService);
  private readonly available = signal(false);
  private timers: ReturnType<typeof setTimeout>[] = [];

  readonly visible = computed(() => this.available() && !this.showMe.tour());
  readonly title = computed(() => {
    const guide = this.available() ? this.showMe.guide(this.guide) : undefined;
    return guide ? this.showMe.say(guide.title) : '';
  });

  ngOnInit(): void {
    // Looked at again a moment later (2026-12-29): the menu, the switches and the coach's offer may arrive after the page,
    // and the link goes when they close the guide.
    void this.showMe.load().then(() => {
      this.look();
      this.timers = LOOK_AGAIN_MS.map((ms) => setTimeout(() => this.look(), ms));
    });
  }

  ngOnDestroy(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  start(): void {
    void this.showMe.show(this.guide, this.clientId, 'page');
  }

  private look(): void {
    const guide = this.showMe.guide(this.guide);
    this.available.set(!!guide && this.showMe.isAvailable(guide));
  }
}
