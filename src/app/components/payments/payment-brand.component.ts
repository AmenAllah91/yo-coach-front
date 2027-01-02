import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { CoachBrand } from 'app/service/client-payments.service';

/**
 * The top of the payment pages (2026-12-28): the coach's logo and name, not « YoCoach » (Everfit, Trainerize: the
 * client pays their coach's business). A logo that does not load leaves the name alone.
 */
@Component({
  selector: 'app-payment-brand',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="pb" *ngIf="name">
      <img *ngIf="brand?.logo && !logoFailed" class="pb-logo" [src]="brand!.logo" alt="" (error)="logoFailed = true" />
      <span class="pb-initial" *ngIf="!brand?.logo || logoFailed" aria-hidden="true">{{ initial }}</span>
      <span class="pb-name">{{ name }}</span>
    </div>
  `,
  styles: [`
    :host { display: block; margin: 0 0 18px; }
    .pb { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .pb-logo { width: 40px; height: 40px; border-radius: 10px; object-fit: contain; background: light-dark(#f3f6fa, #18253d); flex: none; }
    .pb-initial {
      width: 40px; height: 40px; border-radius: 10px; flex: none;
      display: inline-flex; align-items: center; justify-content: center;
      background: var(--pp-accent, #44b4df); color: #fff; font-weight: 800; font-size: 17px;
    }
    .pb-name { font-weight: 800; font-size: 16px; line-height: 1.25; color: light-dark(#12213d, #e5ebf4); overflow-wrap: anywhere; }
  `],
})
export class PaymentBrandComponent {
  @Input() brand: CoachBrand | null | undefined;
  /** The coach's name when the page has no brand (an older server). */
  @Input() coachName: string | null | undefined;

  logoFailed = false;

  get name(): string {
    return (this.brand?.name || this.coachName || '').trim();
  }

  get initial(): string {
    return this.name.charAt(0).toUpperCase();
  }
}

/** The coach's color for the page's accents, when it is a plain color (#RRGGBB). */
export function brandAccent(brand: CoachBrand | null | undefined): string | null {
  const color = brand?.color?.trim();
  return color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null;
}

/** The server's refusal of a promo code (PROMO_UNKNOWN, PROMO_ENDED...) as its text key. */
export function promoErrorKey(err: { status?: number; error?: { error?: string } } | null | undefined): string {
  const code = err?.status === 400 ? err?.error?.error : null;
  const known = ['PROMO_UNKNOWN', 'PROMO_NOT_STARTED', 'PROMO_ENDED', 'PROMO_USED_UP', 'PROMO_NOT_FOR_OFFER',
    'PROMO_TOO_BIG', 'PROMO_NOT_HERE'];
  if (err?.status === 429) return 'PAY_PUBLIC_TOO_MANY';
  return code && known.includes(code) ? 'PAY_PROMO_ERR_' + code : 'PAY_PROMO_ERR_GENERIC';
}
