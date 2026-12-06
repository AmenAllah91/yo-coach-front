import { Component, EventEmitter, HostListener, Input, OnChanges, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { DocumentService } from 'app/service/document.service';
import { AnswerPhoto } from '../../../models/forms.model';
import { CHECKIN_POSES, poseKey, signedPhotoUrl } from './checkin-photos.component';

interface PosePair {
  pose: string;
  before$: Observable<string> | null;
  now$: Observable<string> | null;
}

/**
 * This week's check-in photos beside the previous check-in's (2026-12-03), one row per pose (face, profile, back).
 * A pose missing on one side shows a dash.
 */
@Component({
  selector: 'app-checkin-photos-compare',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="ckc" role="dialog" aria-modal="true" [attr.aria-label]="'CHK_COMPARE_TITLE' | translate" (click)="closed.emit()">
      <section class="ckc__panel" (click)="$event.stopPropagation()">
        <header class="ckc__head">
          <h3>{{ 'CHK_COMPARE_TITLE' | translate }}</h3>
          <button type="button" class="ckc__close" (click)="closed.emit()" [attr.aria-label]="'CLOSE' | translate">✕</button>
        </header>
        <div class="ckc__cols">
          <span>{{ beforeLabel }}</span>
          <span>{{ nowLabel }}</span>
        </div>
        <div class="ckc__row" *ngFor="let pair of pairs">
          <div class="ckc__pose">{{ poseKey(pair.pose) | translate }}</div>
          <div class="ckc__pair">
            <ng-container *ngTemplateOutlet="side; context: { $implicit: pair.before$ }"></ng-container>
            <ng-container *ngTemplateOutlet="side; context: { $implicit: pair.now$ }"></ng-container>
          </div>
        </div>
      </section>
    </div>
    <ng-template #side let-url$>
      <span class="ckc__img">
        <ng-container *ngIf="url$; else none">
          <img *ngIf="(url$ | async) as url; else wait" [src]="url" alt="" />
        </ng-container>
        <ng-template #wait><span class="ckc__wait"></span></ng-template>
        <ng-template #none><span class="ckc__none">—</span></ng-template>
      </span>
    </ng-template>
  `,
  styles: [`
    .ckc { position: fixed; inset: 0; z-index: 2100; display: grid; place-items: center; padding: 18px; background: rgba(10, 12, 16, .72); }
    .ckc__panel { width: min(640px, 100%); max-height: calc(100vh - 36px); overflow-y: auto; padding: 18px; border-radius: 14px; background: light-dark(#fff, #1d2125); }
    .ckc__head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .ckc__head h3 { margin: 0; color: light-dark(#111827, #e8ecf6); font-size: 17px; font-weight: 800; }
    .ckc__close { width: 34px; height: 34px; border: 0; border-radius: 50%; background: light-dark(#f3f4f6, #2a2f34); color: light-dark(#4b5563, #c9ced6); cursor: pointer; }
    .ckc__cols, .ckc__pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .ckc__cols { position: sticky; top: -18px; z-index: 1; margin: 0 -18px 6px; padding: 8px 18px; background: light-dark(#fff, #1d2125); color: light-dark(#6b7280, #a7abb4); font-size: 12px; font-weight: 700; text-align: center; }
    .ckc__row { margin-top: 12px; }
    .ckc__pose { margin-bottom: 6px; color: light-dark(#374151, #d6dae1); font-size: 13px; font-weight: 700; }
    .ckc__img { display: grid; place-items: center; aspect-ratio: 3 / 4; overflow: hidden; border-radius: 10px; background: light-dark(#f3f4f6, #22272b); }
    .ckc__img img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .ckc__none { color: light-dark(#9ca3af, #6b7178); font-size: 20px; }
    .ckc__wait { width: 100%; height: 100%; background: linear-gradient(90deg, transparent, light-dark(rgba(255,255,255,.7), rgba(255,255,255,.06)), transparent); background-size: 200% 100%; animation: ckcWait 1.2s infinite; }
    @keyframes ckcWait { from { background-position: 200% 0; } to { background-position: -200% 0; } }
  `],
})
export class CheckinPhotosCompareComponent implements OnChanges {
  private documents = inject(DocumentService);

  @Input() before: AnswerPhoto[] | null | undefined = [];
  @Input() now: AnswerPhoto[] | null | undefined = [];
  @Input() beforeLabel = '';
  @Input() nowLabel = '';
  @Output() closed = new EventEmitter<void>();

  pairs: PosePair[] = [];
  readonly poseKey = poseKey;

  ngOnChanges(): void {
    const link = (photos: AnswerPhoto[] | null | undefined, pose: string): Observable<string> | null => {
      const photo = (photos ?? []).find(p => (p.pose || '').toUpperCase() === pose && !!p.imageUrl);
      return photo ? signedPhotoUrl(this.documents, photo.imageUrl) : null;
    };
    const known = (p: AnswerPhoto) => (CHECKIN_POSES as readonly string[]).includes((p.pose || '').toUpperCase());
    this.pairs = CHECKIN_POSES
      .map(pose => ({ pose: pose as string, before$: link(this.before, pose), now$: link(this.now, pose) }))
      .filter(pair => pair.before$ || pair.now$);
    // Pictures without a known pose (older ones) are paired in their order.
    const otherBefore = (this.before ?? []).filter(p => !known(p) && !!p.imageUrl);
    const otherNow = (this.now ?? []).filter(p => !known(p) && !!p.imageUrl);
    for (let i = 0; i < Math.max(otherBefore.length, otherNow.length); i++) {
      this.pairs.push({
        pose: '',
        before$: otherBefore[i] ? signedPhotoUrl(this.documents, otherBefore[i].imageUrl) : null,
        now$: otherNow[i] ? signedPhotoUrl(this.documents, otherNow[i].imageUrl) : null,
      });
    }
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.closed.emit();
  }
}
