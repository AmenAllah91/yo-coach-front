import { importProvidersFrom } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { CoachSettingsService } from 'app/service/coach-settings.service';
import { MealplanDayService } from 'app/service/mealplan-day.service';
import { ClientActivityDetailComponent } from './client-activity-detail.component';
import { WorkoutActivity, buildWorkoutActivities } from './client-activity';

/** 2026-12-30: « Répondre » under what the client wrote, « Voir dans l'éditeur » from the calendar. */
describe('ClientActivityDetailComponent: replying to the client', () => {
  const workout = (day: any = {}): WorkoutActivity => {
    const [activity] = buildWorkoutActivities([{
      id: 'p1', name: 'Force', startDate: '2026-12-10',
      workoutDays: [{
        id: 'd1', dayNumber: 1, date: '2026-12-10', status: 'COMPLETED', clientCompletionMode: 'TRACKED',
        workoutElapsedSeconds: 1800, overallWorkoutNote: 'Bonne séance, genou un peu raide',
        workoutSessions: [{ exercises: [{ id: 'squat', name: 'Squat', sets: [{ setNumber: 1, reps: 8 }] }] }],
        clientExerciseLogs: [{ exerciseId: 'squat', difficulty: 'HARD', note: 'Trop lourd', sets: [{ setNumber: 1, reps: 8, weight: 60, status: 'COMPLETED' }] }],
        ...day,
      }],
    }]);
    return activity;
  };

  const render = (inputs: Partial<ClientActivityDetailComponent>): ComponentFixture<ClientActivityDetailComponent> => {
    TestBed.configureTestingModule({
      imports: [ClientActivityDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        importProvidersFrom(TranslateModule.forRoot()),
        {
          provide: CoachSettingsService,
          useValue: { getWeightUnit: () => 'kg', convertWeightFromKg: (v: any) => v, formatNumber: (v: any) => String(v) },
        },
        { provide: MealplanDayService, useValue: { getMealPhotoUrl: () => of(null) } },
      ],
    });
    const fixture = TestBed.createComponent(ClientActivityDetailComponent);
    Object.assign(fixture.componentInstance, inputs);
    fixture.detectChanges();
    return fixture;
  };

  const replies = (fixture: ComponentFixture<ClientActivityDetailComponent>) =>
    [...fixture.nativeElement.querySelectorAll('.activity-reply')] as HTMLButtonElement[];

  it('shows no « Répondre » where the host has no chat to open', () => {
    const fixture = render({ workout: workout() });
    expect(replies(fixture).length).toBe(0);
  });

  it('puts « Répondre » under the client\'s note and under an exercise\'s note, each quoting its text', () => {
    const fixture = render({ workout: workout(), canReply: true });
    const drafts: string[] = [];
    fixture.componentInstance.reply.subscribe((draft: string) => drafts.push(draft));

    expect(replies(fixture).length).toBe(2);
    replies(fixture).forEach((button) => button.click());

    expect(drafts.length).toBe(2);
    // The keys come back as they are (no translations loaded): the overall note, then the exercise with its name.
    expect(drafts[0]).toBe('CALENDAR_REPLY_QUOTE\n\n');
    expect(drafts[1]).toBe('CALENDAR_REPLY_QUOTE_ON\n\n');
  });

  it('quotes the client\'s words with the day and the exercise', () => {
    const fixture = render({ workout: workout(), canReply: true });
    const translate = (fixture.componentInstance as any).translate;
    const instant = spyOn(translate, 'instant').and.callThrough();
    fixture.componentInstance.replyTo(new Date(2026, 11, 10), '  Trop lourd ', 'Squat');
    const [key, params] = instant.calls.mostRecent().args as [string, any];
    expect(key).toBe('CALENDAR_REPLY_QUOTE_ON');
    expect(params).toEqual(jasmine.objectContaining({ label: 'Squat', text: 'Trop lourd' }));
    expect(String(params.date)).toContain('10');
  });

  it('a missed workout: « Répondre » under the reason the client gave', () => {
    const fixture = render({
      workout: workout({ status: 'MISSED', clientExerciseLogs: [], overallWorkoutNote: 'Malade' }),
      canReply: true,
    });
    expect(replies(fixture).length).toBe(1);
    expect(fixture.nativeElement.querySelector('.activity-note--missed .activity-reply')).not.toBeNull();
  });

  it('from the calendar: « Voir dans l\'éditeur », and no message button without the messages', () => {
    const fixture = render({ workout: workout(), canEdit: true, editLabel: 'CALENDAR_SEE_IN_EDITOR', canMessage: false });
    const edit = fixture.nativeElement.querySelector('.activity-detail-edit') as HTMLButtonElement;
    expect(edit.textContent).toContain('CALENDAR_SEE_IN_EDITOR');
    const labels = [...fixture.nativeElement.querySelectorAll('.activity-modal__header button')]
      .map((button: Element) => button.getAttribute('aria-label'));
    expect(labels).not.toContain('SEND_MESSAGE');
  });

  it('elsewhere the button keeps « Modifier la séance » and the message button', () => {
    const fixture = render({ workout: workout(), canEdit: true });
    expect((fixture.nativeElement.querySelector('.activity-detail-edit') as HTMLElement).textContent).toContain('ACTIVITY_EDIT_WORKOUT');
    const labels = [...fixture.nativeElement.querySelectorAll('.activity-modal__header button')]
      .map((button: Element) => button.getAttribute('aria-label'));
    expect(labels).toContain('SEND_MESSAGE');
  });
});
