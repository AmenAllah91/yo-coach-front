import * as XLSX from 'xlsx';

/**
 * One sheet of an Excel program file, ready to draw (audit PDF/Excel 2026-11-23, lot 2): the real row numbers (empty
 * rows are kept), merged cells as one cell, the cell text formatted as Excel shows it (dates included), and a limit
 * that is said, never silent.
 */
export interface SheetCell { text: string; colspan: number; rowspan: number; }
export interface SheetRow { number: number; cells: SheetCell[]; }
export interface SheetView {
  columns: string[];
  rows: SheetRow[];
  /** Rows of the sheet past the limit (0 when everything is shown). */
  hiddenRows: number;
  /** Columns past the limit. */
  hiddenColumns: number;
}

export const SHEET_MAX_ROWS = 500;
export const SHEET_MAX_COLUMNS = 40;

/** Reads at most {@link SHEET_MAX_ROWS} + 1 rows of each sheet: a 20 000-row file no longer freezes the tab. */
export function readWorkbook(data: ArrayBuffer): XLSX.WorkBook {
  return XLSX.read(data, { type: 'array', sheetRows: SHEET_MAX_ROWS + 1, cellDates: false, cellNF: true, cellStyles: false });
}

/** The reader's language for dates (« 03/12/2026 » in French and Arabic, « 3 Dec 2026 » in English). */
export type SheetLang = 'fr' | 'en' | 'ar';

/**
 * The sheets the coach left visible (audit 2026-12-23): a hidden or « very hidden » sheet (his notes, his formulas)
 * is never shown to the client. All of them when none is visible (a broken file still shows something).
 */
export function visibleSheetNames(workbook: XLSX.WorkBook | null | undefined): string[] {
  const names = workbook?.SheetNames || [];
  const props = workbook?.Workbook?.Sheets || [];
  const visible = names.filter((name, index) => {
    const prop = props.find(sheet => sheet?.name === name) ?? props[index];
    return !prop?.Hidden;
  });
  return visible.length ? visible : names;
}

export function sheetView(sheet: XLSX.WorkSheet | undefined, lang: SheetLang = 'fr'): SheetView {
  const empty: SheetView = { columns: [], rows: [], hiddenRows: 0, hiddenColumns: 0 };
  if (!sheet || !sheet['!ref']) return empty;
  const range = XLSX.utils.decode_range(sheet['!ref']);
  // With sheetRows, « !fullref » keeps the size of the whole sheet.
  const full = XLSX.utils.decode_range((sheet['!fullref'] as string) || sheet['!ref']);
  const lastRow = Math.min(range.e.r, range.s.r + SHEET_MAX_ROWS - 1);
  const lastColumn = Math.min(range.e.c, range.s.c + SHEET_MAX_COLUMNS - 1);

  // Merged areas: the first cell spans the area, the others are not drawn.
  const covered = new Set<string>();
  const spans = new Map<string, { colspan: number; rowspan: number }>();
  for (const merge of (sheet['!merges'] || []) as XLSX.Range[]) {
    if (merge.s.r > lastRow || merge.s.c > lastColumn) continue;
    const endRow = Math.min(merge.e.r, lastRow);
    const endColumn = Math.min(merge.e.c, lastColumn);
    spans.set(`${merge.s.r}:${merge.s.c}`, { rowspan: endRow - merge.s.r + 1, colspan: endColumn - merge.s.c + 1 });
    for (let r = merge.s.r; r <= endRow; r++) {
      for (let c = merge.s.c; c <= endColumn; c++) {
        if (r !== merge.s.r || c !== merge.s.c) covered.add(`${r}:${c}`);
      }
    }
  }

  const columns: string[] = [];
  for (let c = range.s.c; c <= lastColumn; c++) columns.push(XLSX.utils.encode_col(c));

  const rows: SheetRow[] = [];
  for (let r = range.s.r; r <= lastRow; r++) {
    const cells: SheetCell[] = [];
    for (let c = range.s.c; c <= lastColumn; c++) {
      if (covered.has(`${r}:${c}`)) continue;
      const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      const span = spans.get(`${r}:${c}`);
      cells.push({ text: cellText(cell, lang), colspan: span?.colspan ?? 1, rowspan: span?.rowspan ?? 1 });
    }
    rows.push({ number: r + 1, cells });
  }

  // The trailing empty rows are dropped (Excel often keeps formatting far below the content).
  while (rows.length && rows[rows.length - 1].cells.every(cell => !cell.text.trim())) rows.pop();

  return {
    columns,
    rows,
    hiddenRows: Math.max(0, full.e.r - lastRow),
    hiddenColumns: Math.max(0, full.e.c - lastColumn),
  };
}

/**
 * The text Excel shows: its formatted value (« 45 % »), else the raw value. A date is written in the reader's language
 * (« 03/12/2026 », never the American « 12/3/26 » of the file's format).
 */
export function cellText(cell: XLSX.CellObject | undefined, lang: SheetLang = 'fr'): string {
  if (!cell || cell.v === undefined || cell.v === null) return '';
  const date = cellDate(cell);
  if (date) return formatSheetDate(date, lang);
  if (cell.w !== undefined && cell.w !== null) return String(cell.w);
  try {
    return XLSX.utils.format_cell(cell);
  } catch {
    return String(cell.v);
  }
}

interface SheetDate { y: number; m: number; d: number; H: number; M: number; time: boolean; }

/** The day (and the time when the format shows one) of a cell whose format is a date; null otherwise (time only too). */
function cellDate(cell: XLSX.CellObject): SheetDate | null {
  if (cell.t !== 'n' || typeof cell.v !== 'number') return null;
  const format = String(cell.z ?? '');
  if (!format || !XLSX.SSF.is_date(format)) return null;
  const plain = format.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  if (!/[dy]/i.test(plain)) return null;
  const parts = XLSX.SSF.parse_date_code(cell.v);
  if (!parts || !parts.y) return null;
  return { y: parts.y, m: parts.m, d: parts.d, H: parts.H, M: parts.M, time: /h/i.test(plain) };
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatSheetDate(date: SheetDate, lang: SheetLang): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = lang === 'en' ? `${date.d} ${EN_MONTHS[date.m - 1] || date.m} ${date.y}` : `${two(date.d)}/${two(date.m)}/${date.y}`;
  return date.time ? `${day} ${two(date.H)}:${two(date.M)}` : day;
}

/**
 * The line above a sheet that is cut (audit 2026-12-23): rows, columns or both, said as such (it said « lignes » for
 * columns too). null when everything is shown.
 */
export function sheetLimitNotice(view: SheetView | null | undefined): { key: string; params: Record<string, number> } | null {
  if (!view) return null;
  const rows = view.rows.length;
  const columns = view.columns.length;
  if (view.hiddenRows && view.hiddenColumns) return { key: 'PROGRAM_FILES.VIEWER_LIMIT_BOTH', params: { rows, columns } };
  if (view.hiddenRows) return { key: 'PROGRAM_FILES.VIEWER_LIMIT', params: { rows } };
  if (view.hiddenColumns) return { key: 'PROGRAM_FILES.VIEWER_LIMIT_COLUMNS', params: { columns } };
  return null;
}

/** A PDF that asks for a password (pdf.js PasswordException): the message says so instead of « impossible to open ». */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isPdfPasswordError(error: any): boolean {
  return error?.name === 'PasswordException' || /password/i.test(String(error?.message || ''));
}
