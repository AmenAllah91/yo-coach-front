import { WorkoutPlan } from '@shared/models/workout.models';

/**
 * Brouillon de l'éditeur de programme gardé dans ce navigateur (2026-12-18, comme l'app mobile) : jamais envoyé au
 * serveur. Si l'onglet se ferme ou plante avant « Enregistrer », la page propose « Reprendre votre brouillon ? » à
 * la prochaine ouverture du programme. Enregistrer ou quitter l'éditeur l'efface ; un programme enregistré
 * ailleurs entre-temps (autre `base`) ne propose plus l'ancien brouillon.
 */
export interface ProgramEditorDraft {
  /** Le programme tel que lu sur le serveur : sa révision, sinon une empreinte de son contenu. */
  base: string;
  savedAt: string;
  plan: WorkoutPlan;
  template: boolean;
}

const PREFIX = 'yc.programDraft.';
/** Plus vieux que ça : plus proposé (et effacé). */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export function programDraftKey(planId: string | null | undefined): string | null {
  return planId ? PREFIX + planId : null;
}

/** La révision du serveur, sinon une courte empreinte du contenu lu (programmes plus anciens). */
export function programDraftBase(revision: number | null | undefined, loadedContent: string): string {
  if (revision != null) return 'r' + revision;
  let hash = 0;
  for (let i = 0; i < loadedContent.length; i++) hash = (Math.imul(31, hash) + loadedContent.charCodeAt(i)) | 0;
  return 'h' + (hash >>> 0).toString(36) + '.' + loadedContent.length;
}

export function readProgramDraft(key: string, base: string, now = Date.now()): ProgramEditorDraft | null {
  let draft: ProgramEditorDraft | null = null;
  try {
    const raw = localStorage.getItem(key);
    draft = raw ? (JSON.parse(raw) as ProgramEditorDraft) : null;
  } catch {
    draft = null;
  }
  if (!draft) return null;
  const age = now - Date.parse(draft.savedAt || '');
  const usable = draft.base === base && Array.isArray(draft.plan?.workoutDays) && draft.plan.workoutDays.length > 0
    && Number.isFinite(age) && age < MAX_AGE_MS;
  if (!usable) {
    deleteProgramDraft(key);
    return null;
  }
  return draft;
}

/** Faux si le navigateur refuse (mémoire pleine, navigation privée) : l'éditeur continue sans brouillon. */
export function writeProgramDraft(key: string, draft: ProgramEditorDraft): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function deleteProgramDraft(key: string | null): void {
  if (!key) return;
  try {
    localStorage.removeItem(key);
  } catch { /* rien à effacer */ }
}
