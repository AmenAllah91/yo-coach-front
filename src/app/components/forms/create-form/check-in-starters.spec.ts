import { availableStarters, CHECK_IN_STARTERS, defaultStarterPicks, starterQuestions } from './check-in-starters';

const WORDS: Record<string, string> = {
  CHECKIN_STARTER_Q_WEEK: "Comment s'est passée votre semaine ?",
  CHECKIN_STARTER_Q_NUTRITION: 'Avez-vous suivi votre plan nutrition ?',
  CHECKIN_STARTER_OPT_PERFECT: 'Parfaitement',
  CHECKIN_STARTER_OPT_MOSTLY: 'La plupart du temps',
  CHECKIN_STARTER_OPT_PARTLY: 'Partiellement',
  CHECKIN_STARTER_OPT_NOT_AT_ALL: 'Pas du tout',
  CHECKIN_STARTER_Q_WEIGHT: 'Poids (kg)',
};
const t = (key: string) => WORDS[key] ?? key;

describe('check-in ready-made questions', () => {
  let n = 0;
  const newId = (prefix: string) => `${prefix}-${++n}`;

  it('offers every question to an empty check-in, the usual ones ticked', () => {
    const offered = availableStarters([], t);
    expect(offered.length).toBe(CHECK_IN_STARTERS.length);
    expect([...defaultStarterPicks(offered)]).toEqual(['week', 'nutrition', 'workouts', 'coach', 'weight', 'sleep', 'energy']);
  });

  it('leaves out a question the check-in already has, whatever its case and spaces', () => {
    const offered = availableStarters(['  poids   (KG) ', 'Autre chose'], t);
    expect(offered.some(s => s.id === 'weight')).toBeFalse();
    expect(offered.length).toBe(CHECK_IN_STARTERS.length - 1);
  });

  it('turns the ticked ones into ordinary questions, in the list order and the coach language', () => {
    const questions = starterQuestions(CHECK_IN_STARTERS.slice(), new Set(['weight', 'nutrition', 'sleep']), t, newId);

    expect(questions.map(q => q.type)).toEqual(['multiple-choice', 'number', 'star-rating']);
    expect(questions[0].text).toBe('Avez-vous suivi votre plan nutrition ?');
    expect(questions[0].options).toEqual(['Parfaitement', 'La plupart du temps', 'Partiellement', 'Pas du tout']);
    expect(new Set(questions[0].optionIds).size).toBe(4);
    expect(questions[1].text).toBe('Poids (kg)');
    expect(questions[1].options).toBeUndefined();
    expect(questions[1].measurement).toBe('BODYWEIGHT');
    expect(questions[0].measurement).toBeUndefined();
    expect(questions[2].maxStars).toBe(5);
    expect(new Set(questions.map(q => q.id)).size).toBe(3);
  });

  it('offers the progress photos, not ticked, as an optional photo question', () => {
    const [photos] = starterQuestions(CHECK_IN_STARTERS.slice(), new Set(['photos']), t, newId);
    expect(photos.type).toBe('progress-photo');
    expect(photos.isRequired).toBeFalse();
    expect(CHECK_IN_STARTERS.find(s => s.id === 'photos')?.picked).toBeFalse();
  });

  it('keeps the optional ones optional', () => {
    const [coach] = starterQuestions(CHECK_IN_STARTERS.slice(), new Set(['coach']), t, newId);
    expect(coach.isRequired).toBeFalse();
  });

  it('adds nothing when nothing is ticked', () => {
    expect(starterQuestions(CHECK_IN_STARTERS.slice(), new Set(), t, newId)).toEqual([]);
  });
});
