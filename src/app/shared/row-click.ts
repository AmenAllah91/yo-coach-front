/**
 * « Ouvrir en un clic » (2026-12-09) : un clic (ou Entrée) sur une ligne de liste ouvre l'élément, comme « Actions ▾ →
 * Modifier ». Pas quand le clic vient d'un bouton, d'un lien, d'une case ou du menu de la ligne : ils gardent leur rôle.
 * Pas non plus quand la souris vient de sélectionner du texte de la ligne (pour le copier).
 */
export function isRowOpen(event?: Event | null): boolean {
  const target = event?.target;
  if (!(target instanceof Element)) return true;
  if (target.closest('button, a, input, select, textarea, label, [role="menu"], .dropdown, .dropdown-menu')) return false;
  const selected = event?.type === 'click' && typeof window !== 'undefined' ? String(window.getSelection?.() ?? '') : '';
  return !selected.trim();
}
