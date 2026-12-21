import { Direction, Directionality } from '@angular/cdk/bidi';
import { DOCUMENT } from '@angular/common';
import { Inject, Injectable, NgZone, OnDestroy } from '@angular/core';

/**
 * Angular CDK reads the direction of <html> only once, the first time Directionality is injected.
 * When the language moves to or from Arabic afterwards, the CDK-based components keep the old
 * direction: ng-scrollbar writes it as dir="ltr" on its wrapper, so the sidebar links stayed
 * left-to-right in Arabic (Material menus and overlays had the same problem).
 *
 * This version follows the dir attribute that applyDocumentLang() writes on <html>.
 */
@Injectable()
export class AppDirectionality extends Directionality implements OnDestroy {
  private readonly observer?: MutationObserver;

  constructor(@Inject(DOCUMENT) document: Document, zone: NgZone) {
    super(document);
    const root = document?.documentElement;
    if (!root || typeof MutationObserver === 'undefined') return;

    this.observer = new MutationObserver(() => {
      const next: Direction = root.getAttribute('dir') === 'rtl' ? 'rtl' : 'ltr';
      if (next === this.value) return;
      (this as { value: Direction }).value = next;
      zone.run(() => this.change.emit(next));
    });
    this.observer.observe(root, { attributes: true, attributeFilter: ['dir'] });
  }

  override ngOnDestroy(): void {
    this.observer?.disconnect();
    super.ngOnDestroy();
  }
}
