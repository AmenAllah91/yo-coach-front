/**
 * « L'assigner à des clients ? » after creating a program, a nutrition plan or a check-in from its own page (2026-12-09).
 * The editors are not changed: what they created is read from the addresses they show, and the proposal comes on the
 * way back to the list (or to the dashboard). No imports, so the rules are tested in Node (tests/post-create-assign).
 */
export type CreatedType = 'workout' | 'nutrition' | 'checkin';

export interface CreatedItem {
  type: CreatedType;
  id: string;
}

function pathOf(url: string | null | undefined): string {
  const path = String(url || '').split(/[?#]/)[0];
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

function queryParam(url: string | null | undefined, name: string): string | null {
  const query = String(url || '').split('#')[0].split('?')[1];
  if (!query) return null;
  for (const part of query.split('&')) {
    const [key, value = ''] = part.split('=');
    if (decodeURIComponent(key) === name && value) return decodeURIComponent(value);
  }
  return null;
}

/**
 * A new program is created as soon as the « Nouveau programme » editor opens; the editor then shows its own address
 * (/workout/edit-workout/<id>) without telling the router, which still reads /workout/create-workout.
 * {@code browserUrl}: the address the browser now shows.
 */
export function createdWorkoutId(routerUrl: string, browserUrl: string): string | null {
  if (pathOf(routerUrl) !== '/workout/create-workout') return null;
  const match = /\/workout\/edit-workout\/([^/?#]+)/.exec(String(browserUrl || ''));
  return match ? decodeURIComponent(match[1]) : null;
}

const NUTRITION_EDITOR = /^\/nutrition\/create-(full-plan|macro-plan|macro-plan-total-day)(\/[^/]+)?$/;

/** A new nutrition plan: its first save adds ?draftId=<id> to the creation address (an opened plan has /<id>). */
export function createdNutritionId(url: string): string | null {
  const match = NUTRITION_EDITOR.exec(pathOf(url));
  return match && !match[2] ? queryParam(url, 'draftId') : null;
}

/** Still in the editor that created it (a save, a reload): the proposal waits. */
export function isEditorPage(type: CreatedType, url: string): boolean {
  const path = pathOf(url);
  if (type === 'workout') return path === '/workout/create-workout' || path.startsWith('/workout/edit-workout/');
  if (type === 'nutrition') return NUTRITION_EDITOR.test(path);
  return path === '/forms/create-form' || /^\/forms\/[^/]+\/edit$/.test(path);
}

/** Back on the list of these items, or on the dashboard: the proposal shows. Anywhere else, it is dropped. */
export function isReturnPage(type: CreatedType, url: string): boolean {
  const path = pathOf(url);
  if (type === 'workout') return path === '/workout/program-library' || path === '/coach-dashboard';
  if (type === 'nutrition') return path === '/nutrition/plans' || path === '/coach-dashboard';
  return path === '/forms';
}
