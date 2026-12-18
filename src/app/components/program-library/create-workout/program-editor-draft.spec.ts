import { deleteProgramDraft, programDraftBase, programDraftKey, readProgramDraft, writeProgramDraft } from './program-editor-draft';

describe('program-editor-draft', () => {
  const key = programDraftKey('test-plan')!;
  const plan = { id: 'test-plan', name: 'Force', details: '', workoutDays: [{ dayNumber: 1 } as any] };
  afterEach(() => deleteProgramDraft(key));

  it('gives the draft back for the same program version', () => {
    writeProgramDraft(key, { base: 'r3', savedAt: new Date().toISOString(), plan, template: false });
    expect(readProgramDraft(key, 'r3')?.plan.name).toBe('Force');
  });

  it('forgets it when the program was saved elsewhere meanwhile', () => {
    writeProgramDraft(key, { base: 'r3', savedAt: new Date().toISOString(), plan, template: false });
    expect(readProgramDraft(key, 'r4')).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('forgets a draft older than two weeks, or without days', () => {
    writeProgramDraft(key, { base: 'r3', savedAt: new Date(Date.now() - 15 * 86400000).toISOString(), plan, template: false });
    expect(readProgramDraft(key, 'r3')).toBeNull();
    writeProgramDraft(key, { base: 'r3', savedAt: new Date().toISOString(), plan: { ...plan, workoutDays: [] }, template: false });
    expect(readProgramDraft(key, 'r3')).toBeNull();
  });

  it('uses the revision, otherwise a print of the content', () => {
    expect(programDraftBase(7, 'x')).toBe('r7');
    expect(programDraftBase(null, 'abc')).toBe(programDraftBase(undefined, 'abc'));
    expect(programDraftBase(null, 'abc')).not.toBe(programDraftBase(null, 'abd'));
    expect(programDraftKey(null)).toBeNull();
  });
});
