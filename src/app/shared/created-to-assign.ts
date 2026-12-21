/**
 * « L'assigner à des clients ? » after a nutrition file is imported (2026-12-09). The import window is not an editor
 * with its own address, so the page tells the watcher of the main layout (PostCreateAssignComponent, watchCreations)
 * directly. That watcher loads when the page is idle: what comes before it is kept until it listens. One at a time.
 * No imports: tested in Node (tests/petits-restes-site.test.cjs).
 */
export interface CreatedToAssign {
  type: 'workout' | 'nutrition' | 'checkin';
  item: any;
}

let listener: ((created: CreatedToAssign) => void) | null = null;
let waiting: CreatedToAssign | null = null;

/** A library item just created (not a template, not a client's own copy): offer to assign it. */
export function offerToAssign(created: CreatedToAssign | null | undefined): void {
  const item = created?.item;
  if (!created || !item?.id || item.client || item.isMealPlanTemplate || item.isWorkoutPlanTemplate) return;
  if (listener) {
    listener(created);
  } else {
    waiting = created;
  }
}

/** The watcher listens (once, in the main layout); it gets what was created before. Returns: stop listening. */
export function listenToCreated(fn: (created: CreatedToAssign) => void): () => void {
  listener = fn;
  const before = waiting;
  waiting = null;
  if (before) fn(before);
  return () => {
    if (listener === fn) listener = null;
  };
}
