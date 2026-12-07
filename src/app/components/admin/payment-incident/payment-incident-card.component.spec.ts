import { defaultExtraDays } from './payment-incident-card.component';
import { SubscriptionBannerComponent } from 'app/components/subscription-banner/subscription-banner.component';
import { CoachSubscriptionState } from 'app/models/coach-subscription-state.model';
import { incidentAccessMessage } from 'app/components/payment-incident-notice/payment-incident-notice.component';

describe('Payment incident (rules)', () => {
  const start = '2026-11-04T10:00:00Z';
  const at = (iso: string) => new Date(iso).getTime();

  it('proposes the length of the incident + 2 days, at most 14', () => {
    expect(defaultExtraDays(start, at('2026-11-04T12:00:00Z'))).toBe(3);
    expect(defaultExtraDays(start, at('2026-11-05T22:00:00Z'))).toBe(4);
    expect(defaultExtraDays(start, at('2026-12-04T10:00:00Z'))).toBe(14);
  });

  const state = (extra: Partial<CoachSubscriptionState>): CoachSubscriptionState =>
    ({ readOnly: false, brandingAllowed: false, ...extra } as CoachSubscriptionState);

  it('the coach banner says the payment is unavailable, without a button', () => {
    const view = SubscriptionBannerComponent.viewOf(state({ status: 'PAST_DUE', paymentIncident: true, openInvoiceId: 5 }));
    expect(view?.textKey).toBe('BANNER_PAYMENT_INCIDENT');
    expect(view?.actionKey).toBeUndefined();
    expect(SubscriptionBannerComponent.viewOf(state({ status: 'ACTIVE', paymentIncident: true }))).toBeNull();
  });

  it('a trial over with a deferral shows the last day of access', () => {
    const view = SubscriptionBannerComponent.viewOf(state({
      status: 'TRIAL', trialDaysLeft: 0, cutoffDeferredUntil: '2026-11-10T23:00:00Z', timeZone: 'Africa/Tunis',
    }));
    expect(view?.textKey).toBe('BANNER_ACCESS_KEPT_UNTIL');
    expect(view?.textParams?.['date']).toBe('10/11/2026');
  });

  it('after an incident, a blocked coach let in without paying is told until when, with a pay button (audit 2026-11-27)', () => {
    const view = SubscriptionBannerComponent.viewOf(state({
      status: 'EXPIRED', readOnly: false, cutoffDeferredUntil: '2026-11-30T23:00:00Z', timeZone: 'Africa/Tunis', openInvoiceId: 7,
    }));
    expect(view?.textKey).toBe('BANNER_INCIDENT_ACCESS_UNTIL');
    expect(view?.textParams?.['date']).toBe('30/11/2026');
    expect(view?.action).toBe('pay');
    // Still read only (no access given): the usual banner.
    expect(SubscriptionBannerComponent.viewOf(state({ status: 'EXPIRED', readOnly: true, currentPeriodEnd: '2026-10-01T00:00:00Z' }))?.textKey)
      .toBe('BANNER_EXPIRED');
  });

  it('the answers of a payment during an incident are shown as such, never as an error', () => {
    expect(incidentAccessMessage('ACCESS_GRANTED')).toBe('PAYMENT_INCIDENT_ACCESS_GRANTED');
    expect(incidentAccessMessage('ACCESS_KEPT')).toBe('PAYMENT_INCIDENT_ACCESS_KEPT');
    expect(incidentAccessMessage('PENDING')).toBeNull();
    expect(incidentAccessMessage(undefined)).toBeNull();
  });
});
