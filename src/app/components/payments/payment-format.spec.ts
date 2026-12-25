import { ClientPayment } from 'app/service/client-payments.service';
import { paymentStatusClass, paymentStatusKey } from './payment-format';

/** 2026-12-25: a test payment, money on its way and a payment YoCoach cannot read are never shown « Payé » or « En attente ». */
describe('payment status labels', () => {
  const p = (status: ClientPayment['status'], extra: Partial<ClientPayment> = {}) =>
    ({ status, test: false, progress: null, ...extra }) as Pick<ClientPayment, 'status' | 'test' | 'progress'>;

  it('a payment made in test mode is « Paiement test », not « Payé »', () => {
    expect(paymentStatusKey(p('PAID'))).toBe('PAY_STATUS_PAID');
    expect(paymentStatusKey(p('PAID', { test: true }))).toBe('PAY_STATUS_TEST');
    expect(paymentStatusClass(p('PAID', { test: true }))).toBe('pay-status--test');
  });

  it('money on its way is « En cours de traitement »', () => {
    expect(paymentStatusKey(p('PENDING'))).toBe('PAY_STATUS_PENDING');
    expect(paymentStatusKey(p('PENDING', { progress: 'PROCESSING' }))).toBe('PAY_STATUS_PROCESSING');
    expect(paymentStatusClass(p('PENDING', { progress: 'PROCESSING' }))).toBe('pay-status--processing');
  });

  it('a payment YoCoach cannot read is « À vérifier » for the coach, « En cours de vérification » for the client', () => {
    expect(paymentStatusKey(p('PENDING', { progress: 'TO_VERIFY' }))).toBe('PAY_STATUS_TO_VERIFY');
    expect(paymentStatusClass(p('PENDING', { progress: 'TO_VERIFY' }))).toBe('pay-status--verify');
    expect(paymentStatusKey(p('PENDING', { progress: 'TO_VERIFY' }), true)).toBe('PAY_STATUS_CHECKING');
  });
});
