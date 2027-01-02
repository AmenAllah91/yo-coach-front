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

/** The « Fichiers » view of the calendar follows the coach's PDF / Excel settings (2026-12-07). */
describe('CalendarClientsComponent: « Fichiers » only when the settings turn files on', () => {
  let workoutFiles: boolean;
  let nutritionFiles: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let mealPlans: any[] = [];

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
            loadConfig: () => of({}),
            shouldUseWorkoutFiles: () => workoutFiles,
            shouldUseNutritionFiles: () => nutritionFiles,
          },
        },
        {
          provide: ProgramScheduleService,
          useValue: {
            calendar: (_: string, from: string, to: string) => of({ from, to, workoutPlans: [], mealPlans }),
            changed$: new Subject<void>(),
            formatDate: (date: Date) => date.toISOString().slice(0, 10),
            text: (key: string) => key,
          },
        },
        { provide: ToastService, useValue: jasmine.createSpyObj('ToastService', ['error', 'warning', 'info', 'success']) },
        { provide: ClientTasksService, useValue: { calendar: () => of({ items: [], summary: {} }) } },
        {
          // No sign-in in a test (the team space reads the account through it).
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

  const filesButton = (fixture: ComponentFixture<CalendarClientsComponent>) =>
    fixture.nativeElement.querySelector('.toggle-button--files') as HTMLButtonElement | null;

  beforeEach(() => (mealPlans = []));

  it('hides « Fichiers » when files are off for training and nutrition', () => {
    workoutFiles = false;
    nutritionFiles = false;
    const fixture = render();
    expect(filesButton(fixture)).toBeNull();
    // Semaine / Mois stay (no « Jour » since 2026-12-30).
    expect(fixture.nativeElement.querySelectorAll('.toggle-group .toggle-button').length).toBe(2);
  });

  it('shows « Fichiers » when files are on for one type, and lists only that type', () => {
    workoutFiles = false;
    nutritionFiles = true;
    const fixture = render();
    expect(filesButton(fixture)).not.toBeNull();
    expect(fixture.componentInstance.fileKinds).toEqual(['NUTRITION']);
  });

  it('shows « Fichiers » for both types when both are on', () => {
    workoutFiles = true;
    nutritionFiles = true;
    const fixture = render();
    expect(filesButton(fixture)).not.toBeNull();
    expect(fixture.componentInstance.fileKinds).toEqual(['WORKOUT', 'NUTRITION']);
  });

  // Audit PDF/Excel du calendrier 2026-12-25, point 3.
  it('keeps « Fichiers » when files are off but the client still has a file, without offering an import', () => {
    workoutFiles = false;
    nutritionFiles = false;
    mealPlans = [{ id: 'file-1', name: 'Sèche', nutritionPlanMode: 'FILE', resourceType: 'PDF', fileName: 'nutrition-programs/c/x/a.pdf',
      startDate: '2020-01-06', endDate: '2099-12-27', mealDays: [] }];
    const fixture = render();
    fixture.detectChanges();
    expect(filesButton(fixture)).not.toBeNull();
    expect(fixture.componentInstance.fileKinds).toEqual(['NUTRITION']);
    expect(fixture.componentInstance.importKinds).toEqual([]);
  });
});
