import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { BehaviorSubject, of } from 'rxjs';
import { AuthService } from '@config/auth.service';
import { WorkoutService } from 'app/service/workout.service';
import { NutritionService } from 'app/service/nutrition.service';
import { ChatService } from 'app/service/chat.service';
import { UsersService } from 'app/service/users.service';
import { ChatUnreadService } from 'app/service/chat-unread.service';
import { ClientTasksService } from 'app/service/client-tasks.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { DocumentService } from 'app/service/document.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { ProgramPauseState } from 'app/service/program-pause.state';
import { TeamSpaceService } from 'app/service/team-space.service';
import { AssignmentsApiService } from 'app/components/forms/services/assignments-api.service';
import { ClientDashboardComponent } from './client-dashboard.component';

function iso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** The client's Home inside « Voir comme mon client » (2026-12-30): his data, read as his coach, nothing written. */
describe('ClientDashboardComponent, in the coach\'s preview', () => {
  const today = iso(new Date());
  const habit = { id: 'h1', occurrenceId: 'o1', itemType: 'HABIT', title: 'Eau', date: today, status: 'UPCOMING', reminderEnabled: false, allowClientComment: false };
  let assignments: jasmine.SpyObj<AssignmentsApiService>;
  let tasks: jasmine.SpyObj<ClientTasksService>;
  let chat: jasmine.SpyObj<ChatService>;
  let workouts: jasmine.SpyObj<WorkoutService>;
  let auth: jasmine.SpyObj<AuthService>;
  let paused: BehaviorSubject<boolean>;

  async function home(inputs: Partial<ClientDashboardComponent> = {}) {
    assignments = jasmine.createSpyObj('AssignmentsApiService', ['pageOwnerAssignmentsByAssigneeIdStatuses', 'pageMyAssignments', 'markFeedbackSeen']);
    assignments.pageOwnerAssignmentsByAssigneeIdStatuses.and.returnValue(of({ content: [] } as any));
    assignments.pageMyAssignments.and.returnValue(of({ content: [] } as any));
    tasks = jasmine.createSpyObj('ClientTasksService', ['calendar', 'setHabitCompletion']);
    tasks.calendar.and.returnValue(of({ items: [habit] } as any));
    chat = jasmine.createSpyObj('ChatService', ['getConversations']);
    workouts = jasmine.createSpyObj('WorkoutService', ['getWorkoutPlansByClient']);
    workouts.getWorkoutPlansByClient.and.returnValue(of([]));
    auth = jasmine.createSpyObj('AuthService', ['getCurrentUserDetails']);
    auth.getCurrentUserDetails.and.resolveTo({ id: 'coach1', username: 'k', firstName: 'Karim', lastName: 'Ben Salah', email: '' });
    paused = new BehaviorSubject(true);
    await TestBed.configureTestingModule({
      imports: [ClientDashboardComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: WorkoutService, useValue: workouts },
        { provide: NutritionService, useValue: { getNutritionPlanByClientId: () => of([]) } },
        { provide: ChatService, useValue: chat },
        { provide: UsersService, useValue: {} },
        { provide: ChatUnreadService, useValue: { unreadCounts$: of(new Map([['x', 4]])) } },
        { provide: ClientTasksService, useValue: tasks },
        { provide: CoachSettingsService, useValue: { getConfigForCoach: () => of({ publicProfile: null }) } },
        { provide: DocumentService, useValue: { freshUrl: (url: string) => url, refreshStoredFileUrl: (url: string) => of(url) } },
        { provide: AssignmentsApiService, useValue: assignments },
        { provide: ClientThemeService, useValue: { ensureLoaded: () => undefined } },
        { provide: ProgramPauseState, useValue: { paused$: paused } },
        { provide: TeamSpaceService, useValue: { isTeamSpace: () => false } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ClientDashboardComponent);
    Object.assign(fixture.componentInstance, { previewMode: true, previewClientId: 'c1', previewFirstName: 'Sara', ...inputs });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, c: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('reads this client\'s plan and check-ins as his coach, never the account signed in', async () => {
    const { c } = await home();
    expect(c.clientId).toBe('c1');
    expect(c.greeting).toContain('Sara');
    expect(workouts.getWorkoutPlansByClient).toHaveBeenCalledWith('c1');
    expect(tasks.calendar).toHaveBeenCalledWith('c1', today, today, true);
    expect(assignments.pageOwnerAssignmentsByAssigneeIdStatuses).toHaveBeenCalledWith(0, 20, 'assignedAt', 'DESC', 'c1', [], undefined, true, true);
    expect(assignments.pageMyAssignments).not.toHaveBeenCalled();
    expect(chat.getConversations).not.toHaveBeenCalled();
  });

  it('the coach card shows the coach looking (no plan), without his own unread messages', async () => {
    const { c } = await home();
    expect(c.displayCoachName).toBe('Karim Ben Salah');
    expect(c.unreadMessages).toBe(0);
  });

  it('never shows the coach\'s own pause, the mood of the day nor the payments', async () => {
    const { c, el } = await home();
    expect(c.programsPaused).toBeFalse();
    expect(el.querySelector('app-mood-of-the-day')).toBeNull();
    expect(el.querySelector('app-payment-banner')).toBeNull();
  });

  it('writes nothing: a habit is not ticked, a comment is not marked read', async () => {
    const { c } = await home();
    c.toggleHabit(habit as any);
    c.feedbackSeen({ id: 'a1' } as any);
    expect(tasks.setHabitCompletion).not.toHaveBeenCalled();
    expect(assignments.markFeedbackSeen).not.toHaveBeenCalled();
  });

  it('a card opens the matching part of the preview instead of leaving the page', async () => {
    const { c } = await home();
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    const opened: string[] = [];
    c.previewOpen.subscribe((target) => opened.push(target));
    c.openWorkout();
    c.openNutrition();
    c.seeAllTasks();
    c.openCheckIn();
    c.openCoachConversation();
    c.openTask({ ...habit, formAssignmentId: 'a1' } as any);
    expect(opened).toEqual(['workouts', 'nutrition', 'tasks', 'checkins', 'chat', 'checkins']);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('leaves out the nutrition and the tasks turned off for this client', async () => {
    const { c, el } = await home({ hideNutrition: true, hideTasks: true });
    expect(c.tasks).toEqual([]);
    expect(el.querySelector('.no-nutrition-card')).toBeNull();
    expect(el.querySelector('.tasks-head')).toBeNull();
  });
});
