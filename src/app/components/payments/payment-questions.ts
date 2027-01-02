import type { ConfirmOptions } from '@shared/components/confirm-dialog/confirm-dialog.service';

/**
 * The questions of the « Paiements » pages (2026-12-09), asked in the app's own window instead of the browser's grey
 * one. Same words as before, a short title on top.
 */

/** Coach › Paiements and the client file › Paiements: « Annuler la demande ». */
export const CANCEL_PAYMENT_REQUEST_QUESTION: ConfirmOptions = {
  title: 'CONFIRM_ACTION.CANCEL_PAYMENT_REQUEST_TITLE',
  text: 'CONFIRM_ACTION.CANCEL_PAYMENT_REQUEST_TEXT',
  confirm: 'PAY_CANCEL_REQUEST',
  cancel: 'CONFIRM_ACTION.KEEP',
  icon: 'x-circle',
};

/** « Retirer » the coach's own Stripe or PayPal account. */
export function unlinkPaymentAccountQuestion(method: 'stripe' | 'paypal'): ConfirmOptions {
  const name = method === 'stripe' ? 'STRIPE' : 'PAYPAL';
  return {
    title: `CONFIRM_ACTION.UNLINK_${name}_TITLE`,
    text: `CONFIRM_ACTION.UNLINK_${name}_TEXT`,
    confirm: 'PAY_UNLINK',
    icon: 'link-2',
  };
}

/** 2026-12-28: the coach stops a client's automatic renewal. */
export const STOP_AUTO_RENEW_QUESTION: ConfirmOptions = {
  title: 'CONFIRM_ACTION.STOP_AUTO_RENEW_TITLE',
  text: 'CONFIRM_ACTION.STOP_AUTO_RENEW_TEXT',
  confirm: 'PAY_AUTO_STOP',
  cancel: 'CONFIRM_ACTION.KEEP',
  icon: 'refresh-cw',
};

/** The trash button of a promotion (2026-12-28). */
export function deletePromotionQuestion(name: string): ConfirmOptions {
  return {
    title: 'CONFIRM_ACTION.DELETE_PROMOTION_TITLE',
    text: 'CONFIRM_ACTION.DELETE_PROMOTION_TEXT',
    params: { name },
    confirm: 'DELETE',
    icon: 'trash-2',
  };
}

/** The trash button of an offer. */
export function deleteOfferQuestion(name: string): ConfirmOptions {
  return {
    title: 'CONFIRM_ACTION.DELETE_OFFER_TITLE',
    text: 'CONFIRM_ACTION.DELETE_OFFER_TEXT',
    params: { name },
    confirm: 'DELETE',
    icon: 'trash-2',
  };
}
