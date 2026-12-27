import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { throwError } from 'rxjs';

import { EditProfileComponent } from './edit-profile.component';
import { UsersService } from '../../../service/users.service';

describe('EditProfileComponent', () => {
  let component: EditProfileComponent;
  let fixture: ComponentFixture<EditProfileComponent>;

  beforeEach(async () => {
    sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [EditProfileComponent, HttpClientTestingModule, TranslateModule.forRoot()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(EditProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows a paid pack of Fenko credits by its credits, without plan details (2026-12-27)', () => {
    component.openInvoiceDetails({
      id: 90, subscriptionId: 41, amount: 36, invoiceDate: '2026-12-27', dueDate: '2026-12-29', status: 'PAID',
      planName: '200 crédits Fenko', currency: 'TND', invoiceType: 'EXTRAS', creationReason: 'MANUAL',
      baseAmount: 36, addonAmount: 0, discountAmount: 0, credits: 200, creditPack: 'PACK_200',
    });
    fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;

    expect(text).toContain('200 crédits Fenko');
    expect(text).toContain('INVOICE_TAB_TYPE_FENKO');
    expect(text).not.toContain('Extras');
    expect(text).not.toContain('INVOICE_TAB_REASON');
    expect(text).not.toContain('INVOICE_TAB_DISCOUNT');
  });

  it('says how long to wait after too many password attempts, the other refusals unchanged (audit client 2026-12-25)', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', {
      PASSWORD_UPDATE_FAILED: 'Échec de la modification du mot de passe.',
      PASSWORD_TOO_MANY_ATTEMPTS_MINUTES: 'Trop d\'essais de mot de passe. Réessayez dans {{minutes}} minutes.',
    });
    translate.use('fr');
    const users = TestBed.inject(UsersService);
    const answer = spyOn(users, 'updateMyPassword');
    const submit = () => {
      (component as any).userData = { id: 'client-1' };
      component.passwordFormModel = { oldPassword: 'old-password-1', newPassword: 'New-password-2026', confirmPassword: 'New-password-2026' };
      component.onSubmitNewPassword();
    };

    answer.and.returnValue(throwError(() => ({ status: 429,
      error: { code: 'TOO_MANY_PASSWORD_ATTEMPTS', error: 'Too many wrong passwords.', retryAfter: 700 } })));
    submit();
    expect(component.passwordError).toBe('Trop d\'essais de mot de passe. Réessayez dans 12 minutes.');
    expect(component.isChangingPassword).toBeFalse();

    answer.and.returnValue(throwError(() => ({ status: 400, error: { error: 'Current password is incorrect.' } })));
    submit();
    expect(component.passwordError).toBe('Échec de la modification du mot de passe.');
  });
});
