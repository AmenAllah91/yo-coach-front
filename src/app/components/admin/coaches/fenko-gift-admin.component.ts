import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, ElementRef, Input, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { environment } from '@env/environment';
import { ToastService } from 'app/service/toast.service';

export interface FenkoGiftAdmin {
  id: string;
  credits: number;
  note: string | null;
  givenBy: string | null;
  givenAt: string;
  /** When the coach saw the celebration; null: not yet. */
  seenAt: string | null;
}

export interface FenkoCoachGifts {
  /** The coach's credits without date left (bought and offered). */
  extraCredits: number;
  gifts: FenkoGiftAdmin[];
}

/**
 * Admin, a coach's page (2026-12-27, the user: « offrir des crédits à un coach »): « Offrir des crédits Fenko ». The
 * credits never expire; the coach sees a celebration the next time they open YoCoach.
 */
@Component({
  selector: 'app-fenko-gift-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule],
  template: `
    <button type="button" class="gift-btn" (click)="open()"><i-feather name="gift"></i-feather>{{ 'FENKO_GIFT.BUTTON' | translate }}</button>

    <dialog #dialog class="gift-dialog" aria-labelledby="fenko-gift-title" (cancel)="$event.preventDefault(); close()">
      <h2 id="fenko-gift-title">{{ 'FENKO_GIFT.TITLE' | translate: { name: coachName } }}</h2>
      <p class="hint">{{ 'FENKO_GIFT.HINT' | translate }}</p>
      <p class="hint" *ngIf="data">{{ 'FENKO_GIFT.EXTRA_NOW' | translate: { count: data.extraCredits } }}</p>

      <div class="quick" role="group" [attr.aria-label]="'FENKO_GIFT.CREDITS' | translate">
        <button type="button" *ngFor="let n of quick" [class.active]="credits === n" (click)="credits = n" [disabled]="busy">{{ n }}</button>
      </div>
      <label for="fenko-gift-credits">{{ 'FENKO_GIFT.CREDITS' | translate }}</label>
      <input id="fenko-gift-credits" type="number" min="1" [max]="max" step="1" [(ngModel)]="credits" [disabled]="busy" />

      <label for="fenko-gift-note">{{ 'FENKO_GIFT.NOTE' | translate }}</label>
      <textarea id="fenko-gift-note" rows="3" [maxlength]="noteMax" [(ngModel)]="note" [disabled]="busy"
                [placeholder]="'FENKO_GIFT.NOTE_PLACEHOLDER' | translate"></textarea>
      <small class="hint">{{ 'FENKO_GIFT.NOTE_HINT' | translate }}</small>

      <p *ngIf="error" role="alert" class="error">{{ error | translate }}</p>

      <div class="actions">
        <button type="button" class="gift-btn" (click)="close()" [disabled]="busy">{{ 'CANCEL' | translate }}</button>
        <button type="button" class="gift-btn confirm" (click)="give()" [disabled]="busy || !valid">
          {{ (busy ? 'FENKO_GIFT.SENDING' : 'FENKO_GIFT.CONFIRM') | translate: { count: credits } }}
        </button>
      </div>

      <section class="past" *ngIf="data?.gifts?.length">
        <h3>{{ 'FENKO_GIFT.PAST' | translate }}</h3>
        <ul>
          <li *ngFor="let g of data!.gifts" class="past-gift">
            <strong>+{{ g.credits }}</strong> · {{ g.givenAt | date: 'dd/MM/yyyy HH:mm' }}
            <span *ngIf="g.givenBy"> · {{ g.givenBy }}</span>
            <span class="seen">· {{ (g.seenAt ? 'FENKO_GIFT.SEEN' : 'FENKO_GIFT.NOT_SEEN') | translate }}</span>
            <em *ngIf="g.note">« {{ g.note }} »</em>
          </li>
        </ul>
      </section>
    </dialog>
  `,
  styles: [`
    :host { display: contents; }
    .gift-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 36px; padding: 9px 12px;
      border: 1px solid light-dark(#d9e2ec, #233759); border-radius: 6px; background: light-dark(white, #121e32);
      color: light-dark(#334155, #d1d7e0); font-size: 12px; white-space: nowrap; cursor: pointer; }
    .gift-btn i-feather { width: 14px; height: 14px; }
    .gift-btn:hover:not(:disabled) { background: light-dark(#f1f5f9, #0c1526); }
    .gift-btn:disabled { opacity: .45; cursor: default; }
    .gift-btn.confirm { background: #18aae8; border-color: #18aae8; color: #fff; font-weight: 600; }
    .gift-btn.confirm:hover:not(:disabled) { background: #0f97d1; }
    .gift-dialog { width: min(520px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow-y: auto; box-sizing: border-box;
      padding: 26px; border: 1px solid light-dark(#e2e8f0, #24344c); border-radius: 14px; color: light-dark(#020c20, #e9eff9);
      background: light-dark(#fff, #0c1526); box-shadow: 0 20px 60px #0f172a26; }
    .gift-dialog::backdrop { background: #0f172a66; }
    h2 { font-size: 20px; margin: 0 0 10px; }
    h3 { font-size: 14px; margin: 22px 0 8px; }
    .hint { font-size: 13px; color: light-dark(#64748b, #a5abb4); margin: 0 0 8px; display: block; }
    label { display: block; font-size: 12px; color: light-dark(#64748b, #a5abb4); margin: 14px 0 6px; }
    input, textarea { width: 100%; box-sizing: border-box; border: 1px solid light-dark(#dce5ef, #333a42); border-radius: 8px;
      background: light-dark(white, #121e32); padding: 10px 12px; font-size: 14px; color: inherit; font-family: inherit; }
    .quick { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .quick button { min-width: 64px; padding: 8px 12px; border-radius: 999px; border: 1px solid light-dark(#d9e2ec, #233759);
      background: light-dark(#fff, #121e32); color: inherit; font-weight: 600; cursor: pointer; }
    .quick button.active { background: #18aae8; border-color: #18aae8; color: #fff; }
    .error { color: #c2410c; font-size: 13px; }
    .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; flex-wrap: wrap; }
    .past ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; font-size: 13px; }
    .past em { display: block; color: light-dark(#64748b, #a5abb4); }
    .seen { color: light-dark(#64748b, #a5abb4); }
  `],
})
export class FenkoGiftAdminComponent {
  private http = inject(HttpClient);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);
  private readonly url = `${environment.baseApiUrl}/api/admin/yomate-gifts`;

  @Input({ required: true }) coachId!: string;
  @Input() coachName = '';
  @ViewChild('dialog', { static: true }) dialog!: ElementRef<HTMLDialogElement>;

  readonly quick = [50, 100, 200, 500];
  readonly max = 10000;
  readonly noteMax = 280;
  credits: number | null = 100;
  note = '';
  busy = false;
  error: string | null = null;
  data: FenkoCoachGifts | null = null;

  get valid(): boolean {
    const n = Number(this.credits);
    return Number.isInteger(n) && n >= 1 && n <= this.max && this.note.length <= this.noteMax;
  }

  open(): void {
    this.credits = 100;
    this.note = '';
    this.error = null;
    this.dialog.nativeElement.showModal?.();
    this.http.get<FenkoCoachGifts>(this.url, { params: new HttpParams().set('coachId', this.coachId) })
      .subscribe({ next: (d) => (this.data = d), error: () => (this.data = null) });
  }

  close(): void {
    if (this.busy) return;
    this.dialog.nativeElement.close?.();
  }

  give(): void {
    if (!this.valid || this.busy) return;
    const credits = Number(this.credits);
    this.busy = true;
    this.error = null;
    this.http.post<FenkoCoachGifts>(this.url, { coachId: this.coachId, credits, note: this.note.trim() || null }).subscribe({
      next: (d) => {
        this.busy = false;
        this.data = d;
        this.dialog.nativeElement.close?.();
        this.toast.success(this.translate.instant('FENKO_GIFT.DONE', { count: credits, name: this.coachName }));
      },
      error: () => {
        this.busy = false;
        this.error = 'FENKO_GIFT.ERROR';
      },
    });
  }
}
