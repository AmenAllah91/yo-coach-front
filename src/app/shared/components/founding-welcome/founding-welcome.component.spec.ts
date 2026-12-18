import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from '@env/environment';
import { FoundingWelcomeComponent, FoundingWelcomeService } from './founding-welcome.component';

describe('FoundingWelcomeComponent (2026-12-18)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [FoundingWelcomeComponent, HttpClientTestingModule, TranslateModule.forRoot()] });
  });

  it('opens once for a Founding Coach who never saw it, and the server remembers when it is closed', () => {
    const fixture = TestBed.createComponent(FoundingWelcomeComponent);
    const service = TestBed.inject(FoundingWelcomeService);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();

    service.showIfPending({ foundingCoach: true, foundingWelcomePending: true, firstName: 'Sami', foundingCoachNumber: 7 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
    expect(fixture.componentInstance.numberLabel).toBe('007');

    (fixture.nativeElement.querySelector('.fw-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    const seen = http.expectOne(`${environment.baseApiUrl}/api/users/me/founding-welcome`);
    expect(seen.request.method).toBe('POST');
    seen.flush(null);

    // Read again (another page): not shown twice.
    service.showIfPending({ foundingCoach: true, foundingWelcomePending: true });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  });

  it('stays closed when already seen or without the badge', () => {
    const fixture = TestBed.createComponent(FoundingWelcomeComponent);
    const service = TestBed.inject(FoundingWelcomeService);
    service.showIfPending({ foundingCoach: true, foundingWelcomePending: false });
    service.showIfPending({ foundingCoach: false, foundingWelcomePending: true });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  });
});
