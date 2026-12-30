import { importProvidersFrom } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { sidebarIcons } from 'app/template/layout/sidebar/sidebar-icons';
import { Subject, of, throwError } from 'rxjs';

import { ProgramScheduleService } from 'app/service/program-schedule.service';
import { ToastService } from 'app/service/toast.service';
import { ClientTasksService } from 'app/service/client-tasks.service';
import { WorkoutService } from 'app/service/workout.service';
import { NutritionService } from 'app/service/nutrition.service';
import { ClientService } from 'app/service/client.service';
import { ChatService } from 'app/service/chat.service';
import { ClientProfileCacheService } from 'app/service/client-profile-cache.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { MealplanDayService } from 'app/service/mealplan-day.service';
import { KeycloakService } from 'keycloak-angular';
import { CalendarClientsComponent } from './calendar-clients.component';

/**
 * 2026-12-30: a workout card the client did (or a past one) opens what the client did — their note, the feeling and the
 * note of each exercise, « Répondre » — not the editor, which shows none of it. A day to come still opens the editor.
 */
describe('CalendarClientsComponent: a workout done opens what the client did', () => {
  const iso = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const day = (date: string, extra: any = {}) => ({
    id: 'd1', dayNumber: 1, date, status: 'COMPLETED', overallWorkoutNote: 'Genou raide',
    workoutSessions: [{ exercises: [{ id: 'squat', name: 'Squat', sets: [{ setNumber: 1, reps: 8 }] }] }],
    clientExerciseLogs: [{ exerciseId: 'squat', note: 'Trop lourd', sets: [{ setNumber: 1, reps: 8, status: 'COMPLETED' }] }],
    ...extra,
  });
  const card = (date: string, extra: any = {}) => ({
    id: 'd1', title: 'Force', date, programId: 'p1', programName: 'Force', dayNumber: 1, sessions: [],
    done: true, raw: day(date), ...extra,
  });

  let getWorkoutById: jasmine.Spy;
  let chat: jasmine.SpyObj<ChatService>;

  const render = (): ComponentFixture<CalendarClientsComponent> => {
    getWorkoutById = jasmine.createSpy('getWorkoutById').and.returnValue(of({
      id: 'p1', name: 'Force', startDate: iso(-3), workoutDays: [day(iso(-3))],
    }));
    chat = jasmine.createSpyObj('ChatService', ['openPanelWithClient']);
    TestBed.configureTestingModule({
      imports: [CalendarClientsComponent, FeatherModule.pick({ ...allIcons, ...sidebarIcons })],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        importProvidersFrom(TranslateModule.forRoot()),
        { provide: WorkoutService, useValue: { getWorkoutById } },
        { provide: NutritionService, useValue: {} },
        { provide: ClientService, useValue: {} },
        { provide: ChatService, useValue: chat },
        { provide: ClientProfileCacheService, useValue: { forget: () => undefined } },
        { provide: MealplanDayService, useValue: { getMealPhotoUrl: () => of(null) } },
        {
          provide: CoachSettingsService,
          useValue: {
            loadConfig: () => of({}), shouldUseWorkoutFiles: () => false, shouldUseNutritionFiles: () => false,
            getWeightUnit: () => 'KG', getProgramWeeks: () => 4, convertWeightFromKg: (v: any) => v, formatNumber: (v: any) => String(v),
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
    return fixture;
  };

  afterEach(() => (document.body.style.overflow = ''));

  it('a workout the client did: the report opens, with the client\'s note and « Répondre »', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    const editor = spyOn(calendar, 'openDayWindow');

    calendar.onCardClick('workout', iso(-3), card(iso(-3)) as any);
    fixture.detectChanges();

    expect(editor).not.toHaveBeenCalled();
    expect(getWorkoutById).toHaveBeenCalledWith('p1', true, true);
    expect(calendar.report?.workout?.overallNote).toBe('Genou raide');
    const dialog = fixture.nativeElement.querySelector('.activity-modal--detail') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain('Genou raide');
    expect(dialog.textContent).toContain('Trop lourd');
    expect(dialog.querySelectorAll('.activity-reply').length).toBe(2);
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('« Répondre » opens the chat on the client with the note quoted, and closes the report', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    calendar.onCardClick('workout', iso(-3), card(iso(-3)) as any);
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.activity-note .activity-reply') as HTMLButtonElement).click();

    expect(chat.openPanelWithClient).toHaveBeenCalledWith('client-1', 'CALENDAR_REPLY_QUOTE\n\n');
    expect(calendar.report).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('« Voir dans l\'éditeur » opens the day\'s window, as the card did before', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    const editor = spyOn(calendar, 'openDayWindow');
    const item = card(iso(-3));
    calendar.onCardClick('workout', iso(-3), item as any);
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.activity-detail-edit') as HTMLButtonElement).click();

    expect(editor).toHaveBeenCalledWith('workout', item as any);
    expect(calendar.report).toBeNull();
  });

  it('a past workout never logged opens the report too (what was planned, « Envoyer un message »)', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    const editor = spyOn(calendar, 'openDayWindow');
    calendar.onCardClick('workout', iso(-3), card(iso(-3), { done: false }) as any);
    expect(editor).not.toHaveBeenCalled();
    expect(calendar.report).not.toBeNull();
  });

  it('a workout to come still opens the editor', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    const editor = spyOn(calendar, 'openDayWindow');
    const item = card(iso(2), { done: false });
    calendar.onCardClick('workout', iso(2), item as any);
    expect(editor).toHaveBeenCalledWith('workout', item as any);
    expect(getWorkoutById).not.toHaveBeenCalled();
    expect(calendar.report).toBeNull();
  });

  it('a rest day does not open a report', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    expect(calendar.opensReport(card(iso(-3), { restDay: true }) as any)).toBeFalse();
    expect(calendar.opensReport(card(iso(-3), { emptyDay: true }) as any)).toBeFalse();
  });

  it('the program cannot be read: a message in the window, nothing else', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    getWorkoutById.and.returnValue(throwError(() => new Error('offline')));
    calendar.onCardClick('workout', iso(-3), card(iso(-3)) as any);
    expect(calendar.report?.notice).toBe('CLIENT_PROGRAMS.DAY_PREVIEW_FAILED');
    expect(calendar.report?.loading).toBeFalse();
  });

  it('Échap closes the report first', () => {
    const fixture = render();
    const calendar = fixture.componentInstance;
    calendar.onCardClick('workout', iso(-3), card(iso(-3)) as any);
    calendar.onEscape();
    expect(calendar.report).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });
});
