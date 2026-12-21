/**
 * Entrée in a box of a list: the cursor goes to the next box (Maj+Entrée: the previous one), as in a spreadsheet,
 * its value selected so typing replaces it. After the last box, Entrée leaves it. Boxes hidden or disabled are skipped.
 */
export function enterToNext(event: Event, selector: string, step: 1 | -1): void {
  const input = event.target;
  const scope = event.currentTarget;
  if (!(input instanceof HTMLInputElement) || !(scope instanceof HTMLElement) || !input.matches(selector)) return;
  event.preventDefault();
  const boxes = Array.from(scope.querySelectorAll<HTMLInputElement>(selector))
    .filter((box) => !box.disabled && !box.readOnly && box.getClientRects().length > 0);
  const next = boxes[boxes.indexOf(input) + step];
  if (!next) {
    input.blur();
    return;
  }
  next.focus();
  next.select();
  // ngModel may write the value again just after: selected once more so the next key still replaces it.
  setTimeout(() => {
    if (document.activeElement === next) next.select();
  });
}
