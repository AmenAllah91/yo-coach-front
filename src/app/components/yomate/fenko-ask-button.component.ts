import { Component, ElementRef, HostListener, Input, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { YoMateService, YoMatePlaceInput } from 'app/service/yomate.service';

/** One request of the button's menu (2026-12-29, lot 2). */
export interface FenkoAskChoice {
  /** The words of the choice (a translation key). */
  label: string;
  /** What is written in Fenko's box (a translation key, with the button's params). */
  request: string;
}

/**
 * 2026-12-29 (lot rapide): « Demander à Fenko » on the pages where the coach works (Branding, contact form). The chat
 * opens with the request already written in its box; nothing is sent (nor paid) before the coach sends it. Shown like
 * the chat: the account's owner only (not in a team's space), while YoCoach has Fenko on.
 * 2026-12-29 (lot 2): also on a client's file, a program and a questionnaire's answers, with the page ({@code place})
 * so Fenko knows who « him » is, and a small menu when there are several requests ({@code choices}).
 * 2026-12-29: {@code iconOnly} — a small round button with the fennec's head, its words shown on hover (editors of a
 * program and of a meal plan, whose top bar is already full); like the button of the app.
 */
@Component({
  selector: 'app-fenko-ask-button',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <span *ngIf="shown" class="fenko-ask-wrap" [class.fenko-ask-wrap--inline]="inline">
      <button type="button" class="fenko-ask" [class.fenko-ask--icon]="iconOnly" (click)="click()" [attr.aria-label]="label | translate"
              [attr.title]="iconOnly ? (label | translate) : null"
              [attr.aria-haspopup]="choices.length ? 'menu' : null" [attr.aria-expanded]="choices.length ? menuOpen : null">
        <img src="assets/images/yomate/fennec-head.webp" alt="" aria-hidden="true" />
        <span *ngIf="!iconOnly">{{ label | translate }}</span>
        <svg *ngIf="choices.length && !iconOnly" class="fenko-ask-caret" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <span class="fenko-ask-menu" *ngIf="menuOpen" role="menu">
        <button type="button" role="menuitem" *ngFor="let choice of choices" (click)="ask(choice.request)">{{ choice.label | translate }}</button>
      </span>
    </span>
  `,
  styles: [`
    :host { display: contents; }
    .fenko-ask-wrap { position: relative; display: inline-flex; margin-inline-start: auto; align-self: center; }
    .fenko-ask-wrap--inline { margin-inline-start: 0; }
    .fenko-ask {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 40px;
      padding: 0 14px 0 10px;
      border: 1px solid #18aae8;
      border-radius: 999px;
      background: light-dark(#eef8fd, #142331);
      color: light-dark(#11709a, #69bbe8);
      font: inherit;
      font-size: 13.5px;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .fenko-ask:hover, .fenko-ask:focus-visible { background: light-dark(#dff2fc, #1b3346); border-color: #0a8fc9; outline: none; }
    .fenko-ask img { width: 24px; height: 24px; margin: -4px 0; object-fit: contain; flex: none; }
    .fenko-ask-caret { margin-inline-start: -2px; }
    .fenko-ask.fenko-ask--icon { justify-content: center; width: 36px; min-height: 36px; height: 36px; padding: 0; border-radius: 50%; }
    .fenko-ask--icon img { width: 26px; height: 26px; margin: 0; }
    .fenko-ask-menu {
      position: absolute;
      top: calc(100% + 6px);
      inset-inline-end: 0;
      z-index: 30;
      display: flex;
      flex-direction: column;
      min-width: 220px;
      padding: 6px;
      border: 1px solid light-dark(#dbe7ef, #24384a);
      border-radius: 14px;
      background: light-dark(#ffffff, #0f1c28);
      box-shadow: 0 12px 32px rgba(8, 30, 48, 0.18);
    }
    .fenko-ask-menu button {
      padding: 10px 12px;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: light-dark(#0f1b2d, #e6eef5);
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      text-align: start;
      white-space: nowrap;
      cursor: pointer;
    }
    .fenko-ask-menu button:hover, .fenko-ask-menu button:focus-visible { background: light-dark(#eef8fd, #17293a); outline: none; }
    @media (max-width: 800px) { .fenko-ask span { display: none; } .fenko-ask { padding: 0 8px; } }
  `],
})
export class FenkoAskButtonComponent implements OnDestroy {
  /** The words of the button (a translation key). */
  @Input({ required: true }) label!: string;
  /** What is written for the coach in Fenko's box (a translation key); not needed with {@code choices}. */
  @Input() request = '';
  /** 2026-12-29 (lot 2): several requests, in a small menu. */
  @Input() choices: FenkoAskChoice[] = [];
  /** 2026-12-29 (lot 2): values of the requests' texts (« {{name}} »). */
  @Input() params: Record<string, unknown> = {};
  /** 2026-12-29 (lot 2): the page the chat is opened from (sent with the next message, never shown to clients). */
  @Input() place: YoMatePlaceInput | null = null;
  /** 2026-12-29 (lot 2): placed among other buttons (no push to the end of the line). */
  @Input() inline = false;
  /** 2026-12-29: only the fennec's head in a small round button; the words show on hover (title) and for readers. */
  @Input() iconOnly = false;

  menuOpen = false;

  private readonly yomate = inject(YoMateService);
  private readonly featureSwitches = inject(FeatureSwitchService);
  private readonly teamSpace = inject(TeamSpaceService);
  private readonly translate = inject(TranslateService);
  private readonly host = inject(ElementRef<HTMLElement>);

  get shown(): boolean {
    return !this.teamSpace.isTeamSpace() && this.featureSwitches.isOn('ai.yomate') && this.yomate.available();
  }

  click(): void {
    if (this.choices.length) {
      this.menuOpen = !this.menuOpen;
      return;
    }
    this.ask(this.request);
  }

  ask(request: string = this.request): void {
    this.menuOpen = false;
    this.yomate.openChat(this.translate.instant(request, this.params), this.place?.id ? this.place : null);
  }

  /**
   * A click elsewhere closes the menu. Heard while it goes down (capture): most windows of the site stop their clicks
   * (stopPropagation), so a click inside one of them never reaches the document on its way up.
   */
  private readonly onDocumentClick = (event: MouseEvent): void => {
    if (this.menuOpen && !this.host.nativeElement.contains(event.target as Node)) this.menuOpen = false;
  };

  constructor() {
    document.addEventListener('click', this.onDocumentClick, true);
  }

  ngOnDestroy(): void {
    document.removeEventListener('click', this.onDocumentClick, true);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.menuOpen = false;
  }
}
