/**
 * Add a progress photo (2026-12-09): what is still missing, said next to the button (before: the button stayed grey
 * without a word). No imports: tested in Node (tests/picture-missing.test.cjs).
 */
export interface PictureFormState {
  /** The poses asked for (a coach task asks for some; else any one photo is enough). */
  requiredPoses: string[];
  /** The poses that have a photo. */
  posesWithPhoto: string[];
  weight: number | null | undefined;
  date: string | null | undefined;
}

/** Translation keys, in the order of the window: the photo(s), the weight, the date. Empty: ready to save. */
export function pictureMissing(state: PictureFormState): string[] {
  const missing: string[] = [];
  const has = new Set(state.posesWithPhoto);
  const photos = state.requiredPoses.length
    ? state.requiredPoses.every((pose) => has.has(pose))
    : state.posesWithPhoto.length > 0;
  if (!photos) missing.push(state.requiredPoses.length > 1 ? 'PROGRESS_MISSING_PHOTOS' : 'PROGRESS_MISSING_PHOTO');
  const weight = Number(state.weight);
  if (state.weight === null || state.weight === undefined || !Number.isFinite(weight) || weight <= 0) {
    missing.push('PROGRESS_MISSING_WEIGHT');
  }
  if (!state.date) missing.push('PROGRESS_MISSING_DATE');
  return missing;
}
