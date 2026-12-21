import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { AppFeedbackService } from 'app/service/app-feedback.service';
import { FeedbackDialogComponent } from './feedback-dialog.component';

describe('Ton avis (2026-12-14)', () => {
  let fixture: ComponentFixture<FeedbackDialogComponent>;
  let open$: BehaviorSubject<boolean>;
  let service: jasmine.SpyObj<AppFeedbackService> & { isOpen$: any };

  beforeEach(() => {
    open$ = new BehaviorSubject(false);
    service = jasmine.createSpyObj('AppFeedbackService', ['send', 'open', 'close']) as any;
    service.isOpen$ = open$.asObservable();
    service.close.and.callFake(() => open$.next(false));
    TestBed.configureTestingModule({
      imports: [FeedbackDialogComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [{ provide: AppFeedbackService, useValue: service }],
    });
    fixture = TestBed.createComponent(FeedbackDialogComponent);
    fixture.detectChanges();
  });

  it('shows nothing until the person opens it', () => {
    expect(fixture.nativeElement.querySelector('.sd-overlay')).toBeNull();
    open$.next(true); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.fb-mood').length).toBe(3);
  });

  it('sends a face alone, without text, then closes by itself', fakeAsync(() => {
    service.send.and.returnValue(of(undefined));
    open$.next(true); fixture.detectChanges();
    const c = fixture.componentInstance;
    expect(c.canSend).toBeFalse();
    c.pick('GOOD');
    expect(c.canSend).toBeTrue();
    c.send();
    expect(service.send).toHaveBeenCalledWith(jasmine.objectContaining({ mood: 'GOOD', message: null }));
    expect(c.state).toBe('sent');
    tick(2500);
    expect(service.close).toHaveBeenCalled();
  }));

  it('keeps the text when the sending fails, and says when there were too many', () => {
    open$.next(true); fixture.detectChanges();
    const c = fixture.componentInstance;
    c.message = 'Le calendrier est lent';
    service.send.and.returnValue(throwError(() => ({ status: 500 })));
    c.send();
    expect(c.state).toBe('failed');
    c.retry();
    expect(c.message).toBe('Le calendrier est lent');
    service.send.and.returnValue(throwError(() => ({ status: 429 })));
    c.send();
    expect(c.state).toBe('tooMany');
  });
});
