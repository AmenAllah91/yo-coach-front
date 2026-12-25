import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { environment } from '@env/environment';
import { AiConnectStatus } from 'app/service/ai-connect.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { AiConnectTabComponent } from './ai-connect-tab.component';

describe('AiConnectTabComponent (MCP lot 4)', () => {
  let http: HttpTestingController;
  const statusUrl = `${environment.baseApiUrl}/api/ai/connect`;
  const status = (patch: Partial<AiConnectStatus> = {}): AiConnectStatus => ({
    enabled: true, url: 'https://integration.yo-coach.app/yo-coach-app/mcp', clientId: 'yocoach-mcp',
    included: true, reason: null, limit: 300, used: 120, remaining: 180, resetAt: '2026-11-30T23:00:00Z',
    lastUsedAt: null, agreed: true, agreedAt: '2026-12-25T09:00:00Z', accessCut: false, cutAt: null, ...patch,
  });
  /** What a server older than the warning sends: none of the four new fields. */
  const oldServerStatus = (): Record<string, unknown> => {
    const body: Record<string, unknown> = { ...status() };
    ['agreed', 'agreedAt', 'accessCut', 'cutAt'].forEach((k) => delete body[k]);
    return body;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AiConnectTabComponent, HttpClientTestingModule, RouterTestingModule, TranslateModule.forRoot(),
        FeatherModule.pick(allIcons)],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function render(body: AiConnectStatus | Record<string, unknown>) {
    const f = TestBed.createComponent(AiConnectTabComponent);
    f.detectChanges();
    http.expectOne(statusUrl).flush(body);
    f.detectChanges();
    return f;
  }

  /** The POST of an action: no body, no global loader or toast (the tab says it itself). */
  function expectAction(action: 'agreement' | 'cut' | 'restore') {
    const req = http.expectOne({ method: 'POST', url: `${statusUrl}/${action}` });
    expect(req.request.body).toBeNull();
    expect(req.request.headers.has('X-Skip-Toast')).toBeTrue();
    expect(req.request.headers.has('X-Skip-Loader')).toBeTrue();
    return req;
  }

  it('shows the address and the client ID to paste, the count of the month and the steps', () => {
    const f = render(status());
    const el: HTMLElement = f.nativeElement;
    expect((el.querySelector('#ai-connect-url') as HTMLInputElement).value)
      .toBe('https://integration.yo-coach.app/yo-coach-app/mcp');
    const id = el.querySelector('#ai-connect-client-id') as HTMLInputElement;
    expect(id.value).toBe('yocoach-mcp');
    expect(id.getAttribute('dir')).toBe('ltr');
    expect(el.querySelector('#ai-connect-url')!.getAttribute('dir')).toBe('ltr');
    expect(el.textContent).toContain('AI_CONNECT.CLIENT_ID_LABEL');
    expect(el.textContent).toContain('AI_CONNECT.USED_OF');
    expect(el.textContent).not.toContain('AI_CONNECT.WARNING_TITLE');
    // 5 steps in ChatGPT, 4 in Claude.
    const lists = el.querySelectorAll('ol.steps');
    expect(lists.length).toBe(2);
    expect(lists[0].querySelectorAll('li').length).toBe(5);
    expect(lists[1].querySelectorAll('li').length).toBe(4);
    expect(el.textContent).toContain('AI_CONNECT.CHATGPT_STEP_5');
    expect(el.textContent).toContain('AI_CONNECT.CLAUDE_STEP_4');
    expect(el.textContent).toContain('AI_CONNECT.WAITING');
    expect(el.querySelector('.cut-button')).not.toBeNull();
    expect(f.componentInstance.usagePercent).toBe(40);
    // 1 December at midnight in Tunis.
    expect(f.componentInstance.resetDay).toBe('01/12/2026');
  });

  it('says connected, with the day of the last request', () => {
    const f = render(status({ lastUsedAt: '2026-12-24T10:00:00Z' }));
    expect(f.nativeElement.textContent).toContain('AI_CONNECT.LINKED');
    expect(f.nativeElement.textContent).not.toContain('AI_CONNECT.WAITING');
    expect(f.componentInstance.lastUsedDay).toBe(AiConnectTabComponent.day('2026-12-24T10:00:00Z'));
  });

  it('falls back on the usual client ID when the server sends none', () => {
    const f = render(status({ clientId: null }));
    expect(f.componentInstance.clientId).toBe('yocoach-mcp');
    expect((f.nativeElement.querySelector('#ai-connect-client-id') as HTMLInputElement).value).toBe('yocoach-mcp');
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
    const f = render(status({ included: false, reason: 'PLAN', limit: null, remaining: 0, agreed: false }));
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('#ai-connect-url')).toBeNull();
    expect(el.textContent).toContain('AI_CONNECT.NOT_IN_PLAN');
    expect(el.textContent).not.toContain('AI_CONNECT.WARNING_TITLE');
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

  it('copies the client ID', async () => {
    const f = render(status({ clientId: 'yocoach-mcp-int' }));
    const write = spyOn(navigator.clipboard, 'writeText').and.returnValue(Promise.resolve());
    (f.nativeElement.querySelector('.copy-id-button') as HTMLButtonElement).click();
    await Promise.resolve();
    expect(write).toHaveBeenCalledWith('yocoach-mcp-int');
    expect(f.componentInstance.idCopied).toBeTrue();
    expect(f.componentInstance.copied).toBeFalse();
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('AI_CONNECT.ID_COPIED');
  });

  describe('the warning to accept first', () => {
    it('shows only the warning, then the address and the steps once accepted', () => {
      const f = render(status({ agreed: false, agreedAt: null }));
      const el: HTMLElement = f.nativeElement;
      expect(el.textContent).toContain('AI_CONNECT.WARNING_TITLE');
      expect(el.querySelectorAll('.warning-points li').length).toBe(4);
      expect(el.querySelector('#ai-connect-url')).toBeNull();
      expect(el.querySelector('#ai-connect-client-id')).toBeNull();
      expect(el.querySelector('ol.steps')).toBeNull();

      const button = el.querySelector('.agree-button') as HTMLButtonElement;
      button.click();
      f.detectChanges();
      // The button waits while the answer is being sent.
      expect(button.disabled).toBeTrue();
      button.click();
      expectAction('agreement').flush(status());
      f.detectChanges();

      expect(el.textContent).not.toContain('AI_CONNECT.WARNING_TITLE');
      expect(el.querySelector('#ai-connect-url')).not.toBeNull();
      expect(el.querySelector('#ai-connect-client-id')).not.toBeNull();
      expect(el.querySelectorAll('ol.steps').length).toBe(2);
    });

    it('says it when the answer cannot be saved', () => {
      const f = render(status({ agreed: false, agreedAt: null }));
      (f.nativeElement.querySelector('.agree-button') as HTMLButtonElement).click();
      expectAction('agreement').flush('down', { status: 503, statusText: 'Unavailable' });
      f.detectChanges();
      const el: HTMLElement = f.nativeElement;
      expect(el.querySelector('.save-error')?.textContent).toContain('AI_CONNECT.SAVE_ERROR');
      expect((el.querySelector('.agree-button') as HTMLButtonElement).disabled).toBeFalse();
      expect(el.querySelector('#ai-connect-url')).toBeNull();
    });

    it('reads an older server (no new fields) as not accepted and not cut', () => {
      const f = render(oldServerStatus());
      const s = f.componentInstance.status!;
      expect(s.agreed).toBeFalse();
      expect(s.agreedAt).toBeNull();
      expect(s.accessCut).toBeFalse();
      expect(s.cutAt).toBeNull();
      const el: HTMLElement = f.nativeElement;
      expect(el.textContent).toContain('AI_CONNECT.WARNING_TITLE');
      expect(el.querySelector('.cut-banner')).toBeNull();
      expect(el.querySelector('#ai-connect-url')).toBeNull();
    });
  });

  describe('cut off and restore', () => {
    it('cuts off after the question, then shows the banner with « Rétablir l\'accès » above the steps', async () => {
      const f = render(status({ lastUsedAt: '2026-12-24T10:00:00Z' }));
      const ask = spyOn(TestBed.inject(ConfirmDialogService), 'ask').and.returnValue(Promise.resolve(true));
      await f.componentInstance.cutAccess();
      expect(ask).toHaveBeenCalledWith(jasmine.objectContaining({
        title: 'AI_CONNECT.CUT_CONFIRM_TITLE', text: 'AI_CONNECT.CUT_CONFIRM_TEXT', confirm: 'AI_CONNECT.CUT',
      }));
      expectAction('cut').flush(status({ lastUsedAt: '2026-12-24T10:00:00Z', accessCut: true, cutAt: '2026-12-25T11:00:00Z' }));
      f.detectChanges();

      const el: HTMLElement = f.nativeElement;
      expect(el.querySelector('.cut-banner')?.textContent).toContain('AI_CONNECT.CUT_DONE');
      expect(f.componentInstance.cutDay).toBe(AiConnectTabComponent.day('2026-12-25T11:00:00Z'));
      expect(el.querySelector('.cut-button')).toBeNull();
      expect(el.textContent).not.toContain('AI_CONNECT.LINKED');
      // The address and the steps stay below.
      expect(el.querySelector('#ai-connect-url')).not.toBeNull();
      expect(el.querySelectorAll('ol.steps').length).toBe(2);

      (el.querySelector('.restore-button') as HTMLButtonElement).click();
      expectAction('restore').flush(status({ lastUsedAt: '2026-12-24T10:00:00Z' }));
      f.detectChanges();
      expect(el.querySelector('.cut-banner')).toBeNull();
      expect(el.textContent).toContain('AI_CONNECT.LINKED');
      expect(el.querySelector('.cut-button')).not.toBeNull();
    });

    it('does nothing when the coach answers « Annuler »', async () => {
      const f = render(status());
      spyOn(TestBed.inject(ConfirmDialogService), 'ask').and.returnValue(Promise.resolve(false));
      await f.componentInstance.cutAccess();
      http.expectNone({ method: 'POST', url: `${statusUrl}/cut` });
      expect(f.componentInstance.status!.accessCut).toBeFalse();
    });

    it('says it when the access cannot be restored', () => {
      const f = render(status({ accessCut: true, cutAt: '2026-12-25T11:00:00Z' }));
      (f.nativeElement.querySelector('.restore-button') as HTMLButtonElement).click();
      expectAction('restore').flush('down', { status: 500, statusText: 'Error' });
      f.detectChanges();
      const el: HTMLElement = f.nativeElement;
      expect(el.querySelector('.cut-banner .save-error')?.textContent).toContain('AI_CONNECT.SAVE_ERROR');
      expect(f.componentInstance.status!.accessCut).toBeTrue();
    });
  });
});
