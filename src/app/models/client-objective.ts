import { enOrAr } from '@shared/i18n/app-lang';
/**
 * The client's goals, saved by code in `mainObjectives` (several since 2026-12-24; `mainObjective` keeps the first one).
 * Same list on the server and in the mobile app.
 */
export const CLIENT_OBJECTIVES = [
  { code: 'LOSE_WEIGHT', fr: 'Perdre du poids', en: 'Lose weight' },
  { code: 'BUILD_MUSCLE', fr: 'Prendre du muscle', en: 'Build muscle' },
  { code: 'GET_FIT', fr: 'Me remettre en forme', en: 'Get fit' },
  { code: 'IMPROVE_PERFORMANCE', fr: 'Améliorer mes performances', en: 'Improve performance' },
  { code: 'STAY_HEALTHY', fr: 'Rester en bonne santé', en: 'Stay healthy' },
] as const;

export function isClientObjective(value: unknown): boolean {
  return CLIENT_OBJECTIVES.some(objective => objective.code === value);
}

/** Label of a goal code; a goal written as free text before the list keeps its text. */
export function clientObjectiveLabel(value: unknown, fr: boolean): string {
  const text = String(value ?? '').trim();
  const objective = CLIENT_OBJECTIVES.find(o => o.code === text);
  return objective ? (fr ? objective.fr : enOrAr(objective.en)) : text;
}

/** The goal codes of a client or an onboarding state: the list, or the single goal saved before 2026-12-24. */
export function clientObjectives(source: { mainObjectives?: string[] | null; mainObjective?: string | null } | null | undefined): string[] {
  const list = (source?.mainObjectives || []).filter(isClientObjective);
  if (list.length) return Array.from(new Set(list));
  return isClientObjective(source?.mainObjective) ? [String(source!.mainObjective)] : [];
}

/** Labels of the client's goals, joined; a goal written as free text before the list keeps its text. */
export function clientObjectivesLabel(source: { mainObjectives?: string[] | null; mainObjective?: string | null } | null | undefined, fr: boolean): string {
  const codes = clientObjectives(source);
  return codes.length ? codes.map(code => clientObjectiveLabel(code, fr)).join(', ') : clientObjectiveLabel(source?.mainObjective, fr);
}
