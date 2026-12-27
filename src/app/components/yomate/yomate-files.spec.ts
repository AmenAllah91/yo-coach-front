import * as XLSX from 'xlsx';
import { FileReadError, MAX_FILE_BYTES, docxXmlToText, fileKindOf, readFileForFenko } from './yomate-files';

/** Fenko files (2026-12-27): what the coach may send and how each file is read before it leaves the browser. */
describe('Fenko files', () => {
  it('knows which files Fenko reads', () => {
    expect(fileKindOf({ name: 'Programme.PDF', type: '' })).toBe('PDF');
    expect(fileKindOf({ name: 'x', type: 'application/pdf' })).toBe('PDF');
    expect(fileKindOf({ name: 'semaines.xlsx', type: '' })).toBe('SHEET');
    expect(fileKindOf({ name: 'vieux.xls', type: '' })).toBe('SHEET');
    expect(fileKindOf({ name: 'plan.docx', type: '' })).toBe('WORD');
    expect(fileKindOf({ name: 'notes.txt', type: '' })).toBe('TEXT');
    expect(fileKindOf({ name: 'export.csv', type: '' })).toBe('TEXT');
    expect(fileKindOf({ name: 'ancien.doc', type: 'application/msword' })).toBeNull();
    expect(fileKindOf({ name: 'video.mp4', type: 'video/mp4' })).toBeNull();
  });

  it('sends a PDF as it is, in base64', async () => {
    const pdf = new File(['%PDF-1.4 hello'], 'prog.pdf', { type: 'application/pdf' });
    const read = await readFileForFenko(pdf);
    expect(read.kind).toBe('PDF');
    expect(read.name).toBe('prog.pdf');
    expect(atob(read.data)).toBe('%PDF-1.4 hello');
  });

  it('turns every sheet of an Excel file into text', async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Jour', 'Exercice', 'Séries'], ['Lundi', 'Squat', '4x8']]), 'Semaine 1');
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Mardi', 'Pompes', '3x12']]), 'Semaine 2');
    const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
    const read = await readFileForFenko(new File([bytes], 'prog.xlsx'));
    expect(read.kind).toBe('TEXT');
    expect(read.data).toContain('## Semaine 1\nJour,Exercice,Séries\nLundi,Squat,4x8');
    expect(read.data).toContain('## Semaine 2\nMardi,Pompes,3x12');
  });

  it('reads the paragraphs and the tables of a Word file', () => {
    const xml = '<w:document><w:body><w:p><w:r><w:t>Semaine 1</w:t></w:r></w:p>'
      + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Squat</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>4 x 8</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
      + '<w:p><w:r><w:t xml:space="preserve">Repos &amp; étirements</w:t></w:r><w:r><w:tab/><w:t>90 s</w:t></w:r></w:p></w:body></w:document>';
    const text = docxXmlToText(xml);
    expect(text).toContain('Semaine 1');
    expect(text).toContain('Squat');
    expect(text).toContain('4 x 8');
    expect(text).toContain('Repos & étirements\t90 s');
    expect(text).not.toContain('<');
  });

  it('refuses what Fenko cannot read, with the reason', async () => {
    await expectAsync(readFileForFenko(new File(['x'], 'ancien.doc'))).toBeRejectedWith(jasmine.any(FileReadError));
    const big = new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'gros.pdf', { type: 'application/pdf' });
    await readFileForFenko(big).then(() => fail('read'), (e: FileReadError) => expect(e.problem).toBe('TOO_BIG'));
    await readFileForFenko(new File(['   '], 'vide.txt')).then(() => fail('read'), (e: FileReadError) => expect(e.problem).toBe('EMPTY'));
    await readFileForFenko(new File(['pas un zip'], 'faux.docx')).then(() => fail('read'),
      (e: FileReadError) => expect(e.problem).toBe('UNREADABLE'));
  });
});
