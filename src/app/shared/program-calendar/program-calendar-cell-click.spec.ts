import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ProgramCalendarComponent } from './program-calendar.component';
import { CalendarCell, CalendarWeek } from './program-calendar.model';

/** 2026-12-30: a click anywhere in a day's box opens the day, not only on its card. */
describe('ProgramCalendarComponent · clic sur toute la case du jour', () => {
  const cell = (day: string): CalendarCell<string> => ({
    day, index: 0, tone: 'planned', title: 'Force', meta: '', status: 'Prévue', icon: 'clock', date: '28 déc.',
    today: false, past: false, locked: false, movable: true, rest: false, hasContent: true, lines: [],
  });
  const week = (): CalendarWeek<string> => ({
    number: 1, title: 'Semaine 1', range: '', filled: 1, days: ['d1'], pad: [], cells: [cell('d1')],
    current: true, locked: false, progress: 0, progressText: '',
  });

  async function render() {
    await TestBed.configureTestingModule({
      imports: [ProgramCalendarComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
    }).compileComponents();
    const fixture = TestBed.createComponent(ProgramCalendarComponent<string>);
    fixture.componentInstance.single = true;
    fixture.componentInstance.weeks = [week()];
    fixture.componentInstance.columns = ['Lundi'];
    fixture.componentInstance.menuItems = () => [{ type: 'edit', label: 'Modifier', icon: 'edit-2' }];
    fixture.detectChanges();
    const opened: string[] = [];
    fixture.componentInstance.openDay.subscribe((day) => opened.push(day));
    return { fixture, opened, el: fixture.nativeElement as HTMLElement };
  }

  it('opens the day from its date, above the card', async () => {
    const { el, opened } = await render();
    (el.querySelector('.wcal__date') as HTMLElement).click();
    expect(opened).toEqual(['d1']);
  });

  it('opens the day from the box itself', async () => {
    const { el, opened } = await render();
    (el.querySelector('.wcal__cell:not(.is-out)') as HTMLElement).click();
    expect(opened).toEqual(['d1']);
  });

  it('opens the day once from the card (no second opening from the box)', async () => {
    const { el, opened } = await render();
    (el.querySelector('.wr-card') as HTMLElement).click();
    expect(opened).toEqual(['d1']);
  });

  it('does not open the day from its ⋮ menu', async () => {
    const { el, opened } = await render();
    (el.querySelector('.wcal__kebab') as HTMLElement).click();
    expect(opened).toEqual([]);
  });
});
