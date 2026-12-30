import { Directive, ElementRef, HostListener, Input, inject } from '@angular/core';

/** The YoCoach « yo », shown pale where an exercise has no picture (styles.scss: .yo-ph, img.yo-img). */
export const YO_PLACEHOLDER = 'assets/logo/yocoach-yo-thumb.png';

/**
 * On an exercise picture: if it cannot be shown (link expired, file gone…), the « yo » takes its place
 * instead of a broken image (2026-12-07).
 * `[appYoFallback]="other"` (2026-12-30): another picture of the same exercise (the library's) is tried first.
 */
@Directive({
  selector: 'img[appYoFallback]',
  standalone: true,
})
export class YoFallbackDirective {
  private readonly img = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;

  /** A second picture to try before the « yo » (empty: straight to the « yo »). */
  @Input() appYoFallback: string | null | undefined = '';

  private triedBackup = '';

  @HostListener('error')
  onError(): void {
    // The « yo » itself did not load: nothing else to try (no loop).
    if (this.img.src.endsWith(YO_PLACEHOLDER)) return;
    const backup = (this.appYoFallback || '').trim();
    if (backup && this.triedBackup !== backup && this.img.src !== backup) {
      this.triedBackup = backup;
      this.img.src = backup;
      return;
    }
    this.img.classList.add('yo-img');
    this.img.src = YO_PLACEHOLDER;
  }

  /** A new link bound by the page (a renewed one): it gets its own chance, the « yo » goes away. */
  @HostListener('load')
  onLoad(): void {
    if (this.img.classList.contains('yo-img') && !this.img.src.endsWith(YO_PLACEHOLDER)) {
      this.img.classList.remove('yo-img');
    }
  }
}
