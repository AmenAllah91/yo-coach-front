import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';
import { ClientPaymentsService } from '../../../service/client-payments.service';
import { PaymentsWidgetComponent } from './payments-widget.component';

/** The « Paiements » block of the coach's dashboard (2026-11-30). */
describe('PaymentsWidgetComponent', () => {
  let fixture: ComponentFixture<PaymentsWidgetComponent>;
  let service: jasmine.SpyObj<ClientPaymentsService>;

  const linked = { stripeConnected: true, paypalConnected: false };

  async function render(summary: unknown, account: unknown = linked): Promise<HTMLElement> {
    service = jasmine.createSpyObj<ClientPaymentsService>('ClientPaymentsService', ['summary', 'account']);
    service.summary.and.returnValue(of(summary as never));
    service.account.and.returnValue(of(account as never));
    await TestBed.configureTestingModule({
      imports: [PaymentsWidgetComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [provideRouter([]), { provide: ClientPaymentsService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(PaymentsWidgetComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists who must pay and whose plan ended', async () => {
    const page = await render({
      receivedThisMonth: [{ currency: 'EUR', amountMinor: 45000, amount: '450.00' }],
      pendingCount: 1,
      pending: [{ id: 'p', clientId: 'sami', clientName: 'Sami', offerName: '3 mois', amount: '150.00', currency: 'EUR' }],
      ended: [{ clientId: 'lina', clientName: 'Lina', offerName: '1 mois', endedOn: '2026-11-28' }],
    });
    const rows = page.querySelectorAll('.rows li');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Sami');
    expect(rows[1].textContent).toContain('Lina');
    expect(fixture.componentInstance.monthTotal).toMatch(/450/);
  });

  it('says so when nobody has to pay', async () => {
    const page = await render({ receivedThisMonth: [], pendingCount: 0, pending: [], ended: [] });
    expect(fixture.componentInstance.empty).toBeTrue();
    expect(page.querySelectorAll('.rows li').length).toBe(0);
    expect(page.querySelector('.pw-setup')).toBeNull();
  });

  it('offers « Configurer les paiements » when no Stripe nor PayPal is linked and nothing was asked (2026-12-09)', async () => {
    const page = await render({ receivedThisMonth: [], pendingCount: 0, pending: [], ended: [] }, { stripeConnected: false, paypalConnected: false });
    expect(fixture.componentInstance.needsSetup).toBeTrue();
    expect(page.querySelector('.pw-setup a')?.getAttribute('href')).toBe('/payments');
  });
});
