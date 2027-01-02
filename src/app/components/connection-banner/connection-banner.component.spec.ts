import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { ConnectionStatusService } from '../../service/connection-status.service';
import { ConnectionBannerComponent } from './connection-banner.component';

describe('ConnectionBannerComponent', () => {
  const problem$ = new BehaviorSubject<string | null>(null);

  beforeEach(() => {
    problem$.next(null);
    TestBed.configureTestingModule({
      imports: [ConnectionBannerComponent, TranslateModule.forRoot()],
      providers: [{ provide: ConnectionStatusService, useValue: { problem$ } }],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', {
      CONNECTION_OFFLINE_TITLE: 'Vous êtes hors ligne',
      CONNECTION_UNREACHABLE_TITLE: 'YoCoach ne répond pas pour le moment',
    });
    translate.use('fr');
  });

  it('shows nothing while all is well, then the right banner, then nothing again', () => {
    const fixture = TestBed.createComponent(ConnectionBannerComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();

    problem$.next('offline');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Vous êtes hors ligne');

    problem$.next('unreachable');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('YoCoach ne répond pas pour le moment');

    problem$.next(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
  });
});
