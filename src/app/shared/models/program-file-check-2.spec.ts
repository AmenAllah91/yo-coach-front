import {
  droppedFile, nameAfterFileChange, programFileBaseName, programFileClientSaveName, programFileOpenedAt,
  replaceDoneMessage, replaceLibraryFileCheckKey, replaceLibraryFileQuestion,
} from './program-file-check';

/** Audit PDF/Excel 2026-12-23: the name follows the file, the client's file names, « ouvert », replace for clients. */
describe('program-file-check (audit 2026-12-23)', () => {
  const file = (name: string) => new File([new Uint8Array(10)], name);

  it('proposes the name of the file without its extension', () => {
    expect(programFileBaseName(file('Prise de masse.pdf'))).toBe('Prise de masse');
    expect(programFileBaseName(null)).toBe('');
  });

  it('lets the name follow a new file unless the coach typed one', () => {
    const a = file('Semaine A.pdf');
    const b = file('Semaine B.xlsx');
    expect(nameAfterFileChange('', null, a)).toBe('Semaine A');
    expect(nameAfterFileChange('Semaine A', a, b)).toBe('Semaine B');
    expect(nameAfterFileChange('Mon programme', a, b)).toBe('Mon programme');
    expect(nameAfterFileChange('   ', a, b)).toBe('Semaine B');
  });

  it('gives the client the program name, never the coach file name', () => {
    expect(programFileClientSaveName({ name: 'Prise de masse', originalFileName: 'prog_Karim_v3_final.pdf', resourceType: 'PDF' }))
      .toBe('Prise de masse.pdf');
    expect(programFileClientSaveName({ name: 'Semaine 1', originalFileName: 'x.xlsx', resourceType: 'EXCEL' })).toBe('Semaine 1.xlsx');
    expect(programFileClientSaveName({ name: 'A/B', resourceType: 'PDF' })).toBe('A_B.pdf');
  });

  it('reads when the client opened the file', () => {
    expect(programFileOpenedAt({ fileLastOpenedAt: '2026-12-12T09:30:00Z' })?.toISOString()).toBe('2026-12-12T09:30:00.000Z');
    expect(programFileOpenedAt({ fileLastOpenedAt: null })).toBeNull();
    expect(programFileOpenedAt({ fileLastOpenedAt: 'pas une date' })).toBeNull();
  });

  it('asks about the clients only when some follow the library file', () => {
    expect(replaceLibraryFileQuestion(0).text).toBe('CONFIRM_ACTION.REPLACE_LIBRARY_FILE_TEXT');
    expect(replaceLibraryFileQuestion(3).text).toBe('CONFIRM_ACTION.REPLACE_LIBRARY_FILE_TEXT_CLIENTS');
    expect(replaceLibraryFileQuestion(3).params).toEqual({ count: 3 });
    expect(replaceLibraryFileCheckKey(1)).toBe('PROGRAM_FILES.REPLACE_APPLY_ONE');
    expect(replaceLibraryFileCheckKey(3)).toBe('PROGRAM_FILES.REPLACE_APPLY_MANY');
  });

  it('says how many clients got the new file', () => {
    expect(replaceDoneMessage(undefined)).toEqual({ key: 'PROGRAM_FILES.REPLACE_DONE' });
    expect(replaceDoneMessage(0)).toEqual({ key: 'PROGRAM_FILES.REPLACE_DONE' });
    expect(replaceDoneMessage(1)).toEqual({ key: 'PROGRAM_FILES.REPLACE_DONE_ONE_CLIENT', params: { count: 1 } });
    expect(replaceDoneMessage(3)).toEqual({ key: 'PROGRAM_FILES.REPLACE_DONE_CLIENTS', params: { count: 3 } });
  });

  it('takes the dropped file', () => {
    const dropped = file('plan.pdf');
    const transfer = new DataTransfer();
    transfer.items.add(dropped);
    expect(droppedFile(new DragEvent('drop', { dataTransfer: transfer }))?.name).toBe('plan.pdf');
    expect(droppedFile(null)).toBeNull();
  });
});
