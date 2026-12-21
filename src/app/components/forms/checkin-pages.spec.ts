import { PageQuestion, SINGLE_PAGE, selectedOptionIds, visibleQuestionIds } from './checkin-pages';

/** A choice with several answers (2026-12-03): same rule as the server's CheckInVisibility. */
describe('check-in pages: several answers', () => {
  const pages = [{ id: SINGLE_PAGE, title: 'Bilan' }];
  const questions: PageQuestion[] = [
    { id: 'q-trouble', type: 'MULTIPLE_CHOICE', order: 0, multiple: true },
    { id: 'q-why', type: 'TEXT', order: 1, condition: { questionId: 'q-trouble', optionIds: ['o-work'] } },
  ];

  it('reads the ticked options: the list, else the single older answer', () => {
    expect(selectedOptionIds({ selectedOptionIds: ['b', 'a', 'b', ''], selectedOptionId: 'b' })).toEqual(['b', 'a']);
    expect(selectedOptionIds({ selectedOptionId: 'c' })).toEqual(['c']);
    expect(selectedOptionIds({ selectedOptionIds: [], selectedOptionId: null })).toEqual([]);
    expect(selectedOptionIds(null)).toEqual([]);
  });

  it('shows a question when any ticked answer is among its condition', () => {
    const shown = visibleQuestionIds(questions, pages, [{ questionId: 'q-trouble', selectedOptionIds: ['o-sleep', 'o-work'] }]);
    expect(shown.has('q-why')).toBeTrue();

    const hidden = visibleQuestionIds(questions, pages, [{ questionId: 'q-trouble', selectedOptionIds: ['o-sleep'] }]);
    expect(hidden.has('q-why')).toBeFalse();
  });

  it('keeps working with a single answer', () => {
    const shown = visibleQuestionIds(questions, pages, [{ questionId: 'q-trouble', selectedOptionId: 'o-work' }]);
    expect(shown.has('q-why')).toBeTrue();
  });
});
