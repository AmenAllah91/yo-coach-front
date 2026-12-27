import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { SessionExpiryService } from '../../service/session-expiry.service';
import { SessionExpiredComponent } from './session-expired.component';

describe('SessionExpiredComponent', () => {
  const expired$ = new BehaviorSubject(false);
  const session = { expired$, reconnect: jasmine.createSpy('reconnect').and.returnValue(new Promise(() => {})) };

  beforeEach(() => {
    expired$.next(false);
    TestBed.configureTestingModule({
      imports: [SessionExpiredComponent, TranslateModule.forRoot()],
      providers: [{ provide: SessionExpiryService, useValue: session }],
    });
  });

  it('shows nothing while the session is alive, then one window with the button focused', () => {
    const fixture = TestBed.createComponent(SessionExpiredComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alertdialog"]')).toBeNull();

    expired$.next(true);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('[role="alertdialog"] button');
    expect(button).not.toBeNull();
    expect(document.activeElement).toBe(button);

    button.click();
    fixture.detectChanges();
    expect(session.reconnect).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBeTrue();
  });
});
