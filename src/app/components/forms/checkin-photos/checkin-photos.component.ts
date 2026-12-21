import { Component, HostListener, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, catchError, defer, map, of, shareReplay, switchMap } from 'rxjs';
import { DocumentService } from 'app/service/document.service';
import { AnswerPhoto } from '../../../models/forms.model';
import { PROGRESS_PICTURES_DIRECTORY, pictureFileName } from '../../progress-pictures-module/progress-pictures/client-pictures-loader';

/** The three pictures a check-in asks for, in this order (same poses as the progress pictures). */
export const CHECKIN_POSES = ['FRONT', 'SIDE', 'BACK'] as const;
export type CheckinPose = typeof CHECKIN_POSES[number];

export function poseKey(pose: string | null | undefined): string {
  switch ((pose || '').toUpperCase()) {
    case 'FRONT': return 'CHECKIN_POSE_FRONT';
    case 'SIDE': return 'CHECKIN_POSE_SIDE';
    case 'BACK': return 'CHECKIN_POSE_BACK';
    default: return 'CHECKIN_PHOTO';
  }
}

/** Signed links already asked (valid a few hours): read again after 10 minutes. */
const SIGNED = new Map<string, { at: number; url$: Observable<string> }>();
/** The signed links of a client's whole picture folder, listed once per client for 10 minutes. */
const FOLDERS = new Map<string, { at: number; urls$: Observable<string[]> }>();
const FRESH_MS = 10 * 60_000;

/** The client of a stored picture: client-progress-pictures/<clientId>/<file> (an object path or a full link). */
function pictureClientId(stored: string): string | null {
  const parts = stored.split('?')[0].split('/').map(part => { try { return decodeURIComponent(part); } catch { return part; } });
  const at = parts.indexOf(PROGRESS_PICTURES_DIRECTORY);
  return at >= 0 && parts[at + 1] && at + 2 < parts.length ? parts[at + 1] : null;
}

function folderLinks(documents: DocumentService, clientId: string): Observable<string[]> {
  const known = FOLDERS.get(clientId);
  if (known && Date.now() - known.at < FRESH_MS) return known.urls$;
  const urls$ = documents.getFilesInFolder(`${PROGRESS_PICTURES_DIRECTORY}/${clientId}`, true).pipe(
    map(urls => urls ?? []),
    catchError(() => of([] as string[])),
    shareReplay(1),
  );
  FOLDERS.set(clientId, { at: Date.now(), urls$ });
  return urls$;
}

/**
 * A viewable link for a stored picture, the way the Photos tab gets it (client-pictures-loader): the client's folder
 * is listed with signed links and matched by file name. Only when the listing fails or misses the file is the path
 * signed alone (an older full link signed again). Empty when it cannot be read.
 */
export function signedPhotoUrl(documents: DocumentService, stored: string | null | undefined): Observable<string> {
  if (!stored) return of('');
  if (stored.startsWith('blob:') || stored.startsWith('data:')) return of(stored);
  const known = SIGNED.get(stored);
  if (known && Date.now() - known.at < FRESH_MS) return known.url$;
  // Asked only when the listing cannot give the link.
  const alone$ = defer(() => stored.startsWith('http')
    ? documents.refreshStoredFileUrl(stored)
    : documents.simpleGenerateFileUrl(stored, true)).pipe(
    map(url => String(url || '').trim()),
    catchError(() => of(stored.startsWith('http') ? stored : '')),
  );
  const clientId = pictureClientId(stored);
  const name = pictureFileName(stored);
  const url$ = (clientId && name
    ? folderLinks(documents, clientId).pipe(
        switchMap(urls => {
          const found = urls.find(url => pictureFileName(url) === name);
          return found ? of(found) : alone$;
        }),
      )
    : alone$).pipe(shareReplay(1));
  SIGNED.set(stored, { at: Date.now(), url$ });
  return url$;
}

