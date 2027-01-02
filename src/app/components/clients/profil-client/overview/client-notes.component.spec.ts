import { SimpleChange } from '@angular/core';
import { Subject } from 'rxjs';
import { ClientNote } from 'app/service/client-notes.service';
import { ClientNotesComponent } from './client-notes.component';
import { TeamSpaceService } from 'app/service/team-space.service';

/**
 * 2026-12-24: the private notes follow the client shown. Going to another client empties the list and the note being
 * written, and an answer for the previous client is dropped (never shown, never saved on the new one).
 */
describe('ClientNotesComponent (changing client)', () => {
  const note = (id: string, clientId: string, text = 'Genou gauche'): ClientNote =>
    ({ id, clientId, text, createdAt: '2026-12-20T10:00:00Z' }) as ClientNote;

  function setup() {
    const answers: Record<string, Subject<any>> = {};
    const reply = (key: string) => (answers[key] = new Subject<any>());
    const service = {
      notes: jasmine.createSpy('notes').and.callFake((clientId: string) => reply('notes:' + clientId)),
      addNote: jasmine.createSpy('addNote').and.callFake((clientId: string) => reply('add:' + clientId)),
      updateNote: jasmine.createSpy('updateNote').and.callFake((id: string) => reply('update:' + id)),
      deleteNote: jasmine.createSpy('deleteNote').and.callFake((id: string) => reply('delete:' + id)),
    };
    const toast = jasmine.createSpyObj('ToastService', ['error']);
    const confirm = { ask: jasmine.createSpy('ask').and.returnValue(Promise.resolve(true)) };
    const translate = { instant: (key: string) => key, currentLang: 'fr' };
    const c = new ClientNotesComponent(service as any, confirm as any, toast, translate as any, {} as any);
    const open = (clientId: string) => {
      const previous = c.clientId;
      c.clientId = clientId;
      c.ngOnChanges({ clientId: new SimpleChange(previous, clientId, !previous) });
    };
    return { c, service, toast, answers, open };
  }

  it('another client: the notes, the note being written and the edit are emptied', () => {
    const { c, answers, open } = setup();
    open('c1');
    answers['notes:c1'].next([note('n1', 'c1')]);
    c.draft = 'À propos de Sara';
    c.edit(c.notes[0]);

    open('c2');

    expect(c.notes).toEqual([]);
    expect(c.draft).toBe('');
    expect(c.editingId).toBeNull();
    expect(c.editText).toBe('');
  });

  it('the notes of the previous client arriving late are not shown', () => {
    const { c, answers, open } = setup();
    open('c1');
    open('c2');
    answers['notes:c1'].next([note('n1', 'c1')]);
    expect(c.notes).toEqual([]);

    answers['notes:c2'].next([note('n2', 'c2')]);
    expect(c.notes.map((n) => n.id)).toEqual(['n2']);
  });

  it('« Ajouter » saves on the client it was written for, and its answer does not land on another client', () => {
    const { c, service, answers, open } = setup();
    open('c1');
    answers['notes:c1'].next([]);
    c.draft = 'Douleur au genou';
    c.add();
    expect(service.addNote).toHaveBeenCalledWith('c1', 'Douleur au genou');

    open('c2');
    answers['notes:c2'].next([]);
    answers['add:c1'].next(note('n9', 'c1', 'Douleur au genou'));

    expect(c.notes).toEqual([]);
    expect(c.saving).toBeFalse();
  });

  it('a failed save for the previous client still says so, without touching the new one', () => {
    const { c, toast, answers, open } = setup();
    open('c1');
    c.draft = 'Note';
    c.add();
    open('c2');
    c.draft = 'Autre note';
    answers['add:c1'].error({ status: 500 });

    expect(toast.error).toHaveBeenCalled();
    expect(c.draft).toBe('Autre note');
  });

  it('a delete refused after leaving the client does not bring the old notes back', async () => {
    const { c, answers, open } = setup();
    open('c1');
    answers['notes:c1'].next([note('n1', 'c1'), note('n2', 'c1')]);
    await c.remove(c.notes[0]);
    open('c2');
    answers['notes:c2'].next([]);
    answers['delete:n1'].error({ status: 500 });

    expect(c.notes).toEqual([]);
  });
});

