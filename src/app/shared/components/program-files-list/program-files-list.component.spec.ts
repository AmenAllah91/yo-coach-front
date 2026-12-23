import { OverviewItem, ProgramOverview } from '@shared/models/program-schedule';
import { fileRows, ProgramFilesListComponent } from './program-files-list.component';

/** Audit PDF/Excel 2026-11-23, lot 3: the « Fichiers » tab takes the file programs out of the overview, once each. */
describe('fileRows', () => {
  const item = (id: string, file: boolean, status: OverviewItem['status']): OverviewItem => ({
    id, name: id, startDate: '2026-11-02', endDate: '2026-11-29', stoppedAt: null, file, fileKind: file ? 'PDF' : null,
    totalDays: 28, readyDays: 0, doneDays: 0, weeks: 4, status,
  });

  it('keeps only the files, current, next, upcoming and finished, without duplicates', () => {
    const current = item('pdf-now', true, 'CURRENT');
    const overview = {
      type: 'WORKOUT', today: '2026-11-12', lastActivity: null, alerts: [],
      current: { program: current, week: 2, weeks: 4, doneThisWeek: 0, plannedThisWeek: 0, days: [] },
      next: { program: item('app-next', false, 'UPCOMING'), firstWeekReady: 0, firstWeekDays: 0 },
      upcoming: [item('app-next', false, 'UPCOMING'), item('xls-later', true, 'UPCOMING')],
      finished: [item('pdf-old', true, 'FINISHED'), item('app-old', false, 'FINISHED')],
      upcomingCount: 2, finishedCount: 2,
    } as unknown as ProgramOverview;

    const rows = fileRows(overview, 'WORKOUT');
    expect(rows.map(row => row.item.id)).toEqual(['pdf-now', 'xls-later', 'pdf-old']);
    expect(rows.every(row => row.kind === 'WORKOUT')).toBeTrue();
    expect(fileRows(null, 'NUTRITION')).toEqual([]);
  });
});

/** Audit PDF/Excel 2026-12-23: no more « X jours faits sur Y » (Y counted the rest days). */
describe('ProgramFilesListComponent.doneLabel', () => {
  const texts: Record<string, string> = {
    'PROGRAM_FILES.NO_DONE_YET': 'Rien', 'PROGRAM_FILES.DONE_ONE': '1 jour fait',
    'PROGRAM_FILES.DONE_MANY': '{{done}} jours faits', 'PROGRAM_FILES.DONE_THIS_WEEK': '{{count}} cette semaine',
  };
  const translate = {
    instant: (key: string, params: Record<string, unknown> = {}) =>
      Object.entries(params).reduce((text, [name, value]) => text.replace(`{{${name}}}`, String(value)), texts[key]),
  };
  const list = new ProgramFilesListComponent(null as any, null as any, null as any, null as any, translate as any);
  const row = (doneDays: number, status: OverviewItem['status'], doneThisWeek?: number) => ({
    kind: 'WORKOUT' as const,
    item: {
      id: 'f', name: 'f', startDate: '2026-11-02', endDate: '2026-11-29', stoppedAt: null, file: true, fileKind: 'PDF',
      totalDays: 28, readyDays: 0, doneDays, weeks: 4, status, doneThisWeek,
    } as OverviewItem,
  });

  it('says the days done and those of this week, never « sur 28 »', () => {
    expect(list.doneLabel(row(5, 'CURRENT', 2))).toBe('5 jours faits · 2 cette semaine');
    expect(list.doneLabel(row(1, 'CURRENT', 0))).toBe('1 jour fait · 0 cette semaine');
    expect(list.doneLabel(row(9, 'FINISHED'))).toBe('9 jours faits');
    expect(list.doneLabel(row(0, 'CURRENT', 0))).toBe('Rien');
  });
});

/** 2026-12-23: « Ouvert par le client le 12 déc. », said only when the server tells it. */
describe('ProgramFilesListComponent.openedLabel', () => {
  const translate = {
    currentLang: 'fr',
    instant: (key: string, params: Record<string, unknown> = {}) => (key === 'PROGRAM_FILES.OPENED_ON' ? `Ouvert le ${params['date']}` : key),
  };
  const list = new ProgramFilesListComponent(null as any, null as any, null as any, null as any, translate as any);
  const row = (extra: Partial<OverviewItem>) => ({
    kind: 'WORKOUT' as const,
    item: { id: 'f', name: 'f', startDate: '2026-12-01', endDate: null, stoppedAt: null, file: true, fileKind: 'PDF',
      totalDays: 0, readyDays: 0, doneDays: 0, weeks: 4, status: 'CURRENT', ...extra } as OverviewItem,
  });

  it('says when the client opened it, that he never did, or nothing on an older server', () => {
    expect(list.openedLabel(row({ fileLastOpenedAt: '2026-12-12T10:00:00Z' }))).toMatch(/^Ouvert le 12 déc/);
    expect(list.openedLabel(row({ fileLastOpenedAt: null }))).toBe('PROGRAM_FILES.NOT_OPENED_YET');
    expect(list.openedLabel(row({}))).toBe('');
  });
});
