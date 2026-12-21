/**
 * Arabic pages: text written in Latin letters or digits (client names, French or English messages, exercise and food
 * names, "1,796 kcal", "−8.6 kg", "67 %") keeps its own left-to-right order inside the right-to-left page.
 * Without it the bidi algorithm sends end punctuation and minus signs to the wrong side (".Karim K", "kg 8.6–",
 * "% 67"), and a text cut with an ellipsis loses its beginning instead of its end ("…to_20261127.png").
 *
 * Each element that holds only such text (possibly split over child elements, or beside icons in a flex box; no
 * Arabic letter) gets `data-yc-ltr`; _rtl.scss makes it its own left-to-right paragraph, still aligned like the Arabic around it. When the element's own style says
 * `text-align: start` / `end`, the attribute says so ("start" / "end") and the alignment is pinned to the Arabic side.
 *
 * The marks follow the page through a MutationObserver that runs outside Angular's zone (no change detection).
 * Editable areas are left alone: their HTML is saved as the coach typed it.
 */

const ATTR = 'data-yc-ltr';
const RTL_LETTERS = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LTR_CONTENT = /[0-9A-Za-zÀ-ɏ]/;
const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'MAT-ICON', 'CODE', 'PRE', 'KBD']);

let observer: MutationObserver | null = null;

/** Starts (Arabic) or stops (French, English) marking the Latin text of the page. */
export function followLatinRuns(rtl: boolean): void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  if (!rtl) {
    observer?.disconnect();
    observer = null;
    document.querySelectorAll(`[${ATTR}]`).forEach((el) => el.removeAttribute(ATTR));
    return;
  }
  if (observer) return;
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', () => followLatinRuns(document.documentElement.dir === 'rtl'), { once: true });
    return;
  }
  outsideAngular(() => {
    observer = new MutationObserver((records) => {
      const touched = new Set<Element>();
      for (const record of records) {
        if (record.type === 'characterData') {
          if (record.target.parentElement) touched.add(record.target.parentElement);
          continue;
        }
        // Its children changed: it may have become (or stopped being) a text-only element.
        touched.add(record.target as Element);
        record.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            touched.add(node as Element);
            (node as Element).querySelectorAll('*').forEach((child) => touched.add(child));
          } else if (node.parentElement) {
            touched.add(node.parentElement);
          }
        });
      }
      markAll(touched);
    });
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  markAll(Array.from(document.body.querySelectorAll('*')));
}

function markAll(elements: Iterable<Element>): void {
  const newLeaves: HTMLElement[] = [];
  const flexCandidates: HTMLElement[] = [];
  for (const el of elements) {
    if (!el.isConnected || !(el instanceof HTMLElement)) continue;
    const kind = latinKind(el);
    if (kind === 'text') {
      if (!el.hasAttribute(ATTR)) {
        el.setAttribute(ATTR, '');
        newLeaves.push(el);
      }
    } else if (kind === 'text-and-icons') {
      if (!el.hasAttribute(ATTR)) flexCandidates.push(el);
    } else if (el.hasAttribute(ATTR)) {
      el.removeAttribute(ATTR);
    }
  }
  // Reads after all the writes above, writes after all the reads: one style pass for the whole batch.
  const aligns = newLeaves.map((el) => getComputedStyle(el).textAlign);
  const flex = flexCandidates.map((el) => /flex|grid/.test(getComputedStyle(el).display));
  newLeaves.forEach((el, i) => {
    if (aligns[i] === 'start' || aligns[i] === 'end') el.setAttribute(ATTR, aligns[i]);
  });
  // An icon and a Latin text side by side (« ↓ −8.6 kg »): only in a flex or grid box, where the icon keeps its
  // right-to-left place; in a line of text the icon would move to the other side.
  flexCandidates.forEach((el, i) => {
    if (flex[i]) el.setAttribute(ATTR, '');
  });
}

/**
 * 'text': only Latin letters / digits, alone or split over child elements that all show text (« 55<em>g</em> »).
 * 'text-and-icons': the same text beside child elements that show no text (icons).
 * Anything with an Arabic letter, a form field, an icon font or an editable area: null.
 */
function latinKind(el: HTMLElement): 'text' | 'text-and-icons' | null {
  if (SKIPPED_TAGS.has(el.tagName) || /material-(icons|symbols)/.test(el.className)) return null;
  const text = el.textContent;
  if (!text || !LTR_CONTENT.test(text) || RTL_LETTERS.test(text)) return null;
  if (el.closest('[contenteditable]:not([contenteditable="false"])')) return null;
  let icons = false;
  for (const child of Array.from(el.children)) {
    if (SKIPPED_TAGS.has(child.tagName)) return null;
    if (!child.textContent?.trim()) icons = true;
    else if (/material-(icons|symbols)/.test(String(child.className))) return null;
  }
  return icons ? 'text-and-icons' : 'text';
}

/** zone.js runs an observer's callback in the zone it was created in: the root zone triggers no change detection. */
function outsideAngular(run: () => void): void {
  const zone = (globalThis as { Zone?: { root?: { run(fn: () => void): void } } }).Zone;
  if (zone?.root) zone.root.run(run);
  else run();
}
