import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { pageRange } from './page-range';

/**
 * The one page bar of the site (2026-12-29), under every list cut into pages (foods, meals, programs, check-ins…):
 * ‹ 1 … 4 5 6 … 20 ›. The coach sees how many pages there are and clicks the one they want.
 * Pages are zero-based, like the server's pages; nothing is shown when there is only one page.
 */
@Component({
  selector: 'app-pagination',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pagination.component.html',
  styleUrls: ['./pagination.component.scss'],
})
export class PaginationComponent {
  /** The page shown, from 0. */
  @Input() page = 0;
  @Input() totalPages = 0;
  /** While the list loads: clicks wait (nothing greys out), so two clicks do not ask for two pages. */
  @Input() disabled = false;
  @Output() pageChange = new EventEmitter<number>();

  get pages(): Array<number | null> {
    return pageRange(this.page, this.totalPages);
  }

  get current(): number {
    return Math.min(Math.max(0, this.page || 0), Math.max(0, (this.totalPages || 0) - 1));
  }

  go(page: number | null): void {
    if (page === null || this.disabled) return;
    if (page < 0 || page >= this.totalPages || page === this.current) return;
    this.pageChange.emit(page);
  }

  trackPage(index: number, page: number | null): string {
    return page === null ? `gap-${index}` : `page-${page}`;
  }
}
