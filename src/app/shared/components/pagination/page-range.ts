/**
 * The page numbers shown under a list (2026-12-29), zero-based; null marks a « … » gap.
 * Never more than 7 places, so the row stays on one line: 1 … 4 5 6 … 20.
 */
export function pageRange(current: number, total: number): Array<number | null> {
  if (!Number.isFinite(total) || total <= 0) return [];
  if (total <= 7) return Array.from({ length: total }, (_, i) => i);

  const page = Math.min(Math.max(0, current || 0), total - 1);
  const start = Math.max(1, Math.min(page - 1, total - 4));
  const pages: Array<number | null> = [0];
  if (start > 1) pages.push(null);
  for (let p = start; p < start + 3; p++) pages.push(p);
  if (start + 3 < total - 1) pages.push(null);
  pages.push(total - 1);
  return pages;
}
