import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subscription } from 'rxjs';
import { ConfirmDialogService, ConfirmRequest } from './confirm-dialog.service';

/**
 * The window of ConfirmDialogService, placed once in the main layout. Same look as « Retirer » a client program (P10);
 * « Annuler » has the focus, so that Enter never confirms by mistake.
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule],
  template: `
    <div class="cd-backdrop" *ngIf="request as r" (click)="answer(false)">
      <div class="cd" [class.cd--primary]="r.tone === 'primary'" role="alertdialog" aria-modal="true" aria-labelledby="cd-title" aria-describedby="cd-text" (click)="$event.stopPropagation()">
        <span class="cd-icon" aria-hidden="true"><i-feather [name]="r.icon || 'alert-triangle'"></i-feather></span>
        <h3 class="cd-title" id="cd-title">{{ r.title | translate: r.params }}</h3>
        <p class="cd-text" id="cd-text">{{ r.text | translate: r.params }}</p>
        <input *ngIf="r.input as field" #textInput class="cd-input" type="text" [value]="field.value"
               aria-labelledby="cd-title" (input)="field.value = textInput.value"
               (keydown.enter)="field.value.trim() && answer(true)">
        <label *ngIf="r.check as box" class="cd-check">
          <input type="checkbox" [checked]="box.value" (change)="box.value = $any($event.target).checked">
          <span>{{ box.label | translate: r.params }}</span>
        </label>
        <div class="cd-actions">
          <button #cancelButton type="button" class="cd-btn cd-btn--ghost" (click)="answer(false)">{{ (r.cancel || 'CANCEL') | translate }}</button>
          <button type="button" class="cd-btn" [class.cd-btn--danger]="r.tone !== 'primary'" [class.cd-btn--primary]="r.tone === 'primary'"
                  [disabled]="!!r.input && !r.input.value.trim()" (click)="answer(true)">{{ r.confirm | translate: r.params }}</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    /* The look of the site's delete window (app-delete-dialog, 2026-12-28): every question of the site looks the same. */
    .cd-backdrop { position: fixed; inset: 0; z-index: 42000; display: grid; place-items: center; padding: 16px; background: rgba(4, 11, 22, 0.55); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); animation: cd-fade .16s ease-out; }
    .cd { width: min(420px, 100%); display: grid; gap: 12px; padding: 24px; border-radius: 18px; background: light-dark(#fff, #121e32); box-shadow: 0 24px 64px rgba(4, 11, 22, 0.35), 0 0 0 1px light-dark(rgba(15, 23, 42, 0.06), rgba(120, 190, 255, 0.12)); color: light-dark(#0f172a, #e8ecf6); animation: cd-in .2s cubic-bezier(.2, .9, .3, 1.2); }
    @keyframes cd-fade { from { opacity: 0; } }
    @keyframes cd-in { from { opacity: 0; transform: translateY(8px) scale(.97); } }
    @media (prefers-reduced-motion: reduce) { .cd-backdrop, .cd { animation: none; } }
    .cd-icon { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 13px; background: light-dark(#ffe4e8, #3d1a22); color: light-dark(#e11d48, #ff6b81); box-shadow: inset 0 0 0 1px light-dark(rgba(225, 29, 72, .14), rgba(255, 107, 129, .22)); }
    .cd-icon ::ng-deep svg { width: 21px; height: 21px; }
    .cd-title { margin: 4px 0 0; font-size: 18px; font-weight: 650; letter-spacing: -0.01em; line-height: 1.3; }
    .cd-text { margin: 0; font-size: 14px; line-height: 1.5; color: light-dark(#475569, #bfc5ce); }
    .cd-text:empty { display: none; }
    .cd-input { min-height: 42px; padding: 0 12px; border: 1px solid light-dark(#cbd5e1, #24344c); border-radius: 10px; background: light-dark(#fff, #0e1626); color: inherit; font: inherit; font-size: 15px; }
    .cd-input:focus-visible { outline: 2px solid light-dark(#0f172a, #e8ecf6); outline-offset: 1px; }
    .cd-check { display: flex; align-items: flex-start; gap: 10px; padding: 12px; border: 1px solid light-dark(#e2e8f0, #24344c); border-radius: 12px; font-size: 14px; line-height: 1.4; cursor: pointer; }
    .cd-check input { flex: 0 0 auto; width: 18px; height: 18px; margin: 1px 0 0; accent-color: #18abe9; cursor: pointer; }
    .cd-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .cd-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 6px; }
    @media (max-width: 480px) { .cd-actions { flex-direction: column-reverse; } .cd-actions .cd-btn { width: 100%; } }
    .cd-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 42px; padding: 0 20px; border-radius: 11px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
    .cd-btn--ghost { border: 1px solid light-dark(#e2e8f0, #24344c); background: light-dark(#fff, #121e32); color: light-dark(#0f172a, #e8ecf6); }
    /* Red button « Rouge électrique » (2026-12-28), the same as the exercise delete window: --yc-btn-danger* in src/styles.scss. */
    .cd-btn--danger { border: 0; background: var(--yc-btn-danger); color: #fff; text-shadow: 0 1px 1px rgba(120, 0, 20, 0.35); box-shadow: var(--yc-btn-danger-shadow); transition: box-shadow .18s ease, background .18s ease; }
    .cd-btn--danger:hover:not(:disabled), .cd-btn--danger:focus-visible { background: var(--yc-btn-danger-hover); box-shadow: var(--yc-btn-danger-shadow-hover); }
    .cd-btn--danger:active:not(:disabled) { box-shadow: var(--yc-btn-danger-shadow-active); }
    .cd-btn--primary { border: 1px solid light-dark(#0f172a, #e8ecf6); background: light-dark(#0f172a, #e8ecf6); color: light-dark(#fff, #0f172a); }
    /* Main buttons: « Nuit lumineuse » (2026-12-25), the night of the side menu with the logo's blue light, the same on every page. The colors are in one place: --yc-btn-night* in src/styles.scss. */ .cd-btn--primary { background: var(--yc-btn-night) !important; border-color: transparent !important; color: #fff !important; box-shadow: var(--yc-btn-night-shadow) !important; } .cd-btn--primary:hover:not(:disabled), .cd-btn--primary:focus-visible { background: var(--yc-btn-night-hover) !important; border-color: transparent !important; color: #fff !important; box-shadow: var(--yc-btn-night-shadow-hover) !important; } .cd-btn--primary:focus-visible { outline: 2px solid #5cc6ff !important; outline-offset: 2px; } .cd-btn--primary:active:not(:disabled) { box-shadow: var(--yc-btn-night-shadow-active) !important; } .cd-btn--primary:disabled { opacity: .55 !important; box-shadow: none !important; cursor: not-allowed !important; }
    .cd--primary .cd-icon { background: light-dark(#e2e8f0, #1d2d4a); color: light-dark(#0f172a, #e8ecf6); box-shadow: none; }
    .cd-btn:focus-visible { outline: 2px solid light-dark(#0f172a, #e8ecf6); outline-offset: 2px; }
  `],
})
export class ConfirmDialogComponent implements OnInit, OnDestroy {
  request: ConfirmRequest | null = null;
  @ViewChild('cancelButton') private cancelButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('textInput') private textInput?: ElementRef<HTMLInputElement>;
  private subscription?: Subscription;

  constructor(private dialog: ConfirmDialogService) {}

  ngOnInit(): void {
    this.subscription = this.dialog.request$.subscribe((request) => {
      this.request = request;
      // A name to type: the field has the focus, its text selected; else « Annuler » (Enter never confirms by mistake).
      if (request) setTimeout(() => {
        const field = request.input ? this.textInput?.nativeElement : undefined;
        if (field) { field.focus(); field.select(); } else this.cancelButton?.nativeElement.focus();
      });
    });
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    this.dialog.answer(false);
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.request) return;
    // The window under the question (an editor, a modal) stays open.
    event.stopImmediatePropagation();
    this.answer(false);
  }

  answer(confirmed: boolean): void {
    this.dialog.answer(confirmed);
  }
}
