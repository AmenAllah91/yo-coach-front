import { Directive, ElementRef, Input, OnDestroy, OnInit, Renderer2, effect, inject, untracked } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { TeamModule, TeamSpaceService } from 'app/service/team-space.service';

/**
 * SUB-30: put on a create / edit button. While the coach's account is read-only (subscription EXPIRED, CANCELLED,
 * PENDING), the button is disabled with an explanation. CE refuses these writes anyway (SUB-28), so a button without
 * this directive still ends on the read-only message, never on a technical error.
 *
 * Team of coaches (audit équipe 2026-12-24): `appWriteAction="TRAINING"` (or NUTRITION, TRACKING, CHAT, NOTES, PHOTOS)
 * also disables the button for an assistant whose level for that module is « Lecture », before he fills anything.
 */
@Directive({
  selector: '[appWriteAction]',
  standalone: true,
})
export class WriteActionDirective implements OnInit, OnDestroy {
  private subscription?: Subscription;
  /** Only what this directive disabled is enabled again (the button may have its own [disabled]). */
  private disabledByUs = false;
  private readonly teamSpace = inject(TeamSpaceService);
  /** The module the action writes to; empty = only the subscription rule. */
  @Input('appWriteAction') module: TeamModule | '' = '';
  /** The last answer of the subscription rule. */
  private accountReadOnly = false;
  private ready = false;
  /**
   * Équipe 2026-12-29: rights read again while the page is open (TeamRightsWatchService) disable or enable the button
   * at once (TeamSpaceService.me is a signal).
   */
  private readonly teamWatch = effect(() => {
    this.teamSpace.me();
    this.teamSpace.ownerId();
    untracked(() => {
      if (this.ready) this.apply(this.accountReadOnly, this.teamReadOnly());
    });
  });

  constructor(
    private element: ElementRef<HTMLElement>,
    private renderer: Renderer2,
    private stateService: CoachSubscriptionStateService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    // Unknown state (CE or YoSales unavailable) = not read-only (SUB-24 policy).
    this.ready = true;
    this.subscription = this.stateService.states$.subscribe((state) => {
      this.accountReadOnly = !!state?.readOnly;
      this.apply(this.accountReadOnly, this.teamReadOnly());
    });
    // In a team space the head coach's subscription is never read (states$ may stay silent): the module rule applies now.
    if (this.teamReadOnly()) this.apply(false, true);
    this.stateService.getState().subscribe();
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  /** In a team space, the module is open in « Lecture » only. */
  private teamReadOnly(): boolean {
    return !!this.module && this.teamSpace.isTeamSpace() && !this.teamSpace.canEdit(this.module);
  }

  private apply(accountReadOnly: boolean, teamReadOnly = false): void {
    const el = this.element.nativeElement;
    const readOnly = accountReadOnly || teamReadOnly;
    if (readOnly) {
      if (this.disabledByUs || (el as HTMLButtonElement).disabled) {
        // Already disabled (by us, or by the button's own rule): nothing to take back later.
        return;
      }
      this.renderer.setAttribute(el, 'disabled', '');
      this.renderer.setAttribute(el, 'aria-disabled', 'true');
      this.renderer.setAttribute(el, 'title', this.translate.instant(teamReadOnly ? 'COACH_TEAM_READ_ONLY_HINT' : 'READ_ONLY_ACTION_HINT'));
      this.renderer.addClass(el, 'is-read-only');
      this.disabledByUs = true;
    } else if (this.disabledByUs) {
      this.disabledByUs = false;
      this.renderer.removeAttribute(el, 'disabled');
      this.renderer.removeAttribute(el, 'aria-disabled');
      this.renderer.removeClass(el, 'is-read-only');
    }
  }
}
