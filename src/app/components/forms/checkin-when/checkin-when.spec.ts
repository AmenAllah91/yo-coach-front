import { FormSelectionModalComponent } from '../../clients/profil-client/form-selection-modal/form-selection-modal.component';
import {
  defaultWhen, firstSend, pausedKeepsClients, pausedTextKey, whenError, whenProblem, whenFromSchedule, whenLine, whenRequest,
  whenSentence,
} from './checkin-when';

/** « Quand ? » (2026-12-22): one question, one sentence, the same rules as the server. */
describe('checkin-when', () => {
  const FR: Record<string, string> = {
    'CIWHEN.S_WEEKLY': '{{who}} recevra « {{title}} » chaque {{day}} à {{time}}, à partir du {{first}}.',
    'CIWHEN.S_ONCE': '{{who}} recevra « {{title}} » le {{date}} à {{time}}, une seule fois.',
    'CIWHEN.S_NOW': '{{who}} recevra « {{title}} » tout de suite.',
    'CIWHEN.S_DEADLINE': 'À remplir avant le {{date}} au soir.',
    'CIWHEN.S_DEADLINE_REPEAT': 'À chaque fois, 2 jours pour le remplir.',
    'CIWHEN.S_STOP': "Vous pouvez l'arrêter à tout moment.",
    'CIWHEN.L_WEEKLY': 'Chaque {{day}} à {{time}}',
    'CIWHEN.L_MONTHLY_END': 'Le dernier jour de chaque mois à {{time}}',
    'CIWHEN.P_OPEN_ONE': '{{who}} a déjà ce questionnaire à remplir : rien de plus n\'est envoyé.',
    'CIWHEN.P_OPEN': '{{count}} client(s) l\'ont déjà à remplir.',
    'CIWHEN.P_OTHER': '{{count}} envoi(s) n\'ont pas pu être faits.',
    'CIWHEN.S_PAUSED': 'Il partira quand votre compte sera débloqué.',
    'CIWHEN.CLIENT_TIME': '(heure de {{who}})',
    'CIWHEN.L_ONCE': 'Une seule fois, le {{date}} à {{time}}',
  };
  const translate: any = {
    instant: (key: string, params: Record<string, unknown> = {}) =>
      (FR[key] ?? key).replace(/{{(\w+)}}/g, (_, name) => String(params[name] ?? '')),
  };
  // A Wednesday, 10 h.
  const NOW = new Date(2026, 11, 23, 10, 0);

  it('says what will happen, day, hour, first send and deadline', () => {
    const when = { ...defaultWhen(NOW), choice: 'WEEKLY' as const, weekday: 'MON' as const };
    const text = whenSentence(translate, when, 'Julie', 'Bilan hebdo', 'fr', NOW);
    expect(text).toContain('Julie recevra « Bilan hebdo » chaque lundi à 8 h, à partir du lundi 28 décembre.');
    expect(text).toContain('2 jours');
    expect(text).toContain('arrêter');

    const now = whenSentence(translate, { ...when, choice: 'NOW' }, 'Julie', 'Bilan', 'fr', NOW);
    expect(now).toContain('tout de suite');
    expect(now).toContain('vendredi 25 décembre');
  });

  it('first send of a weekly rhythm is the next such day, today if not passed', () => {
    const wednesday = { ...defaultWhen(NOW), choice: 'WEEKLY' as const, weekday: 'WED' as const };
    expect(firstSend({ ...wednesday, time: '18:00' }, NOW).getDate()).toBe(23);
    expect(firstSend(wednesday, NOW).getDate()).toBe(30); // 8 h already passed
  });

  it('sends the server a mode, never the template rhythm', () => {
    const base = defaultWhen(NOW);
    expect(whenRequest({ ...base, choice: 'NOW' })).toEqual({ mode: 'NOW' });
    expect(whenRequest({ ...base, choice: 'ONCE', date: '2026-12-24' }))
      .toEqual({ mode: 'ONCE', dueDate: '2026-12-24', sendTime: '08:00' });
    expect(whenRequest({ ...base, choice: 'BIWEEKLY', weekday: 'THU' }))
      .toEqual({ mode: 'REPEAT', schedule: { frequency: 'BIWEEKLY', time: '08:00', daysOfWeek: ['THU'] } });
    expect(whenRequest({ ...base, choice: 'MONTHLY', monthDay: 'END' }))
      .toEqual({ mode: 'REPEAT', schedule: { frequency: 'MONTHLY', time: '08:00', monthlyMode: 'END' } });
  });

  it('refuses a day already passed', () => {
    expect(whenError({ ...defaultWhen(NOW), choice: 'ONCE', date: '2026-12-22' }, NOW)).toBe('CIWHEN.ERR_PAST');
    expect(whenError({ ...defaultWhen(NOW), choice: 'ONCE', date: '' }, NOW)).toBe('CIWHEN.ERR_DAY');
    expect(whenError({ ...defaultWhen(NOW), choice: 'WEEKLY' }, NOW)).toBeNull();
  });

  it('« Modifier » opens with the answer the send has', () => {
    const weekly = whenFromSchedule({ frequency: 'WEEKLY', time: '09:30:00', daysOfWeek: ['FRI'] }, null, NOW);
    expect(weekly.choice).toBe('WEEKLY');
    expect(weekly.weekday).toBe('FRI');
    expect(weekly.time).toBe('09:30');
    const once = whenFromSchedule(null, new Date(2026, 11, 26, 8, 0).toISOString(), NOW);
    expect(once.choice).toBe('ONCE');
    expect(once.date).toBe('2026-12-26');
  });

  it('a planned line says the rhythm in plain words', () => {
    expect(whenLine(translate, { frequency: 'WEEKLY', time: '08:00', daysOfWeek: ['MON'] }, null, true, 'fr'))
      .toBe('Chaque lundi à 8 h');
    expect(whenLine(translate, { frequency: 'MONTHLY', time: '18:30', monthlyMode: 'END' }, null, true, 'fr'))
      .toBe('Le dernier jour de chaque mois à 18 h 30');
  });

  it('the client file window sends the answer with the check-in', () => {
    const modal = new FormSelectionModalComponent({} as any, translate);
    modal.fullName = 'Julie Martin';
    const raw = { id: 'f1', title: 'Bilan', schedule: { frequency: 'MONTHLY', monthlyMode: 'START', time: '10:00' } } as any;
    modal.selectForm({ id: 'f1', name: 'Bilan', raw } as any);
    expect(modal.firstName).toBe('Julie');
    expect(modal.when.choice).toBe('MONTHLY');
    const sent: any[] = [];
    modal.assignForm.subscribe((v) => sent.push(v));
    modal.when = { ...modal.when, choice: 'NOW' };
    modal.assign();
    expect(sent[0].when).toEqual({ mode: 'NOW' });
  });
  // A zone whose clock is never the browser's.
  const OTHER_ZONE = new Date().getTimezoneOffset() === -840 ? 'Pacific/Honolulu' : 'Pacific/Kiritimati';

  it('paused sends: the sentence says it leaves once unblocked, the banner says why (2026-12-22)', () => {
    const when = { ...defaultWhen(NOW), choice: 'WEEKLY' as const, weekday: 'MON' as const };
    const text = whenSentence(translate, when, 'Julie', 'Bilan', 'fr', NOW, { paused: true });
    expect(text).toContain('chaque lundi à 8 h');
    expect(text.endsWith('Il partira quand votre compte sera débloqué.')).toBeTrue();
    expect(whenSentence(translate, when, 'Julie', 'Bilan', 'fr', NOW)).not.toContain('débloqué');
    expect(pausedTextKey('READ_ONLY')).toBe('CIWHEN.PAUSED_READ_ONLY');
    expect(pausedTextKey('PLAN')).toBe('CIWHEN.PAUSED_PLAN');
    expect(pausedTextKey(null)).toBe('CIWHEN.PAUSED_PLAN');
    expect(pausedKeepsClients('READ_ONLY')).toBeTrue();
    expect(pausedKeepsClients('PLAN')).toBeFalse();
  });

  it("the hour is the client's: « (heure de Julie) » when the clocks differ", () => {
    const when = { ...defaultWhen(NOW), choice: 'WEEKLY' as const, weekday: 'MON' as const };
    expect(whenSentence(translate, when, 'Julie', 'Bilan', 'fr', NOW, { clientTimeZone: OTHER_ZONE }))
      .toContain('chaque lundi à 8 h (heure de Julie), à partir');
    const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(whenSentence(translate, when, 'Julie', 'Bilan', 'fr', NOW, { clientTimeZone: mine })).not.toContain('heure de');

    // A send made once: the client's day and hour.
    const once = whenLine(translate, null, '2026-12-15T07:00:00Z', false, 'fr', 'America/Montreal', 'Julie');
    expect(once).toContain('15 décembre à 2 h');
    expect(whenFromSchedule(null, '2026-12-15T07:00:00Z', NOW, 'Africa/Tunis').time).toBe('08:00');
    expect(whenLine(translate, { frequency: 'WEEKLY', time: '08:00', daysOfWeek: ['MON'] }, null, true, 'fr', OTHER_ZONE, 'Julie'))
      .toBe('Chaque lundi à 8 h');
  });

  it('says in plain words what the server refused', () => {
    expect(whenProblem(translate, { errors: [] }, 'Julie')).toBeNull();
    expect(whenProblem(translate, { errors: [{ reason: 'ALREADY_OPEN' }] }, 'Julie'))
      .toBe("Julie a déjà ce questionnaire à remplir : rien de plus n'est envoyé.");
    expect(whenProblem(translate, { errors: [{ reason: 'ALREADY_OPEN' }, { reason: 'ERROR' }] }, ''))
      .toBe("1 client(s) l'ont déjà à remplir. 1 envoi(s) n'ont pas pu être faits.");
  });
});
