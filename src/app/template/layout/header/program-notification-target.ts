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
  // The Workouts page reads ?planId= (2026-12-25: it was sent ?programId=, so the program did not open).
  const planId = item.entityId || params.get('programId') || params.get('planId');
  return { path: '/clients/client-workouts', queryParams: planId ? { planId } : undefined };
}

/** The values that are there; undefined when none is. */
function present(values: Record<string, string | null>): Record<string, string> | undefined {
  const kept = Object.entries(values).filter((entry): entry is [string, string] => !!entry[1]);
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/**
 * 2026-12-25: the server's links to the client name pages and fields the site does not read: `/client-dashboard?tab=…`
 * (an overdue workout, meal day or check-in, a coach's reaction, a program ending) opened Home, and `programId=` did
 * not open the program. Translated into the site's pages and fields; null for any other link (opened as it is).
 */
export function clientLinkTarget(redirectUrl?: string | null): NotificationTarget | null {
  const [path, query = ''] = (redirectUrl || '').split('?');
  const params = new URLSearchParams(query);
  if (path === '/client-dashboard') {
    const tab = params.get('tab');
    if (tab === 'nutrition') {
      return {
        path: '/clients/client-nutrition',
        queryParams: present({ planId: params.get('programId'), dayId: params.get('mealDayId') }),
      };
    }
    if (tab === 'checkins') {
      return { path: '/assignments/me', queryParams: present({ assignmentId: params.get('assignmentId') }) };
    }
    if (tab === 'workouts' || (!tab && params.get('programId'))) {
      return {
        path: '/clients/client-workouts',
        queryParams: present({ planId: params.get('programId'), dayId: params.get('workoutDayId') }),
      };
    }
    return null;
  }
  if (path === '/clients/client-workouts' && params.get('programId') && !params.get('planId')) {
    return { path, queryParams: present({ planId: params.get('programId'), dayId: params.get('dayId') }) };
  }
  return null;
}