/** The pictures of a PHOTO answer (2026-12-03): small thumbnails with their pose; a click shows one large. */
@Component({
  selector: 'app-checkin-photos',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="ckp" [class.ckp--compact]="compact">
      <button *ngFor="let photo of shown; trackBy: trackPhoto" type="button" class="ckp__item"
              [attr.aria-label]="poseKey(photo.pose) | translate" (click)="open(photo)">
        <span class="ckp__img">
          <img *ngIf="(photo.url$ | async) as url; else loadingTpl" [src]="url" [alt]="poseKey(photo.pose) | translate" loading="lazy" />
          <ng-template #loadingTpl><span class="ckp__wait"></span></ng-template>
        </span>
        <span class="ckp__pose">{{ poseKey(photo.pose) | translate }}</span>
      </button>
    </div>
    <div *ngIf="enlarged" class="ckp-zoom" role="dialog" aria-modal="true" (click)="enlarged = null">
      <img *ngIf="(enlarged.url$ | async) as url" [src]="url" [alt]="poseKey(enlarged.pose) | translate" />
      <span class="ckp-zoom__pose">{{ poseKey(enlarged.pose) | translate }}</span>
      <button type="button" class="ckp-zoom__close" [attr.aria-label]="'CLOSE' | translate">✕</button>
    </div>
  `,
  styles: [`
    .ckp { display: flex; flex-wrap: wrap; gap: 10px; }
    .ckp__item { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 0; border: 0; background: none; cursor: zoom-in; }
    .ckp__img { display: block; width: 92px; height: 122px; overflow: hidden; border-radius: 10px; border: 1px solid light-dark(#e5e7eb, #34393f); background: light-dark(#f3f4f6, #22272b); }
    .ckp--compact .ckp__img { width: 64px; height: 84px; border-radius: 8px; }
    .ckp__img img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .ckp__wait { display: block; width: 100%; height: 100%; background: linear-gradient(90deg, transparent, light-dark(rgba(255,255,255,.7), rgba(255,255,255,.06)), transparent); background-size: 200% 100%; animation: ckpWait 1.2s infinite; }
    .ckp__pose { color: light-dark(#6b7280, #a7abb4); font-size: 12px; font-weight: 600; }
    .ckp-zoom { position: fixed; inset: 0; z-index: 2000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; background: rgba(10, 12, 16, .86); cursor: zoom-out; }
    .ckp-zoom img { max-width: min(92vw, 720px); max-height: 82vh; border-radius: 12px; object-fit: contain; }
    .ckp-zoom__pose { color: #fff; font-size: 14px; font-weight: 600; }
    .ckp-zoom__close { position: absolute; top: 14px; inset-inline-end: 16px; width: 38px; height: 38px; border: 0; border-radius: 50%; background: rgba(255,255,255,.14); color: #fff; font-size: 18px; cursor: pointer; }
    @keyframes ckpWait { from { background-position: 200% 0; } to { background-position: -200% 0; } }
  `],
})
export class CheckinPhotosComponent implements OnChanges {
  private documents = inject(DocumentService);

  @Input() photos: AnswerPhoto[] | null | undefined = [];
  @Input() compact = false;

  shown: Array<AnswerPhoto & { url$: Observable<string> }> = [];
  enlarged: (AnswerPhoto & { url$: Observable<string> }) | null = null;
  readonly poseKey = poseKey;

  ngOnChanges(): void {
    const order = (pose?: string | null) => {
      const i = CHECKIN_POSES.indexOf((pose || '').toUpperCase() as CheckinPose);
      return i < 0 ? CHECKIN_POSES.length : i;
    };
    this.shown = [...(this.photos ?? [])]
      .filter(photo => !!photo?.imageUrl)
      .sort((a, b) => order(a.pose) - order(b.pose))
      .map(photo => ({ ...photo, url$: signedPhotoUrl(this.documents, photo.imageUrl) }));
  }

  open(photo: AnswerPhoto & { url$: Observable<string> }): void {
    this.enlarged = photo;
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.enlarged = null;
  }

  trackPhoto = (_: number, photo: AnswerPhoto) => photo.pictureId || photo.imageUrl;
}
