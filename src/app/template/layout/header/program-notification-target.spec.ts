import { programNotificationTarget } from './program-notification-target';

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

  it('a workout program still opens Workouts', () => {
    expect(programNotificationTarget({ entityId: 'w-1', source: 'PROGRAM', redirectUrl: '/client-dashboard?programId=w-1' }))
      .toEqual({ path: '/clients/client-workouts', queryParams: { programId: 'w-1' } });
    expect(programNotificationTarget({ redirectUrl: '/clients/client-workouts?programId=w-2' }))
      .toEqual({ path: '/clients/client-workouts', queryParams: { programId: 'w-2' } });
    expect(programNotificationTarget({})).toEqual({ path: '/clients/client-workouts', queryParams: undefined });
  });
});
