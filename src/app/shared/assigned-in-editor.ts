/**
 * « Attribuer » dans l'éditeur (2026-12-09) : le programme ou le plan déjà attribué depuis son éditeur n'est pas proposé
 * une 2e fois (« L'assigner à des clients ? ») quand le coach revient à la liste. Gardé le temps de la visite.
 */
const assigned = new Set<string>();

export function markAssignedInEditor(id: string | null | undefined): void {
  if (id) assigned.add(String(id));
}

export function wasAssignedInEditor(id: string | null | undefined): boolean {
  return !!id && assigned.has(String(id));
}
