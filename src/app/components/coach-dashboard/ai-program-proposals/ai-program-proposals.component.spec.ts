import { changeLine, setsSummary } from './ai-program-proposals.component';

describe('AiProgramProposals lines', () => {
  it('summarises the sets in a few words', () => {
    expect(setsSummary([{ reps: 8, weightKg: 80 }, { reps: 8, weightKg: 80 }, { reps: 6, weightKg: 85 }]))
      .toBe('2 × 8 · 80 kg, 1 × 6 · 85 kg');
    expect(setsSummary([{ seconds: 45 }, { seconds: 45 }])).toBe('2 × 45 s');
    expect(setsSummary([{ minutes: 20 }])).toBe('20 min');
    expect(setsSummary(null)).toBe('');
  });

  it('picks the sentence of each change', () => {
    const replace = changeLine({ op: 'REPLACE_EXERCISE', itemId: 'a', itemName: 'Squat', newItemName: 'Presse', days: 9 });
    expect(replace.key).toBe('AIPROG.OP_REPLACE_EXERCISE');
    expect(replace.params['newItem']).toBe('Presse');
    expect(replace.days).toBe(9);
    expect(replace.workout).toBeTrue();
    expect(changeLine({ op: 'ADD_EXERCISE', itemId: 'g', sessionName: 'Jambes', sets: [{ seconds: 30 }] }).key)
      .toBe('AIPROG.OP_ADD_EXERCISE_IN');
    const food = changeLine({ op: 'REPLACE_FOOD', itemId: 'r', itemName: 'Riz', newItemName: 'Patate douce', grams: 150.4 });
    expect(food.key).toBe('AIPROG.OP_REPLACE_FOOD_GRAMS');
    expect(food.params['grams']).toBe(150);
    expect(food.workout).toBeFalse();
  });
});
