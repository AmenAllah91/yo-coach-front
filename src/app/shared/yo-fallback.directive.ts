import { Directive, ElementRef, HostListener, inject } from '@angular/core';

/** The YoCoach « yo », shown pale where an exercise has no picture (styles.scss: .yo-ph, img.yo-img). */
export const YO_PLACEHOLDER = 'assets/logo/yocoach-yo-thumb.png';

/**
 * On an exercise picture: if it cannot be shown (link expired, file gone…), the « yo » takes its place
 * instead of a broken image (2026-12-07).
 */
@Directive({
  selector: 'img[appYoFallback]',
  standalone: true,
})
export class YoFallbackDirective {
  private readonly img = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;

  @HostListener('error')
  onError(): void {
    if (this.img.classList.contains('yo-img')) return;
    this.img.classList.add('yo-img');
    this.img.src = YO_PLACEHOLDER;
  }
}
