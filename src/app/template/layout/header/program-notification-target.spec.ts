import { clientLinkTarget, programNotificationTarget } from './program-notification-target';

/** 2026-12-25: the « new nutrition plan » notification opened the Workouts page. */
describe('programNotificationTarget', () => {
  it('a new meal plan opens Nutrition on that plan', () => {
    // What the server sends (MealPlanServiceImpl.notifyNutritionProgramAssigned).
    expect(programNotificationTarget({
      entityId: 'meal-1', source: 'NUTRITION_PROGRAM', redirectUrl: '/clients/client-nutrition?nutritionPlanId=meal-1',
    })).toEqual({ path: '/clients/client-nutrition', queryParams: { planId: 'meal-1' } });
  });

  it('a meal plan with new dates (source PROGRAM, link to Nutrition) opens Nutrition too', () => {
    expect(programNotificationTarget({
      source: 'PROGRAM', redirectUrl: '/clients/client-nutrition?nutritionPlanId=meal-2',
    })).toEqual({ path: '/clients/client-nutrition', queryParams: { planId: 'meal-2' } });
  });

  it('a workout program opens Workouts on that program (the page reads ?planId=)', () => {
    expect(programNotificationTarget({ entityId: 'w-1', source: 'PROGRAM', redirectUrl: '/client-dashboard?programId=w-1' }))
      .toEqual({ path: '/clients/client-workouts', queryParams: { planId: 'w-1' } });
    expect(programNotificationTarget({ redirectUrl: '/clients/client-workouts?programId=w-2' }))
      .toEqual({ path: '/clients/client-workouts', queryParams: { planId: 'w-2' } });
    expect(programNotificationTarget({})).toEqual({ path: '/clients/client-workouts', queryParams: undefined });
  });
});

/** 2026-12-25: the reminders « en retard » and the other links of the server opened Home, not the right page. */
describe('clientLinkTarget', () => {
  it('an overdue workout opens that day of the program (OverdueNotificationScheduler)', () => {
    expect(clientLinkTarget('/client-dashboard?tab=workouts&programId=p1&workoutDayId=d1'))
      .toEqual({ path: '/clients/client-workouts', queryParams: { planId: 'p1', dayId: 'd1' } });
  });

  it('an overdue meal day opens that day of the meal plan', () => {
    expect(clientLinkTarget('/client-dashboard?tab=nutrition&programId=m1&mealDayId=md1'))
      .toEqual({ path: '/clients/client-nutrition', queryParams: { planId: 'm1', dayId: 'md1' } });
  });

  it('an overdue check-in opens that check-in', () => {
    expect(clientLinkTarget('/client-dashboard?tab=checkins&assignmentId=a1'))
      .toEqual({ path: '/assignments/me', queryParams: { assignmentId: 'a1' } });
  });

  it('a program link without a tab (program ending, new dates) opens the program', () => {
    expect(clientLinkTarget('/client-dashboard?programId=p2&workoutDayId=d2'))
      .toEqual({ path: '/clients/client-workouts', queryParams: { planId: 'p2', dayId: 'd2' } });
    expect(clientLinkTarget('/clients/client-workouts?programId=p3'))
      .toEqual({ path: '/clients/client-workouts', queryParams: { planId: 'p3' } });
  });

  it('leaves the other links as they are', () => {
    expect(clientLinkTarget('/client-dashboard?tab=home&recap=2026-12-21')).toBeNull();
    expect(clientLinkTarget('/client-dashboard')).toBeNull();
    expect(clientLinkTarget('/clients/client-workouts?planId=p4')).toBeNull();
    expect(clientLinkTarget('/assignments/me?assignmentId=a2')).toBeNull();
    expect(clientLinkTarget('/clients/abc/profile?tab=checkins')).toBeNull();
    expect(clientLinkTarget(undefined)).toBeNull();
  });
});
