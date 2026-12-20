import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { DocumentService } from 'app/service/document.service';
import { exerciseCardImage } from 'app/components/clients/shared/client-plan-utils';

/**
 * La vignette d'un exercice : notre image d'abord, l'aperçu YouTube sinon (même règle que la bibliothèque et l'app).
 * Sans image, ou si elle ne se charge pas : les initiales de l'exercice sur un fond doux, jamais un trou.
 */
@Component({
  selector: 'app-exercise-thumb',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <img *ngIf="src && !broken; else letters" [src]="src" [alt]="name || ''" loading="lazy" decoding="async" (error)="broken = true" />
    <ng-template #letters><span class="thumb__letters" aria-hidden="true">{{ initials }}</span></ng-template>
  `,
  styleUrl: './exercise-thumb.component.scss',
  host: { '[style.--thumb-hue]': 'hue' },
})
export class ExerciseThumbComponent implements OnChanges, OnDestroy {
  @Input() imageUrl: string | null | undefined = null;
  @Input() videoLink: string | null | undefined = null;
  @Input() name: string | null | undefined = '';

  src: string | null = null;
  broken = false;
  initials = '';
  hue = 198;

  private reading?: Subscription;

  constructor(private documents: DocumentService, private changes: ChangeDetectorRef) {}

  ngOnChanges(): void {
    this.broken = false;
    this.reading?.unsubscribe();
    // Nos fichiers sont des liens valables 2 heures : un lien qui marche est demandé avant d'afficher l'image.
    const stored = exerciseCardImage({ imageUrl: this.imageUrl, videoLink: this.videoLink });
    this.src = null;
    if (stored) {
      this.reading = this.documents.playableUrl(stored).subscribe(url => {
        this.src = url || null;
        this.changes.markForCheck();
      });
    }
    const words = String(this.name ?? '').trim().split(/\s+/).filter(Boolean);
    this.initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '').slice(0, 2)).toUpperCase();
    // Une teinte stable par nom : deux exercices sans image ne se ressemblent pas.
    let sum = 0;
    for (const char of String(this.name ?? '')) sum = (sum * 31 + char.charCodeAt(0)) % 360;
    this.hue = sum;
  }

  ngOnDestroy(): void { this.reading?.unsubscribe(); }
}
