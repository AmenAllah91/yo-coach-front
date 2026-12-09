import { FormSelectionModalComponent } from './form-selection-modal.component';

/** « Envoyer un check-in » on a later date leaves at the hour chosen, 08:00 by default (2026-12-09). */
describe('FormSelectionModalComponent send time', () => {
  const make = (schedule: unknown = null) => {
    const component = new FormSelectionModalComponent({} as any);
    const raw = { id: 'f1', title: 'Bilan', schedule } as any;
    component.selectForm({ id: 'f1', name: 'Bilan', raw } as any);
    const sent: any[] = [];
    component.assignForm.subscribe(value => sent.push(value));
    return { component, sent };
  };

  it('sends the hour with a later date', () => {
    const { component, sent } = make();
    component.scheduleEnabled = true;
    component.dueDateValue = '2026-12-15';
    expect(component.sendTimeValue).toBe('08:00');
    component.sendTimeValue = '18:30';
    component.assign();
    expect(sent[0].dueDate).toBe('2026-12-15');
    expect(sent[0].sendTime).toBe('18:30');
  });

  it('sends no hour for a check-in sent now, nor for one that repeats', () => {
    const now = make();
    now.component.assign();
    expect(now.sent[0].sendTime).toBeNull();

    const repeating = make({ frequency: 'WEEKLY' });
    repeating.component.until = { noEnd: false, until: '2027-01-31' };
    repeating.component.assign();
    expect(repeating.sent[0].sendTime).toBeNull();
  });
});
