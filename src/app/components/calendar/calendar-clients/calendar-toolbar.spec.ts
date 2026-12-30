import { importProvidersFrom } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { sidebarIcons } from 'app/template/layout/sidebar/sidebar-icons';
import { Subject, of } from 'rxjs';

import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { ToastService } from 'app/service/toast.service';
import { ClientTasksService } from 'app/service/client-tasks.service';
import { WorkoutService } from 'app/service/workout.service';
import { NutritionService } from 'app/service/nutrition.service';
import { ClientService } from 'app/service/client.service';
import { ChatService } from 'app/service/chat.service';
import { ClientProfileCacheService } from 'app/service/client-profile-cache.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { KeycloakService } from 'keycloak-angular';
import { CalendarClientsComponent } from './calendar-clients.component';

/**
 * The calendar's buttons (2026-12-30): the last subject of the month shown, the help under the buttons, no « Jour »
 * (a day opens in its week).
 */
describe('CalendarClientsComponent: the buttons above the calendar', () => {
  const render = (): ComponentFixture<CalendarClientsComponent> => {
    TestBed.configureTestingModule({
      imports: [CalendarClientsComponent, FeatherModule.pick({ ...allIcons, ...sidebarIcons })],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        importProvidersFrom(TranslateModule.forRoot()),
        { provide: WorkoutService, useValue: {} },
        { provide: NutritionService, useValue: {} },
        { provide: ClientService, useValue: {} },
        { provide: ChatService, useValue: {} },
        { provide: ClientProfileCacheService, useValue: { forget: () => undefined } },
        {
          provide: CoachSettingsService,
          useValue: {
            loadConfig: () => of({}), shouldUseWorkoutFiles: () => false, shouldUseNutritionFiles: () => false,
            getWeightUnit: () => 'KG', getProgramWeeks: () => 4,
          },
        },
        {
          provide: ProgramScheduleService,
          useValue: {
            calendar: (_: string, from: string, to: string) => of({ from, to, workoutPlans: [], mealPlans: [] }),
            changed$: new Subject<void>(),
            formatDate: (date: Date) => date.toISOString().slice(0, 10),
            text: (key: string) => key,
          },
        },
        { provide: ToastService, useValue: jasmine.createSpyObj('ToastService', ['error', 'warning', 'info', 'success']) },
        { provide: ClientTasksService, useValue: { calendar: () => of({ items: [], summary: {} }) } },
        {
          provide: KeycloakService,
          useValue: {
            isLoggedIn: () => Promise.resolve(false), getToken: () => Promise.resolve(''), loadUserProfile: () => Promise.resolve({}),
            getKeycloakInstance: () => ({ profile: {}, refreshTokenParsed: { exp: 0 } }), login: () => Promise.resolve(), logout: () => Promise.resolve(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(CalendarClientsComponent);
    fixture.componentInstance.embeddedClientId = 'client-1';
    fixture.componentInstance.embeddedCoachId = 'coach-1';
    fixture.componentInstance.hideClientFilter = true;
    fixture.detectChanges();
    fixture.componentInstance.setView('month');
    fixture.detectChanges();
    return fixture;
  };

  let savedShow: string | null;
  beforeEach(() => {
    savedShow = localStorage.getItem('yo-coach.calendar-month-show');
    localStorage.removeItem('yo-coach.calendar-month-show');
  });
  afterEach(() => {
    if (savedShow === null) localStorage.removeItem('yo-coach.calendar-month-show');
    else localStorage.setItem('yo-coach.calendar-month-show', savedShow);
  });

  it('marks the only subject shown in the month as locked, with a tooltip, and frees it once another is on', () => {
    const fixture = render();
    const chips = () => [...fixture.nativeElement.querySelectorAll('.month-show__chip')] as HTMLButtonElement[];
    // The month shows the workouts alone at first.
    expect(chips()[0].classList).toContain('is-locked');
    expect(chips()[0].getAttribute('aria-disabled')).toBe('true');
    expect(chips()[0].getAttribute('title')).toBe('CALENDAR_SHOW_KEEP_ONE');
    expect(chips().slice(1).some((chip) => chip.classList.contains('is-locked'))).toBeFalse();

    chips()[0].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.monthShow).toEqual(['workout']);

    chips()[1].click();
    fixture.detectChanges();
    expect(chips().some((chip) => chip.classList.contains('is-locked'))).toBeFalse();
    expect(chips()[0].getAttribute('title')).toBeNull();
  });

  it('has no « Jour » any more: Semaine and Mois only', () => {
    const fixture = render();
    const labels = [...fixture.nativeElement.querySelectorAll('.toggle-group .toggle-button')]
      .map((button) => (button as HTMLElement).textContent?.trim());
    expect(labels).toEqual(['WEEK_VIEW', 'MONTH_VIEW']);
  });

  it('opens a day of the month in its week, « Ce jour-là » on it', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    calendar.narrow = false;
    calendar.openDay('2026-12-16');
    fixture.detectChanges();
    expect(calendar.currentView).toBe('week');
    expect(calendar.selectedDate).toBe('2026-12-16');
    expect(calendar.dayDetail?.date).toBe('2026-12-16');
    expect(fixture.nativeElement.querySelector('.day-panel')).not.toBeNull();
    // The panel of the week can be closed.
    expect(fixture.nativeElement.querySelector('.day-panel__actions .icon-button')).not.toBeNull();
  });

  it('on a phone, « Voir le détail du jour » opens the week on the day touched (not closed by the same day)', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    calendar.narrow = true;
    calendar.openDay('2026-12-16');
    expect(calendar.currentView).toBe('month');
    expect(calendar.selectedDate).toBe('2026-12-16');
    calendar.openDayInWeek('2026-12-16');
    fixture.detectChanges();
    expect(calendar.currentView).toBe('week');
    expect(calendar.dayDetail?.date).toBe('2026-12-16');
  });

  it('turns a place saved by the old « Jour » view into its week with the day open', () => {
    const saved = sessionStorage.getItem('yo-coach.calendar-place');
    sessionStorage.setItem('yo-coach.calendar-place', JSON.stringify({
      client: 'client-1', type: 'workout', view: 'day', date: '2026-12-16', at: Date.now(),
    }));
    try {
      const fixture = render();
      const calendar = fixture.componentInstance as unknown as { placeRestored: boolean; restorePlace(): void };
      // render() already read it (and went to the month): read it again from a fresh state.
      sessionStorage.setItem('yo-coach.calendar-place', JSON.stringify({
        client: 'client-1', type: 'workout', view: 'day', date: '2026-12-16', at: Date.now(),
      }));
      calendar.placeRestored = false;
      calendar.restorePlace();
      expect(fixture.componentInstance.currentView).toBe('week');
      expect(fixture.componentInstance.selectedDate).toBe('2026-12-16');
    } finally {
      if (saved === null) sessionStorage.removeItem('yo-coach.calendar-place');
      else sessionStorage.setItem('yo-coach.calendar-place', saved);
    }
  });

  it('opens the help right under the buttons, and closes it with « ? »', () => {
    const fixture = render();
    fixture.componentInstance.helpOpen = false;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cal-help')).toBeNull();

    (fixture.nativeElement.querySelector('.help-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const help = fixture.nativeElement.querySelector('.cal-help') as HTMLElement;
    expect(help).not.toBeNull();
    expect(help.previousElementSibling?.classList).toContain('week-tools');
    expect(help.querySelector('.cal-legend')).not.toBeNull();
    // Once only: no second legend at the foot of the month.
    expect(fixture.nativeElement.querySelectorAll('.cal-legend').length).toBe(1);

    (fixture.nativeElement.querySelector('.help-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cal-help')).toBeNull();
  });
});
