import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';
import { AppFeedbackService } from 'app/service/app-feedback.service';
import { AdminAppFeedbackComponent } from './admin-app-feedback.component';

describe('Admin › Avis (2026-12-14)', () => {
  it('lists the new feedback first and marks one done', () => {
    const service = jasmine.createSpyObj('AppFeedbackService', ['list', 'mark']);
    service.list.and.returnValue(of({ content: [
      { id: 'f1', mood: 'BAD', message: 'Le calendrier est lent', page: '/programs', userName: 'Julie B', userRole: 'COACH', status: 'NEW', createdAt: '2026-12-14T10:00:00Z' },
    ], totalElements: 1, page: 0, size: 20, unread: 1 }));
    service.mark.and.returnValue(of({}));
    TestBed.configureTestingModule({
      imports: [AdminAppFeedbackComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [{ provide: AppFeedbackService, useValue: service }],
    });
    const fixture = TestBed.createComponent(AdminAppFeedbackComponent);
    fixture.detectChanges();
    expect(service.list).toHaveBeenCalledWith('NEW', 0, 20);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.fb-text')?.textContent).toContain('Le calendrier est lent');
    expect(el.querySelector('.fb-count')?.textContent?.trim()).toBe('1');
    fixture.componentInstance.mark(fixture.componentInstance.items[0], 'DONE');
    expect(service.mark).toHaveBeenCalledWith('f1', 'DONE');
    expect(service.list).toHaveBeenCalledTimes(2);
  });
});
