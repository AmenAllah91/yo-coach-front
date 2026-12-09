/**
 * The coach links their OWN Stripe and PayPal (2026-12-09): where to get the codes, and when a pasted code looks complete
 * enough to be checked at once. YoCoach has no Stripe or PayPal account in the middle: no Connect, no partner link.
 */

/**
 * Stripe's « API keys » page, where « Create restricted key » is (https://docs.stripe.com/keys/restricted-api-keys).
 * Stripe documents no link that fills in the key's name or permissions: the coach sets them by hand.
 */
export const STRIPE_KEYS_URL = 'https://dashboard.stripe.com/apikeys';

/**
 * PayPal's « Apps & Credentials » page, already on « Live » (the page that PayPal's developer dashboard registers as
 * /dashboard/applications/live; https://developer.paypal.com/api/rest/production describes it).
 */
export const PAYPAL_APPS_URL = 'https://developer.paypal.com/dashboard/applications/live';

/** Same rules as the server (CoachPaymentAccountService): a restricted key, and each PayPal code. */
const STRIPE_RESTRICTED_KEY = /^rk_(live|test)_[A-Za-z0-9]{10,250}$/;
const PAYPAL_PART = /^[A-Za-z0-9_-]{20,200}$/;

/** A copied code without the spaces, line breaks or quotes that often come with it. */
export function cleanCode(text: string | null | undefined): string {
  return (text || '')
    .replace(/[\s​-‍⁠﻿]+/g, '')
    .replace(/^["'«»“”‘’`]+|["'«»“”‘’`]+$/g, '');
}

export type StripeKeyKind = 'empty' | 'restricted' | 'secret' | 'publishable' | 'other';

/** rk_live_… / rk_test_… (complete): a restricted key; sk_…: the secret key; pk_…: the publishable key. */
export function stripeKeyKind(key: string | null | undefined): StripeKeyKind {
  const clean = (key || '').trim();
  if (!clean) return 'empty';
  if (STRIPE_RESTRICTED_KEY.test(clean)) return 'restricted';
  if (clean.startsWith('sk_')) return 'secret';
  if (clean.startsWith('pk_')) return 'publishable';
  return 'other';
}

/** The text to show at once when a pasted key cannot be the right one (it is then not sent); null: nothing to say. */
export function stripeKeyProblem(kind: StripeKeyKind): string | null {
  if (kind === 'secret') return 'PAY_ERR_STRIPE_SECRET_KEY_REFUSED';
  if (kind === 'publishable' || kind === 'other') return 'PAY_ERR_STRIPE_KEY_INVALID';
  return null;
}

export type PayPalCodesState = 'incomplete' | 'invalid' | 'same' | 'ready';

/** incomplete: a box is empty; invalid: a code is cut or wrong; same: one code pasted twice; ready: check them. */
export function paypalCodesState(clientId: string | null | undefined, secret: string | null | undefined): PayPalCodesState {
  const id = (clientId || '').trim();
  const key = (secret || '').trim();
  if (!id || !key) return 'incomplete';
  if (!PAYPAL_PART.test(id) || !PAYPAL_PART.test(key)) return 'invalid';
  return id === key ? 'same' : 'ready';
}

/** The text to show at once for PayPal codes that cannot be right; null: nothing to say. */
export function paypalCodesProblem(state: PayPalCodesState): string | null {
  if (state === 'invalid') return 'PAY_ERR_PAYPAL_KEYS_INVALID';
  if (state === 'same') return 'PAY_ERR_PAYPAL_SAME_CODE';
  return null;
}

export interface ClipboardReader {
  readText(): Promise<string>;
}

/** The browser's clipboard, when it can be read (« Coller » button); null: the button is not shown. */
export function clipboardReader(): ClipboardReader | null {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  return clipboard && typeof clipboard.readText === 'function' ? clipboard : null;
}

/** The copied text; null when the browser refuses (permission denied, no clipboard). */
export async function readClipboard(reader: ClipboardReader | null): Promise<string | null> {
  if (!reader) return null;
  try {
    return await reader.readText();
  } catch {
    return null;
  }
}
