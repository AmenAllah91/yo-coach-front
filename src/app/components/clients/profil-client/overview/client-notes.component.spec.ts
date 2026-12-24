import { SimpleChange } from '@angular/core';
import { Subject } from 'rxjs';
import { ClientNote } from 'app/service/client-notes.service';
import { ClientNotesComponent } from './client-notes.component';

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
    const c = new ClientNotesComponent(service as any, confirm as any, toast, translate as any);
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