/** Audit équipe 2026-12-28: in a head coach's space, an assistant changes only his own notes; « Lecture » = none. */
describe('ClientNotesComponent (team space)', () => {
  const note = (id: string, authorId: string | null) =>
    ({ id, clientId: 'c1', text: 'Genou', createdAt: '2026-12-20T10:00:00Z', authorId }) as ClientNote;

  function build(level: 'READ' | 'EDIT') {
    localStorage.setItem('yc.teamOwnerId', 'owner-1');
    localStorage.setItem('yc.teamMe', JSON.stringify({ ownSpace: false, teams: [{ ownerId: 'owner-1', ownerName: 'Héla',
      scope: 'ALL', permissions: { NOTES: level } }] }));
    sessionStorage.setItem('actorId', 'assistant-1');
    TeamSpaceService.resetTabForTests();
    const translate = { instant: (key: string) => key, currentLang: 'fr' };
    return new ClientNotesComponent({} as any, {} as any, {} as any, translate as any, {} as any);
  }

  afterEach(() => {
    localStorage.removeItem('yc.teamOwnerId');
    localStorage.removeItem('yc.teamMe');
    sessionStorage.removeItem('actorId');
    TeamSpaceService.resetTabForTests();
  });

  it('« Modification »: only the notes he wrote (none of the head coach, none of another assistant)', () => {
    const c = build('EDIT');
    expect(c.readOnly).toBeFalse();
    expect(c.canChange(note('n1', 'assistant-1'))).toBeTrue();
    expect(c.canChange(note('n2', null))).toBeFalse();
    expect(c.canChange(note('n3', 'assistant-2'))).toBeFalse();
  });

  it('« Lecture »: nothing to add, change or delete', () => {
    const c = build('READ');
    expect(c.readOnly).toBeTrue();
    expect(c.canChange(note('n1', 'assistant-1'))).toBeFalse();
  });

  it('the head coach in his own space: every note', () => {
    TeamSpaceService.resetTabForTests();
    const translate = { instant: (key: string) => key, currentLang: 'fr' };
    const c = new ClientNotesComponent({} as any, {} as any, {} as any, translate as any, {} as any);
    expect(c.readOnly).toBeFalse();
    expect(c.canChange(note('n2', null))).toBeTrue();
    expect(c.canChange(note('n3', 'assistant-2'))).toBeTrue();
  });
});

/** Fiche client lot B (2026-12-29): a pinned note goes on top of the card, 3 at most. */
describe('ClientNotesComponent (pinned notes)', () => {
  const note = (id: string, createdAt: string, pinned = false, pinnedAt: string | null = null): ClientNote =>
    ({ id, clientId: 'c1', text: id, createdAt, pinned, pinnedAt }) as ClientNote;

  function setup() {
    const answers: Record<string, Subject<any>> = {};
    const reply = (key: string) => (answers[key] = new Subject<any>());
    const service = {
      notes: jasmine.createSpy('notes').and.callFake((clientId: string) => reply('notes:' + clientId)),
      pinNote: jasmine.createSpy('pinNote').and.callFake((id: string) => reply('pin:' + id)),
    };
    const toast = jasmine.createSpyObj('ToastService', ['error']);
    const translate = { instant: (key: string) => key, currentLang: 'fr' };
    const c = new ClientNotesComponent(service as any, {} as any, toast, translate as any, {} as any);
    c.clientId = 'c1';
    c.ngOnChanges({ clientId: new SimpleChange(undefined, 'c1', true) });
    return { c, service, toast, answers };
  }

  it('the pinned notes come first, the latest pinned on top, then the newest', () => {
    const { c, answers } = setup();
    answers['notes:c1'].next([
      note('old', '2026-12-01T10:00:00Z'),
      note('new', '2026-12-20T10:00:00Z'),
      note('pinA', '2026-11-01T10:00:00Z', true, '2026-12-02T10:00:00Z'),
      note('pinB', '2026-10-01T10:00:00Z', true, '2026-12-10T10:00:00Z'),
    ]);
    expect(c.notes.map((n) => n.id)).toEqual(['pinB', 'pinA', 'new', 'old']);
  });

  it('pinning sends it to the server and moves the note on top', () => {
    const { c, service, answers } = setup();
    answers['notes:c1'].next([note('a', '2026-12-20T10:00:00Z'), note('b', '2026-12-01T10:00:00Z')]);
    c.togglePin(c.notes[1]);
    expect(service.pinNote).toHaveBeenCalledWith('b', true);
    answers['pin:b'].next(note('b', '2026-12-01T10:00:00Z', true, '2026-12-29T10:00:00Z'));
    expect(c.notes.map((n) => n.id)).toEqual(['b', 'a']);
    expect(c.pinning).toBeNull();
  });

  it('a 4th pinned note is refused before asking the server', () => {
    const { c, service, toast, answers } = setup();
    answers['notes:c1'].next([
      note('p1', '2026-12-01T10:00:00Z', true, '2026-12-01T10:00:00Z'),
      note('p2', '2026-12-02T10:00:00Z', true, '2026-12-02T10:00:00Z'),
      note('p3', '2026-12-03T10:00:00Z', true, '2026-12-03T10:00:00Z'),
      note('free', '2026-12-04T10:00:00Z'),
    ]);
    c.togglePin(c.notes.find((n) => n.id === 'free')!);
    expect(service.pinNote).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('CLIENT_NOTES_MAX_PINNED');
  });
});

