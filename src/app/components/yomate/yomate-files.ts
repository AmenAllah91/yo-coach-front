import { YoMateFileInput, fileToBase64 } from 'app/service/yomate.service';

/**
 * Fenko files (2026-12-27): the coach sends a PDF, an Excel, a Word or a text file (a program to put into YoCoach, a
 * client's results...). A PDF goes as it is (Fenko reads its text, its tables and its scanned pages); an Excel, a Word
 * or a text file is turned into text here, in the coach's browser, so the server needs no reader of its own.
 */

/** Files per message (the server says the same). */
export const MAX_FILES = 3;
/** 5 MB a file. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** The text of one file, about 25 000 words (the server says the same). */
export const MAX_FILE_TEXT = 150_000;

/** What the file picker offers besides the photos. */
export const FILE_ACCEPT = [
  '.pdf', 'application/pdf',
  '.xlsx', '.xlsm', '.xls', '.ods', '.csv', '.tsv',
  '.docx', '.txt', '.md',
].join(',');

export type FileReadKind = 'PDF' | 'SHEET' | 'WORD' | 'TEXT';

/** How a file is read, from its name or type; null = Fenko cannot read it (an old .doc, a video...). */
export function fileKindOf(file: { name: string; type: string }): FileReadKind | null {
  const name = (file.name || '').toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'PDF';
  if (/\.(xlsx|xlsm|xls|ods)$/.test(name)) return 'SHEET';
  if (name.endsWith('.docx')) return 'WORD';
  if (/\.(csv|tsv|txt|md)$/.test(name) || file.type === 'text/plain' || file.type === 'text/csv') return 'TEXT';
  return null;
}

/** Why a file cannot go to Fenko (the chat shows a sentence for each). */
export type FileProblem = 'UNREADABLE' | 'TOO_BIG' | 'EMPTY' | 'TOO_LONG';

export class FileReadError extends Error {
  constructor(readonly problem: FileProblem, readonly fileName: string) {
    super(`${problem}: ${fileName}`);
  }
}

/** Reads a file for Fenko: the PDF in base64, anything else as text. */
export async function readFileForFenko(file: File): Promise<YoMateFileInput> {
  const kind = fileKindOf(file);
  if (!kind) throw new FileReadError('UNREADABLE', file.name);
  if (file.size > MAX_FILE_BYTES) throw new FileReadError('TOO_BIG', file.name);
  if (kind === 'PDF') {
    return { name: file.name, kind: 'PDF', data: await fileToBase64(file) };
  }
  let text: string;
  try {
    text = kind === 'SHEET' ? await sheetText(file) : kind === 'WORD' ? await wordText(file) : await file.text();
  } catch {
    throw new FileReadError('UNREADABLE', file.name);
  }
  text = text.replace(/\r\n?/g, '\n').trim();
  if (!text) throw new FileReadError('EMPTY', file.name);
  if (text.length > MAX_FILE_TEXT) throw new FileReadError('TOO_LONG', file.name);
  return { name: file.name, kind: 'TEXT', data: text };
}

/** Every sheet of a workbook, as CSV under its name. */
async function sheetText(file: File): Promise<string> {
  const XLSX = await import('xlsx');
  const book = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
  return book.SheetNames
    .map((name) => {
      const csv = XLSX.utils.sheet_to_csv(book.Sheets[name], { blankrows: false }).trim();
      return csv ? `## ${name}\n${csv}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

/** The text of a Word file (.docx is a zip; its text is in word/document.xml). */
async function wordText(file: File): Promise<string> {
  const XLSX = await import('xlsx');
  const zip = XLSX.CFB.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
  const entry = XLSX.CFB.find(zip, '/word/document.xml');
  if (!entry?.content) throw new Error('no word/document.xml');
  return docxXmlToText(new TextDecoder('utf-8').decode(new Uint8Array(entry.content)));
}

/** word/document.xml to plain text: paragraphs on their lines, table cells separated by tabs. */
export function docxXmlToText(xml: string): string {
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
