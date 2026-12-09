import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

/** A question asked before an action that loses something: deleting, emptying a day, leaving unsaved changes. */
export interface ConfirmOptions {
  /** i18n keys; `params` fill the title, the text and the confirm button. */
  title: string;
  text: string;
  params?: Record<string, unknown>;
  /** The red button. */
  confirm: string;
  /** « Annuler » by default. */
  cancel?: string;
  /** Feather icon, « alert-triangle » by default. */
  icon?: string;
  /** 'primary' for a choice that loses nothing (dark button instead of red), 'danger' by default. */
  tone?: 'danger' | 'primary';
}

/** A name to type (« Renommer », 2026-12-09), instead of the browser's grey window. */
export interface TextQuestionOptions extends Omit<ConfirmOptions, 'text' | 'tone'> {
  /** Under the title, empty by default. */
  text?: string;
  /** The field's first value (the current name), all selected. */
  value: string;
}

export interface ConfirmRequest extends ConfirmOptions {
  answer: (confirmed: boolean) => void;
  /** A field under the text: what the coach types is in `input.value`. The button waits for a non-empty value. */
  input?: { value: string };
}

/**
 * Asks the question in the window placed once in the main layout (`app-confirm-dialog`): true on the red button only,
 * false on « Annuler », the backdrop or Escape.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  private readonly current = new BehaviorSubject<ConfirmRequest | null>(null);
  readonly request$ = this.current.asObservable();

  ask(options: ConfirmOptions): Promise<boolean> {
    // One window at a time: a question still open is answered « no ».
    this.answer(false);
    return new Promise((resolve) => this.current.next({ ...options, answer: resolve }));
  }

  /** The value typed, trimmed, on the button; null on « Annuler », the backdrop or Escape. */
  askText(options: TextQuestionOptions): Promise<string | null> {
    this.answer(false);
    const input = { value: options.value ?? '' };
    return new Promise((resolve) => this.current.next({
      ...options,
      text: options.text ?? '',
      tone: 'primary',
      input,
      answer: (confirmed) => resolve(confirmed && input.value.trim() ? input.value.trim() : null),
    }));
  }

  answer(confirmed: boolean): void {
    const request = this.current.value;
    if (!request) return;
    this.current.next(null);
    request.answer(confirmed);
  }
}
