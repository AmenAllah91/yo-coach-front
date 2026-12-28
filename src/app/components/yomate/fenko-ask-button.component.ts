import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { YoMateService } from 'app/service/yomate.service';

/**
 * 2026-12-29 (lot rapide): « Demander à Fenko » on the pages where the coach works (Branding, contact form). The chat
 * opens with the request already written in its box; nothing is sent (nor paid) before the coach sends it. Shown like
 * the chat: the account's owner only (not in a team's space), while YoCoach has Fenko on.
 */
@Component({
  selector: 'app-fenko-ask-button',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <button *ngIf="shown" type="button" class="fenko-ask" (click)="ask()" [attr.aria-label]="label | translate">
      <img src="assets/images/yomate/fennec-head.webp" alt="" aria-hidden="true" />
      <span>{{ label | translate }}</span>
    </button>
  `,
  styles: [`
    :host { display: contents; }
    .fenko-ask {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 40px;
      margin-inline-start: auto;
      align-self: center;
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
    @media (max-width: 800px) { .fenko-ask span { display: none; } .fenko-ask { padding: 0 8px; } }
  `],
})
export class FenkoAskButtonComponent {
  /** The words of the button (a translation key). */
  @Input({ required: true }) label!: string;
  /** What is written for the coach in Fenko's box (a translation key). */
  @Input({ required: true }) request!: string;

  private readonly yomate = inject(YoMateService);
  private readonly featureSwitches = inject(FeatureSwitchService);
  private readonly teamSpace = inject(TeamSpaceService);
  private readonly translate = inject(TranslateService);

  get shown(): boolean {
    return !this.teamSpace.isTeamSpace() && this.featureSwitches.isOn('ai.yomate') && this.yomate.available();
  }

  ask(): void {
    this.yomate.openChat(this.translate.instant(this.request));
  }
}
