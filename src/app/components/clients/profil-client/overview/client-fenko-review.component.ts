import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, Input, OnDestroy, OnInit, inject } from '@angular/core';
import { YoMateService } from 'app/service/yomate.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { YoMateMarkComponent } from 'app/components/yomate/yomate-mark.component';
import { FENKO_REVIEW_WEEKS, fenkoReviewRequest } from 'app/template/client-insights';
import { arLocaleOr, enOrAr } from '@shared/i18n/app-lang';

/**
 * Fiche client D1 (2026-12-29): « Faire le point avec Fenko ». The coach picks 2, 4 or 8 weeks; Fenko opens with the
 * request ready in its box (never sent by itself): Fenko reads the client's sessions, nutrition, weight and
 * questionnaires with its tools, sums them up in 4 lines and drafts a message the coach rereads before sending.
 * The account owner only, while YoCoach has Fenko on (as the floating button).
 */
@Component({
  selector: 'app-client-fenko-review',
  standalone: true,
  imports: [CommonModule, YoMateMarkComponent],
  template: `
    <div class="cfr" *ngIf="shown">
      <button type="button" class="cfr-btn" data-test="fenko-review" [attr.aria-expanded]="open" aria-haspopup="menu"
              [title]="t('Ask Fenko for a review of this client', 'Demander à Fenko de faire le point sur ce client')"
              (click)="toggle()">
        <app-yomate-mark [size]="20"></app-yomate-mark>
        <span>{{ t('Review', 'Faire le point') }}</span>
      </button>
      <div class="cfr-menu" role="menu" *ngIf="open">
        <small>{{ t('Fenko looks back on', 'Fenko regarde les') }}</small>
        <button *ngFor="let weeks of periods" type="button" role="menuitem" [attr.data-test]="'fenko-review-' + weeks"
                (click)="review(weeks)">
          {{ t('Last ' + weeks + ' weeks', weeks + ' dernières semaines') }}
        </button>
        <p>{{ t('Nothing is sent to the client: you reread first.', 'Rien n’est envoyé au client : vous relisez d’abord.') }}</p>
      </div>
    </div>
  `,
  styles: [`
    :host { display: contents; }
    .cfr { position: relative; }
    .cfr-btn {
      height: 40px; padding: 0 14px 0 10px; display: inline-flex; align-items: center; gap: 7px;
      border: 1px solid light-dark(#b9dcf0, #2d4c5d); border-radius: 11px;
      background: light-dark(#f5fbff, #10303f); color: light-dark(#0f5f86, #8fd3f5);
      font-size: 13px; font-weight: 600; white-space: nowrap; cursor: pointer;
      transition: border-color .15s, background .15s;
    }
    .cfr-btn span { font-weight: 600 !important; }
    .cfr-btn:hover { border-color: #18aae8; background: light-dark(#e8f6fd, #133848); }
    .cfr-btn:focus-visible { outline: 2px solid #18aae8; outline-offset: 2px; }
    .cfr-menu {
      position: absolute; top: calc(100% + 6px); right: 0; z-index: 30; width: 250px;
      padding: 8px; border-radius: 12px; border: 1px solid light-dark(#e2e8f0, #24344c);
      background: light-dark(#fff, #121e32); box-shadow: 0 12px 30px rgba(15, 23, 42, .16);
      display: flex; flex-direction: column; gap: 2px;
    }
    .cfr-menu small { padding: 4px 8px 6px; font-size: 11.5px; font-weight: 600; color: light-dark(#64748b, #a5abb4); text-transform: uppercase; letter-spacing: .04em; }
    .cfr-menu button {
      text-align: start; border: 0; background: transparent; padding: 8px; border-radius: 8px;
      font-size: 13.5px; font-weight: 600; color: light-dark(#0f172a, #e8ecf6); cursor: pointer;
    }
    .cfr-menu button:hover, .cfr-menu button:focus-visible { background: light-dark(#f1f4f8, #213049); outline: none; }
    .cfr-menu p { margin: 6px 8px 2px; font-size: 12px; line-height: 1.35; color: light-dark(#64748b, #a5abb4); }
  `],
})
export class ClientFenkoReviewComponent implements OnInit, OnDestroy {
  @Input() clientId: string | null = null;
  @Input() fullName = '';
  @Input() firstName: string | null = null;
  @Input() fr = false;
  /** False for an archived or former client: there is nothing current to review. */
  @Input() current = true;

  readonly periods = FENKO_REVIEW_WEEKS;
  open = false;

  private readonly yomate = inject(YoMateService);
  private readonly featureSwitches = inject(FeatureSwitchService);
  private readonly teamSpace = inject(TeamSpaceService);
  private readonly host = inject(ElementRef<HTMLElement>);
  /** Windows of the site stop their clicks: the outside click is caught before them (capture). */
  private readonly outside = (event: Event) => {
    if (this.open && !this.host.nativeElement.contains(event.target as Node)) this.open = false;
  };

  get shown(): boolean {
    return !!this.clientId && this.current && !this.teamSpace.isTeamSpace()
      && this.featureSwitches.isOn('ai.yomate') && this.yomate.available();
  }

  ngOnInit(): void {
    document.addEventListener('click', this.outside, true);
  }

  ngOnDestroy(): void {
    document.removeEventListener('click', this.outside, true);
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.open = false;
  }

  t(en: string, fr: string): string {
    return this.fr ? fr : enOrAr(en);
  }

  toggle(): void {
    this.open = !this.open;
  }

  review(weeks: number): void {
    if (!this.clientId) return;
    this.open = false;
    const lang = this.fr ? 'fr' : arLocaleOr('en');
    this.yomate.openChat(fenkoReviewRequest(lang, { id: this.clientId, fullName: this.fullName, firstName: this.firstName }, weeks));
  }
}
