import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from '@env/environment';
import { ToastService } from 'app/service/toast.service';
import { AiBudgetCardComponent } from './ai-budget-card.component';

/** Admin (2026-12-25): the monthly ceiling of the AI spending, set on the page « Fonctions ». */
describe('AiBudgetCardComponent', () => {
  const url = `${environment.baseApiUrl}/api/admin/ai-budget`;
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(() => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    TestBed.configureTestingModule({
      imports: [AiBudgetCardComponent, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ToastService, useValue: toast }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  it('shows what was spent this month and saves a new ceiling', () => {
    const fixture = TestBed.createComponent(AiBudgetCardComponent);
    fixture.detectChanges();
    http.expectOne(url).flush({ monthlyBudgetUsd: 20, defaultUsd: 20, spentUsd: 17 });
    fixture.detectChanges();
    const c = fixture.componentInstance;
    expect(c.value).toBe(20);
    expect(c.percent).toBe(85);
    expect(fixture.nativeElement.querySelector('.budget-bar--high')).toBeTruthy();

    c.value = 50;
    c.save();
    const put = http.expectOne(url);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ monthlyBudgetUsd: 50 });
    put.flush({ monthlyBudgetUsd: 50, defaultUsd: 20, spentUsd: 17 });
    expect(c.budget?.monthlyBudgetUsd).toBe(50);
    expect(toast.success).toHaveBeenCalled();
    http.verify();
  });

  it('keeps the value and warns when the save fails', () => {
    const fixture = TestBed.createComponent(AiBudgetCardComponent);
    fixture.detectChanges();
    http.expectOne(url).flush({ monthlyBudgetUsd: 20, defaultUsd: 20, spentUsd: 3 });
    const c = fixture.componentInstance;
    c.value = 40;
    c.save();
    http.expectOne(url).flush('no', { status: 500, statusText: 'Error' });
    expect(c.budget?.monthlyBudgetUsd).toBe(20);
    expect(toast.error).toHaveBeenCalled();
  });
});
