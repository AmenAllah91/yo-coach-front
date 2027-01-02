import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { YoFallbackDirective } from 'app/shared/yo-fallback.directive';

let nextId = 0;

/**
 * The one delete window of the site (2026-12-28): a card in the middle of the screen, the same family as
 * app-confirm-dialog, with the « Rouge électrique » button (.yc-btn-danger, src/styles.scss). Every « Supprimer … ? »
 * of the site uses it, so they all look and behave the same.
 *
 * Shown with *ngIf by the page. « Annuler » has the focus (Enter never deletes by mistake); Escape, the backdrop and
 * the cross cancel, except while the delete is being sent (`busy`). Texts are given already translated.
 * Anything particular to a page (a note, a box) goes inside the tag; an extra button goes in `[dialogActions]`.
 */
@Component({
  selector: 'app-delete-dialog',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule, YoFallbackDirective],
  template: `
    <div class="ydd-backdrop" (click)="cancel()">
      <div class="ydd" role="alertdialog" aria-modal="true" [attr.aria-labelledby]="id + '-title'"
           [attr.aria-describedby]="text ? id + '-text' : null" (click)="$event.stopPropagation()">
        <button type="button" class="ydd__close" [attr.aria-label]="'CLOSE' | translate" [disabled]="busy" (click)="cancel()">
          <i-feather name="x"></i-feather>
        </button>

        <span class="ydd__icon" aria-hidden="true"><i-feather [name]="icon"></i-feather></span>

        <h3 class="ydd__title" [id]="id + '-title'">{{ title }}</h3>

        <!-- What goes, as the list shows it (picture, name, details): the coach sees exactly what is deleted. -->
        <div class="ydd__item" *ngIf="itemName">
          <span class="ydd__thumb" *ngIf="itemImage !== undefined">
            <img *ngIf="itemImage; else noPicture" appYoFallback [src]="itemImage" alt="">
            <ng-template #noPicture><span class="yo-ph"><img class="yo-ph__logo" src="assets/logo/yocoach-yo-thumb.png" alt="" aria-hidden="true" /></span></ng-template>
          </span>
          <span class="ydd__info">
            <span class="ydd__name">{{ itemName }}</span>
            <span class="ydd__meta" *ngIf="itemMeta">{{ itemMeta }}</span>
          </span>
        </div>

        <p class="ydd__text" [id]="id + '-text'" *ngIf="text">{{ text }}</p>
        <p class="ydd__warning" *ngIf="warning"><i-feather name="alert-triangle"></i-feather><span>{{ warning }}</span></p>

        <ng-content></ng-content>

        <!-- A refused delete is said here: the window stays open, the coach can try again or cancel. -->
        <p class="ydd__error" *ngIf="error" role="alert">{{ error }}</p>

        <div class="ydd__actions">
          <button #cancelButton type="button" class="ydd__btn ydd__btn--ghost" [disabled]="busy" (click)="cancel()">
            {{ cancelLabel || ('CANCEL' | translate) }}
          </button>
          <ng-content select="[dialogActions]"></ng-content>
          <button *ngIf="!hideConfirm" type="button" class="ydd__btn yc-btn-danger" [disabled]="busy || confirmDisabled"
                  [attr.aria-busy]="busy" (click)="confirm()">
            <span class="ydd__spinner" *ngIf="busy" aria-hidden="true"></span>
            {{ busy ? (busyLabel || ('DELETING' | translate)) : (confirmLabel || ('DELETE' | translate)) }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .ydd-backdrop { position: fixed; inset: 0; z-index: 41000; display: grid; place-items: center; padding: 16px; background: rgba(4, 11, 22, 0.55); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); animation: ydd-fade .16s ease-out; }
    .ydd { position: relative; width: min(420px, 100%); max-height: calc(100vh - 32px); overflow-y: auto; display: grid; gap: 12px; padding: 24px; border-radius: 18px; background: light-dark(#fff, #121e32); box-shadow: 0 24px 64px rgba(4, 11, 22, 0.35), 0 0 0 1px light-dark(rgba(15, 23, 42, 0.06), rgba(120, 190, 255, 0.12)); color: light-dark(#0f172a, #e8ecf6); text-align: start; animation: ydd-in .2s cubic-bezier(.2, .9, .3, 1.2); }
    .ydd__close { position: absolute; top: 14px; inset-inline-end: 14px; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 9px; background: transparent; color: light-dark(#64748b, #a7abb4); cursor: pointer; }
    .ydd__close i-feather, .ydd__close ::ng-deep svg { width: 18px; height: 18px; }
    .ydd__close:hover:not(:disabled) { background: light-dark(#f1f5f9, #1a2940); color: light-dark(#0f172a, #e8ecf6); }
    .ydd__close:disabled { opacity: .4; cursor: default; }
    .ydd__icon { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 13px; background: light-dark(#ffe4e8, #3d1a22); color: light-dark(#e11d48, #ff6b81); box-shadow: inset 0 0 0 1px light-dark(rgba(225, 29, 72, .14), rgba(255, 107, 129, .22)); }
    .ydd__icon i-feather, .ydd__icon ::ng-deep svg { width: 21px; height: 21px; }
    .ydd__title { margin: 4px 0 0; padding-inline-end: 28px; font-size: 18px; font-weight: 650; letter-spacing: -0.01em; line-height: 1.3; }
    .ydd__item { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 10px; border: 1px solid light-dark(#e2e8f0, #24344c); border-radius: 12px; background: light-dark(#f8fafc, #0e1828); }
    .ydd__thumb { flex: 0 0 44px; width: 44px; height: 44px; overflow: hidden; border-radius: 10px; background: light-dark(#eef2f6, #18253c); }
    .ydd__thumb > img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .ydd__info { display: grid; gap: 2px; min-width: 0; }
    .ydd__name { overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .ydd__meta { overflow: hidden; color: light-dark(#64748b, #a7abb4); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
    .ydd__text { margin: 0; color: light-dark(#475569, #bfc5ce); font-size: 14px; line-height: 1.5; white-space: pre-line; }
    .ydd__warning { display: flex; gap: 8px; margin: 0; padding: 10px 12px; border-radius: 10px; background: light-dark(#fff1f2, #3d1a22); color: light-dark(#9f1239, #ff9aa9); font-size: 13px; line-height: 1.45; }
    .ydd__warning i-feather, .ydd__warning ::ng-deep svg { flex: 0 0 auto; width: 16px; height: 16px; margin-top: 1px; }
    .ydd__error { margin: 0; padding: 10px 12px; border-radius: 10px; background: light-dark(#fff1f2, #3d1a22); color: light-dark(#be123c, #ff8a9a); font-size: 13px; font-weight: 500; }
    .ydd__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 6px; }
    .ydd__btn, .ydd__actions ::ng-deep [dialogActions] { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 42px; padding: 0 20px; border-radius: 11px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
    .ydd__btn:disabled { cursor: not-allowed; }
    .ydd__btn:focus-visible { outline: 2px solid light-dark(#0f172a, #e8ecf6); outline-offset: 2px; }
    .ydd__btn--ghost, .ydd__actions ::ng-deep [dialogActions].ydd-ghost { border: 1px solid light-dark(#e2e8f0, #24344c); background: light-dark(#fff, #121e32); color: light-dark(#0f172a, #e8ecf6); }
    .ydd__btn--ghost:hover:not(:disabled) { background: light-dark(#f8fafc, #1a2940); }
    .ydd__btn--ghost:disabled { opacity: .5; }
    .ydd__spinner { width: 14px; height: 14px; border: 2px solid rgba(255, 255, 255, .4); border-top-color: #fff; border-radius: 50%; animation: ydd-spin .7s linear infinite; }
    @media (max-width: 480px) {
      .ydd__actions { flex-direction: column-reverse; }
      .ydd__btn, .ydd__actions ::ng-deep [dialogActions] { width: 100%; }
    }
    @keyframes ydd-fade { from { opacity: 0; } }
    @keyframes ydd-in { from { opacity: 0; transform: translateY(8px) scale(.97); } }
    @keyframes ydd-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .ydd-backdrop, .ydd { animation: none; } }
  `],
})
export class DeleteDialogComponent implements AfterViewInit {
  @Input() title = '';
  @Input() text = '';
  /** A box in red under the text: what is lost (account, public photo). */
  @Input() warning = '';
  /** Why the delete was refused (already translated). */
  @Input() error = '';
  @Input() icon = 'trash-2';
  /** What goes, shown in a small box: its name, details under it, and its picture. */
  @Input() itemName = '';
  @Input() itemMeta = '';
  /** undefined: no picture box; '' or null: the pale « yo »; a link: the picture. */
  @Input() itemImage: string | null | undefined = undefined;
  /** « Supprimer » and « Suppression… » by default. */
  @Input() confirmLabel = '';
  @Input() busyLabel = '';
  /** « Annuler » by default. */
  @Input() cancelLabel = '';
  /** The delete is being sent: buttons, cross, Escape and backdrop wait. */
  @Input() busy = false;
  @Input() confirmDisabled = false;
  /** No red button (a window that only explains, or whose action is in `[dialogActions]`). */
  @Input() hideConfirm = false;
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  readonly id = `ydd-${++nextId}`;
  @ViewChild('cancelButton') private cancelButton?: ElementRef<HTMLButtonElement>;

  ngAfterViewInit(): void {
    // « Annuler » has the focus, as in the site's other questions: Enter never deletes by mistake.
    setTimeout(() => this.cancelButton?.nativeElement.focus());
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    // The window under this one (an editor, a panel) stays open.
    event.stopImmediatePropagation();
    this.cancel();
  }

  cancel(): void {
    if (!this.busy) this.cancelled.emit();
  }

  confirm(): void {
    if (!this.busy && !this.confirmDisabled && !this.hideConfirm) this.confirmed.emit();
  }
}
