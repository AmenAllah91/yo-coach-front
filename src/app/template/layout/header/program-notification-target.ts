/** The page a notification opens: its address and its query. */
export interface NotificationTarget {
  path: string;
  queryParams?: Record<string, string>;
}

/**
 * 2026-12-25: the page a « new / changed program » notification (PROGRAM_ASSIGNED, PROGRAM_UPDATED) opens for the client.
 * A meal plan (source NUTRITION_PROGRAM, or the server's link to the nutrition page) opens Nutrition on that plan, as in
 * the app; before, every one opened Workouts.
 */
export function programNotificationTarget(item: { entityId?: string; redirectUrl?: string; source?: string }): NotificationTarget {
  const [path, query = ''] = (item.redirectUrl || '').split('?');
  const params = new URLSearchParams(query);
  if (item.source === 'NUTRITION_PROGRAM' || path === '/clients/client-nutrition') {
    // The nutrition page reads ?planId= (the plan opens); the server's link says ?nutritionPlanId=.
    const planId = item.entityId || params.get('nutritionPlanId') || params.get('planId');
    return { path: '/clients/client-nutrition', queryParams: planId ? { planId } : undefined };
  }
  const programId = item.entityId || params.get('programId');
  return { path: '/clients/client-workouts', queryParams: programId ? { programId } : undefined };
}
