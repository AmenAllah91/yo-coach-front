import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { environment } from '@env/environment';
import { AiConnectStatus } from 'app/service/ai-connect.service';
import { AiConnectTabComponent } from './ai-connect-tab.component';

describe('AiConnectTabComponent (MCP lot 4)', () => {
  let http: HttpTestingController;
  const statusUrl = `${environment.baseApiUrl}/api/ai/connect`;
  const status = (patch: Partial<AiConnectStatus> = {}): AiConnectStatus => ({
    enabled: true, url: 'https://integration.yo-coach.app/yo-coach-app/mcp', clientId: 'yocoach-mcp',
    included: true, reason: null, limit: 300, used: 120, remaining: 180, resetAt: '2026-11-30T23:00:00Z',
    lastUsedAt: null, ...patch,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AiConnectTabComponent, HttpClientTestingModule, RouterTestingModule, TranslateModule.forRoot(),
        FeatherModule.pick(allIcons)],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function render(body: AiConnectStatus) {
    const f = TestBed.createComponent(AiConnectTabComponent);
    f.detectChanges();
    http.expectOne(statusUrl).flush(body);
    f.detectChanges();
    return f;
  }

  it('shows the address to paste, the count of the month and the steps', () => {
    const f = render(status());
    const el: HTMLElement = f.nativeElement;
    expect((el.querySelector('#ai-connect-url') as HTMLInputElement).value)
      .toBe('https://integration.yo-coach.app/yo-coach-app/mcp');
    expect(el.textContent).toContain('AI_CONNECT.USED_OF');
    expect(el.textContent).toContain('AI_CONNECT.CHATGPT_STEP_1');
    expect(el.textContent).toContain('AI_CONNECT.CLAUDE_STEP_1');
    expect(el.textContent).toContain('yocoach-mcp');
    expect(el.textContent).toContain('AI_CONNECT.NEVER_USED');
    expect(f.componentInstance.usagePercent).toBe(40);
    // 1 December at midnight in Tunis.
    expect(f.componentInstance.resetDay).toBe('01/12/2026');
  });

  it('says "no limit" when the plan has no number', () => {
    const f = render(status({ limit: null, remaining: null }));
    expect(f.nativeElement.textContent).toContain('AI_CONNECT.USED_NO_LIMIT');
    expect(f.nativeElement.querySelector('.usage-track')).toBeNull();
  });

  it('offers to change plan when nothing is left this month', () => {
    const f = render(status({ used: 300, remaining: 0 }));
    expect(f.componentInstance.exhausted).toBeTrue();
    expect(f.nativeElement.textContent).toContain('AI_CONNECT.EXHAUSTED');
  });

  it('hides the address when the plan does not include it, and offers to change plan', () => {
    const f = render(status({ included: false, reason: 'PLAN', limit: null, remaining: 0 }));
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('#ai-connect-url')).toBeNull();
    expect(el.textContent).toContain('AI_CONNECT.NOT_IN_PLAN');
    expect(el.querySelector('a[href="/subscription/change-plan"]')).not.toBeNull();
  });

  it('sends a blocked coach to the plan tab', () => {
    const f = render(status({ included: false, reason: 'READ_ONLY', remaining: 0 }));
    let opened = false;
    f.componentInstance.openPlan.subscribe(() => (opened = true));
    expect(f.nativeElement.textContent).toContain('AI_CONNECT.READ_ONLY');
    (f.nativeElement.querySelector('.locked button') as HTMLButtonElement).click();
    expect(opened).toBeTrue();
  });

  it('says when the feature is switched off', () => {
    const f = render(status({ enabled: false, url: null }));
    expect(f.nativeElement.textContent).toContain('AI_CONNECT.OFF');
    expect(f.nativeElement.querySelector('#ai-connect-url')).toBeNull();
  });

  it('offers to try again when the status cannot be read', () => {
    const f = TestBed.createComponent(AiConnectTabComponent);
    f.detectChanges();
    http.expectOne(statusUrl).flush('down', { status: 503, statusText: 'Unavailable' });
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('AI_CONNECT.LOAD_ERROR');
    (f.nativeElement.querySelector('[role="alert"] button') as HTMLButtonElement).click();
    http.expectOne(statusUrl).flush(status());
    f.detectChanges();
    expect(f.nativeElement.querySelector('#ai-connect-url')).not.toBeNull();
  });

  it('copies the address', async () => {
    const f = render(status());
    const write = spyOn(navigator.clipboard, 'writeText').and.returnValue(Promise.resolve());
    f.componentInstance.copyUrl();
    await Promise.resolve();
    expect(write).toHaveBeenCalledWith('https://integration.yo-coach.app/yo-coach-app/mcp');
    expect(f.componentInstance.copied).toBeTrue();
  });
});