/**
 * 2026-12-29: « Blessures et limites » moved from under the header to the top of this card (the coach's text, else the
 * client's signup answer); written here, given back to the profile for the program asked to the AI.
 */
describe('ClientNotesComponent (blessures et limites)', () => {
  function setup(limits: any = null, canEditLimits = true) {
    const answers: Record<string, Subject<any>> = {};
    const reply = (key: string) => (answers[key] = new Subject<any>());
    const service = { notes: jasmine.createSpy('notes').and.callFake((clientId: string) => reply('notes:' + clientId)) };
    const sheets = { setLimits: jasmine.createSpy('setLimits').and.callFake((clientId: string) => reply('limits:' + clientId)) };
    const toast = jasmine.createSpyObj('ToastService', ['error']);
    const translate = { instant: (key: string) => key, currentLang: 'fr' };
    const c = new ClientNotesComponent(service as any, {} as any, toast, translate as any, sheets as any);
    const saved: any[] = [];
    c.limitsChange.subscribe((value) => saved.push(value));
    c.limits = limits;
    c.canEditLimits = canEditLimits;
    c.clientId = 'c1';
    c.ngOnChanges({ clientId: new SimpleChange(undefined, 'c1', true) });
    return { c, sheets, toast, answers, saved };
  }
  const limitsOf = (text: string, fromSignup = false) => ({ text, updatedAt: null, authorName: null, fromSignup });

  it('shows the signup answer as such, until the coach writes his own', () => {
    const { c } = setup(limitsOf('Dos', true));
    expect(c.limitsText).toBe('Dos');
    expect(c.limitsFromSignup).toBeTrue();
  });

  it('the coach writes the injuries; an empty text clears them for good', () => {
    const { c, sheets, answers, saved } = setup(limitsOf('Genou', true));
    c.startLimitsEdit();
    expect(c.limitsDraft).toBe('Genou');
    c.limitsDraft = '  Genou gauche opéré, pas de sauts ';
    c.saveLimits();
    expect(sheets.setLimits).toHaveBeenCalledWith('c1', 'Genou gauche opéré, pas de sauts');
    answers['limits:c1'].next({ text: 'Genou gauche opéré, pas de sauts', updatedAt: '2026-12-29T10:00:00Z', authorName: null, fromSignup: false });
    expect(c.limitsEditing).toBeFalse();
    expect(c.limitsText).toBe('Genou gauche opéré, pas de sauts');
    expect(c.limitsFromSignup).toBeFalse();
    expect(saved[0].text).toBe('Genou gauche opéré, pas de sauts');

    c.startLimitsEdit();
    c.limitsDraft = '';
    c.saveLimits();
    answers['limits:c1'].next({ text: null, updatedAt: '2026-12-29T11:00:00Z', authorName: null, fromSignup: false });
    expect(c.limits).toBeNull();
    expect(saved[1]).toBeNull();
  });

  it('a failed save keeps the text being written and says so', () => {
    const { c, toast, answers } = setup(null);
    c.startLimitsEdit();
    c.limitsDraft = 'Épaule';
    c.saveLimits();
    answers['limits:c1'].error({ status: 500 });
    expect(c.limitsEditing).toBeTrue();
    expect(c.limitsDraft).toBe('Épaule');
    expect(toast.error).toHaveBeenCalledWith('CLIENT_LIMITS_SAVE_ERROR');
  });

  it('nothing to write when the profile says so (archived client, assistant in « Lecture »)', () => {
    const { c, sheets } = setup(null, false);
    c.startLimitsEdit();
    expect(c.limitsEditing).toBeFalse();
    c.saveLimits();
    expect(sheets.setLimits).not.toHaveBeenCalled();
  });

  it('another client: the injuries being written are dropped', () => {
    const { c } = setup(limitsOf('Genou'));
    c.startLimitsEdit();
    c.limitsDraft = 'Genou de Sara';
    c.clientId = 'c2';
    c.ngOnChanges({ clientId: new SimpleChange('c1', 'c2', false) });
    expect(c.limitsEditing).toBeFalse();
    expect(c.limitsDraft).toBe('');
  });
});
