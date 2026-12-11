// Fiche d'un exercice (clic sur son nom dans l'éditeur de séances) : ce qu'elle montre, sans Angular (testé dans tests/).
import { Exercise, ExerciseRef } from '@shared/models/exercice.models';

/** Ce que la fiche montre : l'exercice du programme, complété par sa fiche de la bibliothèque. */
export interface ExerciseInfo {
  name: string;
  type: string;
  muscle: string;
  equipment: string;
  description: string;
  videoLink: string;
  imageUrl: string;
}

const text = (v: unknown): string => {
  const s = v == null ? '' : String(v).trim();
  return s && s !== 'null' && s !== 'undefined' ? s : '';
};

/** L'exercice tel qu'il est dans le programme (ses champs, sinon ceux de la bibliothèque gardés avec lui). */
export function exerciseInfoOf(ex: Exercise | null | undefined): ExerciseInfo {
  const e = (ex || {}) as any;
  const ref = (e.exerciseRef || {}) as any;
  return {
    name: text(e.name) || text(ref.name),
    type: text(e.type) || text(ref.type),
    muscle: text(e.muscle) || text(ref.muscle),
    equipment: text(e.equipment) || text(ref.equipment),
    description: text(e.description) || text(ref.description),
    videoLink: text(e.videoLink) || text(e.videoUrl) || text(ref.videoLink) || text(ref.videoUrl),
    imageUrl: text(e.imageUrl) || text(e.image) || text(e.thumbnailUrl) || text(e.photoUrl)
      || text(ref.imageUrl) || text(ref.image) || text(ref.thumbnailUrl) || text(ref.photoUrl),
  };
}

/** La fiche à jour de la bibliothèque passe devant : une description ajoutée après coup s'y voit. */
export function mergeLibraryInfo(info: ExerciseInfo, lib: Partial<ExerciseRef> | null | undefined): ExerciseInfo {
  if (!lib) return info;
  const l = lib as any;
  return {
    name: info.name || text(l.name),
    type: text(l.type) || info.type,
    muscle: text(l.muscle) || info.muscle,
    equipment: text(l.equipment) || info.equipment,
    description: text(l.description) || info.description,
    videoLink: text(l.videoLink) || text(l.videoUrl) || info.videoLink,
    imageUrl: text(l.imageUrl) || text(l.image) || info.imageUrl,
  };
}

/** L'identifiant de l'exercice dans la bibliothèque (exercice ajouté pendant la séance, ou chargé du serveur). */
export function libraryIdOf(ex: Exercise | null | undefined): string {
  const e = (ex || {}) as any;
  const ref = e.exerciseRef;
  return text(e.sourceExerciseId) || text(typeof ref === 'string' ? ref : ref?.id) || text(e.exerciseRefId);
}

export function youTubeIdOf(url: string): string {
  const match = (url || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
  return match ? match[1] : '';
}
