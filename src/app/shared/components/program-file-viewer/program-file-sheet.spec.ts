import * as XLSX from 'xlsx';
import { SHEET_MAX_ROWS, cellText, isPdfPasswordError, readWorkbook, sheetLimitNotice, sheetView, visibleSheetNames } from './program-file-sheet';

/** Audit PDF/Excel 2026-11-23, lot 2: an Excel program shown as the coach wrote it. */
describe('program-file-sheet', () => {
  function workbook(rows: unknown[][], merges: XLSX.Range[] = [], dates = false): XLSX.WorkBook {
    const sheet = XLSX.utils.aoa_to_sheet(rows, { cellDates: dates });
    if (merges.length) sheet['!merges'] = merges;
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Semaine 1');
    const data = XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    return readWorkbook(data);
  }

  it('keeps the real row numbers (empty rows inside the sheet stay)', () => {
    const view = sheetView(workbook([['Lundi', 'Squat'], [], ['Mercredi', 'Développé']]).Sheets['Semaine 1']);
    expect(view.rows.map(row => row.number)).toEqual([1, 2, 3]);
    expect(view.rows[2].cells.map(cell => cell.text)).toEqual(['Mercredi', 'Développé']);
    expect(view.columns).toEqual(['A', 'B']);
    expect(view.hiddenRows).toBe(0);
  });

  it('draws a merged area as one cell', () => {
    const view = sheetView(workbook(
      [['Semaine 1', '', ''], ['Lundi', 'Squat', '4x8']],
      [{ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }],
    ).Sheets['Semaine 1']);
    expect(view.rows[0].cells.length).toBe(1);
    expect(view.rows[0].cells[0]).toEqual({ text: 'Semaine 1', colspan: 3, rowspan: 1 });
    expect(view.rows[1].cells.length).toBe(3);
  });

  it('shows a date as a date, not as a number', () => {
    const view = sheetView(workbook([['Début', new Date(Date.UTC(2026, 10, 30))]], [], true).Sheets['Semaine 1']);
    const text = view.rows[0].cells[1].text;
    expect(text).not.toMatch(/^4\d{4}$/);
    expect(text).toMatch(/30|2026/);
  });

  it('says how many rows are not shown past the limit', () => {
    const rows = Array.from({ length: SHEET_MAX_ROWS + 40 }, (_, index) => [`Ligne ${index + 1}`]);
    const view = sheetView(workbook(rows).Sheets['Semaine 1']);
    expect(view.rows.length).toBe(SHEET_MAX_ROWS);
    expect(view.hiddenRows).toBe(40);
  });
});

/** Audit PDF/Excel 2026-12-23: hidden sheets, dates in the reader's language, columns said as columns, passwords. */
describe('program-file-sheet (2026-12-23)', () => {
  function book(dates = false): XLSX.WorkBook {
    const one = XLSX.utils.aoa_to_sheet([['Début', new Date(Date.UTC(2026, 11, 3))]], { cellDates: dates });
    const notes = XLSX.utils.aoa_to_sheet([['notes du coach']]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, one, 'Semaine 1');
    XLSX.utils.book_append_sheet(book, notes, 'Notes');
    book.Workbook = { Sheets: [{ name: 'Semaine 1', Hidden: 0 }, { name: 'Notes', Hidden: 1 }] };
    return readWorkbook(XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
  }

  it('never shows a sheet the coach hid', () => {
    expect(visibleSheetNames(book())).toEqual(['Semaine 1']);
    const all = { SheetNames: ['A'], Sheets: {}, Workbook: { Sheets: [{ name: 'A', Hidden: 1 }] } } as unknown as XLSX.WorkBook;
    expect(visibleSheetNames(all)).toEqual(['A']);
  });

  it('writes a date as the reader reads it', () => {
    const sheet = book(true).Sheets['Semaine 1'];
    expect(sheetView(sheet, 'fr').rows[0].cells[1].text).toBe('03/12/2026');
    expect(sheetView(sheet, 'ar').rows[0].cells[1].text).toBe('03/12/2026');
    expect(sheetView(sheet, 'en').rows[0].cells[1].text).toBe('3 Dec 2026');
  });

  it('keeps a time-only cell as Excel shows it, and a plain number as a number', () => {
    expect(cellText({ t: 'n', v: 0.5, z: 'h:mm', w: '12:00' } as XLSX.CellObject)).toBe('12:00');
    expect(cellText({ t: 'n', v: 45, w: '45' } as XLSX.CellObject)).toBe('45');
  });

  it('says rows, columns or both when the sheet is cut', () => {
    const view = (hiddenRows: number, hiddenColumns: number) =>
      ({ columns: ['A', 'B'], rows: [{ number: 1, cells: [] }], hiddenRows, hiddenColumns });
    expect(sheetLimitNotice(view(0, 0))).toBeNull();
    expect(sheetLimitNotice(view(3, 0))?.key).toBe('PROGRAM_FILES.VIEWER_LIMIT');
    expect(sheetLimitNotice(view(0, 3))).toEqual({ key: 'PROGRAM_FILES.VIEWER_LIMIT_COLUMNS', params: { columns: 2 } });
    expect(sheetLimitNotice(view(3, 3))?.key).toBe('PROGRAM_FILES.VIEWER_LIMIT_BOTH');
  });

  it('knows a PDF locked by a password', () => {
    expect(isPdfPasswordError({ name: 'PasswordException', message: 'No password given' })).toBeTrue();
    expect(isPdfPasswordError(new Error('Invalid PDF structure'))).toBeFalse();
  });
});
