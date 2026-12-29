import { TranslateService } from '@ngx-translate/core';
import { intlLocale } from '@shared/i18n/app-lang';
import { ClientPayment, formatMoney } from 'app/service/client-payments.service';

type StatusOf = Pick<ClientPayment, 'status' | 'test' | 'progress'>;

/**
 * The label of a payment in the lists (2026-12-25): « Payé », « En attente », « Paiement test » for a payment made in
 * test mode (no real money: never counted), « En cours de traitement » for money on its way (a bank debit), and
 * « À vérifier » when YoCoach cannot read it (`forClient`: « En cours de vérification », the coach checks).
 */
export function paymentStatusKey(p: StatusOf, forClient = false): string {
  if (p.status === 'PAID') return p.test ? 'PAY_STATUS_TEST' : 'PAY_STATUS_PAID';
  if (p.status === 'PENDING' && p.progress === 'PROCESSING') return 'PAY_STATUS_PROCESSING';
  if (p.status === 'PENDING' && p.progress === 'TO_VERIFY') return forClient ? 'PAY_STATUS_CHECKING' : 'PAY_STATUS_TO_VERIFY';
  return 'PAY_STATUS_PENDING';
}

/** The colour of that label: `pay-status--paid`, `--pending`, `--test`, `--processing`, `--verify`. */
export function paymentStatusClass(p: StatusOf, forClient = false): string {
  if (p.status === 'PAID') return p.test ? 'pay-status--test' : 'pay-status--paid';
  if (p.status === 'PENDING' && p.progress === 'PROCESSING') return 'pay-status--processing';
  if (p.status === 'PENDING' && p.progress === 'TO_VERIFY') return forClient ? 'pay-status--processing' : 'pay-status--verify';
  return 'pay-status--pending';
}

/** Shared wording of the payment screens (2026-11-30). */
export class PaymentFormat {
  constructor(private translate: TranslateService) {}

  private get locale(): string {
    return intlLocale(this.translate.currentLang || this.translate.defaultLang);
  }

  money(amount: string | number, currency: string): string {
    return formatMoney(amount, currency, this.locale);
  }

  /** "2026-12-01" → "1 décembre 2026". */
  date(iso: string | null | undefined): string {
    if (!iso) return '';
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return iso;
    return new Intl.DateTimeFormat(this.locale, { day: 'numeric', month: 'long', year: 'numeric' })
      .format(new Date(Date.UTC(y, m - 1, d, 12)));
  }

  /** 90 → "3 mois", 14 → "2 semaines", 10 → "10 jours". */
  duration(days: number): string {
    if (days >= 30 && days % 30 === 0) return this.translate.instant('PAY_DURATION_MONTHS', { count: days / 30 });
    if (days >= 7 && days % 7 === 0) return this.translate.instant('PAY_DURATION_WEEKS', { count: days / 7 });
    return this.translate.instant('PAY_DURATION_DAYS', { count: days });
  }
}

/** Duration typed as a number and a unit, kept in days (a month counts 30 days, as on the server). */
export type DurationUnit = 'days' | 'weeks' | 'months';

export function toDays(count: number, unit: DurationUnit): number {
  return unit === 'months' ? count * 30 : unit === 'weeks' ? count * 7 : count;
}

export function fromDays(days: number): { count: number; unit: DurationUnit } {
  if (days >= 30 && days % 30 === 0) return { count: days / 30, unit: 'months' };
  if (days >= 7 && days % 7 === 0) return { count: days / 7, unit: 'weeks' };
  return { count: days, unit: 'days' };
}

/** Copies a text; false when the browser refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** 2026-12-28: why an automatic charge did not go through, as an i18n key (an unknown reason: the general one). */
const CHARGE_ERRORS = ['DECLINED', 'AUTHENTICATION_REQUIRED', 'CARD_GONE', 'NO_CARD', 'NO_RIGHT', 'NO_KEY', 'KEY_REFUSED', 'STOPPED'];
export function chargeErrorKey(error: string | null | undefined): string {
  return 'PAY_CHARGE_ERROR_' + (error && CHARGE_ERRORS.includes(error) ? error : 'OTHER');
}
