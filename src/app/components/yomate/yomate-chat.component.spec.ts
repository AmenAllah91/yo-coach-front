import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { DocumentService } from 'app/service/document.service';
import { ChatService } from 'app/service/chat.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { YoMateConversation, YoMatePack, YoMateService, YoMateStatus } from 'app/service/yomate.service';
import { YoMateChatComponent } from './yomate-chat.component';

describe('YoMateChatComponent', () => {
  let fixture: ComponentFixture<YoMateChatComponent>;
  let component: YoMateChatComponent;
  let api: jasmine.SpyObj<YoMateService>;
  let router: jasmine.SpyObj<Router>;
  let chat: jasmine.SpyObj<ChatService>;
  let subscriptionState: { snapshot: any };

  const PACKS: YoMatePack[] = [
    { code: 'PACK_200', credits: 200, priceTnd: 36, priceUsd: 12 },
    { code: 'PACK_450', credits: 450, priceTnd: 72, priceUsd: 24 },
    { code: 'PACK_1000', credits: 1000, priceTnd: 135, priceUsd: 45 },
    { code: 'PACK_2000', credits: 2000, priceTnd: 255, priceUsd: 85 },
  ];

  const status = (over: Partial<YoMateStatus> = {}): YoMateStatus =>
    ({
      enabled: true, reason: null, monthlyLimit: 50, monthlyLeft: 20, bought: 8, total: 28, resetAt: '2027-01-01T00:00:00Z',
      prices: { MESSAGE: 1, WEBSITE_CREATE: 10, WEBSITE_CHANGE: 5, PHOTOS: 1 }, ...over,
    });

  const conversation = (over: Partial<YoMateConversation> = {}): YoMateConversation => ({
    id: 'c1', title: 'Mon site', pending: false, full: false, updatedAt: '2026-12-25T10:00:00Z',
    turns: [{ role: 'coach', text: 'Fais mon site', photos: [], actions: [], error: false, at: '2026-12-25T10:00:00Z' }],
    ...over,
  });

  beforeEach(async () => {
    api = jasmine.createSpyObj<YoMateService>('YoMateService',
      ['status', 'list', 'get', 'start', 'send', 'delete', 'openChat', 'packs', 'buyPack', 'syncPacks', 'agree', 'report']);
    (api as any).showPacks = signal(false);
    api.packs.and.returnValue(of(PACKS));
    api.syncPacks.and.returnValue(of({ added: 0 }));
    subscriptionState = { snapshot: { currency: 'TND' } };
    (api as any).open = signal(false);
    (api as any).draft = signal('');
    (api as any).composersOnPage = signal(0);
    (api as any).available = signal(true);
    (api as any).everOpened = signal(false);
    (api as any).markOpened = jasmine.createSpy('markOpened');
    api.status.and.returnValue(of(status()));
    api.list.and.returnValue(of([]));
    router = jasmine.createSpyObj<Router>('Router', ['navigate', 'createUrlTree', 'serializeUrl']);
    router.serializeUrl.and.returnValue('/workout/program-library');
    chat = jasmine.createSpyObj<ChatService>('ChatService', ['openPanelWithClient']);
    await TestBed.configureTestingModule({
      imports: [YoMateChatComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        { provide: YoMateService, useValue: api },
        { provide: Router, useValue: router },
        { provide: ChatService, useValue: chat },
        { provide: CoachSubscriptionStateService, useValue: subscriptionState },
        { provide: DocumentService, useValue: jasmine.createSpyObj('DocumentService', ['uploadFileInPath']) },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(YoMateChatComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function open(): void {
    api.open.set(true);
    fixture.detectChanges();
    TestBed.flushEffects?.();
    fixture.detectChanges();
  }

  it('opens the chat (from the round of the top bar) with the conversations left', () => {
    expect(fixture.nativeElement.querySelector('.ym-launcher')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ym-panel')).toBeNull();
    open();
    expect(api.status).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.ym-panel')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-count')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('.ym-chip').length).toBe(component.suggestions.length);
  });

  it('asks the coach to accept once before anything is sent to the AI provider (audit 2026-12-28)', () => {
    api.status.and.returnValue(of(status({ agreed: false })));
    api.agree.and.returnValue(of(status({ agreed: true })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-agreement')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-compose')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.ym-chip').length).toBe(0);
    fixture.nativeElement.querySelector('.ym-agreement .ym-primary').click();
    fixture.detectChanges();
    expect(api.agree).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('.ym-agreement')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ym-compose')).toBeTruthy();
  });

  it('does not ask again once the coach accepted, nor when an older server says nothing', () => {
    open();
    expect(fixture.nativeElement.querySelector('.ym-agreement')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ym-compose')).toBeTruthy();
  });

  it('suggests no poster and gives no poster price while the server sends no price for it (2026-12-27)', () => {
    open();
    expect(component.postersOn).toBeFalse();
    expect(component.suggestions).not.toContain('YOMATE.SUGGEST_POSTER');
    expect(component.suggestions.length).toBe(7);
    expect(fixture.nativeElement.querySelector('.ym-welcome-prices').textContent).not.toContain('YOMATE.PRICES_POSTER');
  });

  it('suggests a poster and gives its price when posters are back on the server', () => {
    api.status.and.returnValue(of(status({ prices: { MESSAGE: 1, WEBSITE_CREATE: 10, WEBSITE_CHANGE: 5, POSTER: 5 } })));
    open();
    expect(component.postersOn).toBeTrue();
    expect(component.suggestions).toContain('YOMATE.SUGGEST_POSTER');
    expect(component.suggestions).toBe(component.suggestions); // the same list each time: no endless redraw
    expect(fixture.nativeElement.querySelector('.ym-welcome-prices').textContent).toContain('YOMATE.PRICES_POSTER');
  });

  it('sends a PDF and an Excel file for Fenko to read, and counts a credit for each (2026-12-27)', async () => {
    api.status.and.returnValue(of(status({ prices: { MESSAGE: 2, WEBSITE_CREATE: 48, WEBSITE_CHANGE: 16, FILE: 5 } })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-welcome-prices').textContent).toContain('YOMATE.PRICES_FILE');
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[type=file]');
    expect(input.accept).toContain('.pdf');
    expect(input.accept).toContain('.xlsx');
    expect(input.accept).toContain('.docx');
    const pdf = new File(['%PDF-1.4 programme'], 'programme.pdf', { type: 'application/pdf' });
    const csv = new File(['Jour,Exercice\nLundi,Squat'], 'semaines.csv', { type: 'text/csv' });
    await component.onFiles({ target: { files: [pdf, csv], value: '' } } as any);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.ym-picked-file').length).toBe(2);
    expect(component.canSend).toBeTrue();
    api.start.and.returnValue(of(conversation({ pending: true })));

    await component.send();

    const files = api.start.calls.mostRecent().args[3]!;
    expect(files.length).toBe(2);
    expect(files[0]).toEqual(jasmine.objectContaining({ name: 'programme.pdf', kind: 'PDF' }));
    expect(atob(files[0].data)).toBe('%PDF-1.4 programme');
    expect(files[1]).toEqual({ name: 'semaines.csv', kind: 'TEXT', data: 'Jour,Exercice\nLundi,Squat' });
    expect(component.files.length).toBe(0);
    expect(component.status?.total).toBe(16); // 28 - the message (2) - two files (5 each)
    component.ngOnDestroy();
  });

  it('counts a long PDF by 10 pages, as the server does (2026-12-27)', async () => {
    api.status.and.returnValue(of(status({ prices: { MESSAGE: 2, FILE: 5 } })));
    open();
    const pdf = new File(['%PDF-1.4 livre'], 'livre.pdf', { type: 'application/pdf' });
    await component.onFiles({ target: { files: [pdf], value: '' } } as any);
    api.start.and.returnValue(of(conversation({
      pending: true,
      turns: [{ role: 'coach', text: 'Lis', photos: [], files: [{ id: 'file1', name: 'livre.pdf', kind: 'PDF', pages: 23 }],
        actions: [], error: false, at: new Date().toISOString() }],
    })));

    await component.send();

    expect(component.status?.total).toBe(11); // 28 - the message (2) - 23 pages = 3 parts of 5
    component.ngOnDestroy();
  });

  it('refuses a file Fenko cannot read, and a fourth file', async () => {
    open();
    await component.onFiles({ target: { files: [new File(['x'], 'ancien.doc')], value: '' } } as any);
    expect(component.error).toBe('YOMATE.ERROR_FILE');
    expect(component.files.length).toBe(0);
    const txt = () => new File(['note'], 'note.txt', { type: 'text/plain' });
    await component.onFiles({ target: { files: [txt(), txt(), txt(), txt()], value: '' } } as any);
    expect(component.files.length).toBe(3);
    expect(component.error).toBe('YOMATE.ERROR_TOO_MANY_FILES');
    component.removeFile(0);
    expect(component.files.length).toBe(2);
  });

  it('shows the files of a coach message by their names', () => {
    api.list.and.returnValue(of([{ id: 'c1', title: 'Prog', updatedAt: new Date().toISOString() } as any]));
    api.get.and.returnValue(of(conversation({
      turns: [{ role: 'coach', text: 'Crée-le', photos: [], files: [{ id: 'file1', name: 'programme.pdf', kind: 'PDF' }],
        actions: [], error: false, at: new Date().toISOString() }],
    })));
    component.conversation = conversation({
      turns: [{ role: 'coach', text: 'Crée-le', photos: [], files: [{ id: 'file1', name: 'programme.pdf', kind: 'PDF' }],
        actions: [], error: false, at: new Date().toISOString() }],
    });
    open();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-file .ym-file-name').textContent).toContain('programme.pdf');
  });

  it('shows the pages of a PDF, paid by 10 pages (2026-12-27)', () => {
    component.conversation = conversation({
      turns: [{ role: 'coach', text: 'Lis-le', photos: [], files: [{ id: 'file1', name: 'livre.pdf', kind: 'PDF', pages: 23 }],
        actions: [], error: false, at: new Date().toISOString() }],
    });
    open();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-file .ym-file-pages').textContent).toContain('YOMATE.FILE_PAGES');
  });

  it('says a PDF has too many pages and keeps the message (2026-12-27)', fakeAsync(() => {
    open();
    api.start.and.returnValue(throwError(() => ({ status: 400, error: { code: 'YOMATE_FILE_PAGES', name: 'livre.pdf', max: 50 } })));
    component.text = 'Lis ce livre';
    component.send();
    tick();
    expect(component.error).toBe('YOMATE.ERROR_FILE_PAGES');
    expect(component.text).toBe('Lis ce livre');

    flush();
  }));

  it('says an answer lost when the server stopped gave the credits back (2026-12-27)', () => {
    component.conversation = conversation({
      turns: [{ role: 'coach', text: 'Fais mon site', photos: [], actions: [], error: false, at: new Date().toISOString() },
        { role: 'yomate', text: null, photos: [], actions: [], error: true, errorKind: 'INTERRUPTED', at: new Date().toISOString() } as any],
    });
    open();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('YOMATE.INTERRUPTED');
    expect(fixture.nativeElement.textContent).not.toContain('YOMATE.ANSWER_ERROR');
  });

  it('starts a conversation, then reads it again until Fenko has answered', fakeAsync(() => {
    open();
    api.start.and.returnValue(of(conversation({ pending: true })));
    api.get.and.returnValue(of(conversation({
      turns: [
        ...conversation().turns,
        { role: 'yomate', text: 'Votre site est prêt.', photos: [], actions: ['WEBSITE'], error: false, credits: 11, at: '2026-12-25T10:01:00Z' },
      ],
    })));
    component.text = 'Fais mon site';
    component.send();
    tick();
    expect(api.start).toHaveBeenCalledWith('Fais mon site', [], undefined, [], jasmine.any(String));
    expect(component.waiting).toBeTrue();
    expect(component.status?.total).toBe(27); // the message's credit, at once
    tick(2500);
    fixture.detectChanges();
    expect(api.get).toHaveBeenCalledWith('c1');
    expect(component.waiting).toBeFalse();
    expect(api.status).toHaveBeenCalledTimes(2); // the credits the website took are read again
    expect(fixture.nativeElement.querySelector('.ym-cost').textContent).toContain('YOMATE.COST');
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.ym-action');
    expect(button).toBeTruthy();
    button.click();
    expect(router.navigate).toHaveBeenCalledWith(['/websites/create']);
    expect(api.open()).toBeFalse();
    tick(10000); // nothing more is read once the answer is there
    expect(api.get).toHaveBeenCalledTimes(1);

    flush();
  }));

  it('opens again the last conversation of the day, not an older one', () => {
    api.list.and.returnValue(of([
      { id: 'old', title: 'Vieux', updatedAt: '2020-01-01T00:00:00Z' },
      { id: 'c1', title: 'Mon site', updatedAt: new Date().toISOString() },
    ]));
    api.get.and.returnValue(of(conversation()));
    open();
    expect(api.get).toHaveBeenCalledOnceWith('c1');
    expect(component.conversation?.id).toBe('c1');
  });

  it('keeps an empty chat when the last conversation is more than a day old', () => {
    api.list.and.returnValue(of([{ id: 'old', title: 'Vieux', updatedAt: '2020-01-01T00:00:00Z' }]));
    open();
    expect(api.get).not.toHaveBeenCalled();
    expect(component.conversation).toBeNull();
  });

  it('gives a button to open the program, meal plan or questionnaire Fenko made', () => {
    open();
    const links = component.links({
      role: 'yomate', text: 'Prêt', photos: [], error: false, credits: 6, at: '2026-12-26T10:00:00Z',
      actions: ['WORKOUT:p1', 'MEAL_PLAN:m1', 'CHECK_IN:f1', 'DASHBOARD', 'DASHBOARD', 'WEBSITE'],
    } as any);
    expect(links.map((l) => l.path)).toEqual([
      ['/workout/edit-workout', 'p1'], ['/nutrition/create-full-plan', 'm1'], ['/forms', 'f1', 'edit'], ['/coach-dashboard'],
    ]);
    component.openLink(links[0].path);
    expect(router.navigate).toHaveBeenCalledWith(['/workout/edit-workout', 'p1']);
    expect(api.open()).toBeFalse();
  });

  it('shows the answer with steps, bold words and a blue link that opens the page (2026-12-28)', () => {
    api.list.and.returnValue(of([{ id: 'c1', title: 'Mon site', updatedAt: new Date().toISOString() }]));
    api.get.and.returnValue(of(conversation({ turns: [
      { role: 'coach', text: 'Comment créer un programme ? **non**', photos: [], actions: [], error: false, at: '2026-12-25T10:00:00Z' },
      { role: 'yomate', text: 'Voici :\n1. Ouvrez [Programmes](yocoach:programs)\n2. Cliquez sur **Créer un programme**\nOu [ce site](https://evil.example).',
        photos: [], actions: [], error: false, at: '2026-12-25T10:00:05Z' },
    ] })));
    open();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelectorAll('.ym-rich ol li').length).toBe(2);
    expect(page.querySelector('.ym-rich strong')?.textContent).toBe('Créer un programme');
    const links = page.querySelectorAll<HTMLAnchorElement>('.ym-page-link');
    expect(links.length).toBe(1); // the web address is only text
    expect(links[0].textContent).toBe('Programmes');
    expect(page.textContent).toContain('Ou ce site.');
    expect(page.textContent).toContain('Comment créer un programme ? **non**'); // the coach's own text stays as typed
    links[0].click();
    expect(router.navigate).toHaveBeenCalledWith(['/workout/program-library'], { queryParams: undefined });
    expect(api.open()).toBeFalse();
  });

  it('finds the posters of an answer', () => {
    expect(component.posters({ actions: ['WEBSITE', 'POSTER:p1', 'POSTER:'] } as any)).toEqual(['p1']);
  });

  it('sends the next messages in the same conversation', fakeAsync(() => {
    open();
    component.conversation = conversation();
    api.send.and.returnValue(of(conversation()));
    component.text = 'Plus de bleu';
    component.send();
    tick();
    expect(api.send).toHaveBeenCalledWith('c1', 'Plus de bleu', [], undefined, [], jasmine.any(String));
    expect(api.start).not.toHaveBeenCalled();

    flush();
  }));

  it('gives the message back and explains gently when the credits are used up', fakeAsync(() => {
    open();
    api.start.and.returnValue(throwError(() => ({ status: 402, error: { code: 'YOMATE_NOT_ENOUGH_CREDITS', resetAt: '2027-01-01T00:00:00Z' } })));
    component.text = 'Fais mon site';
    component.send();
    tick();
    expect(component.text).toBe('Fais mon site');
    expect(component.error).toBe('YOMATE.NO_CREDITS_UNTIL');
    expect(component.outgoing).toBeNull();

    flush();
  }));

  it('« Acheter des crédits » shows the 4 packs, in dinars, with what each saves (2026-12-27)', () => {
    open();
    const buy = fixture.nativeElement.querySelector('.ym-buy') as HTMLButtonElement;
    expect(buy).toBeTruthy();
    buy.click();
    fixture.detectChanges();

    expect(component.showPacks).toBeTrue();
    expect(fixture.nativeElement.querySelectorAll('.ym-pack').length).toBe(4);
    expect(fixture.nativeElement.querySelector('.ym-compose')).toBeNull();
    expect(component.priceOf(PACKS[0])).toBe('36 YOMATE.DINARS');
    expect(component.saving(PACKS[0])).toBe(0);
    expect(component.saving(PACKS[1])).toBe(11);
    expect(component.saving(PACKS[2])).toBe(25);
    expect(component.saving(PACKS[3])).toBe(29);
  });

  it('a pack opens its payment page; the packs are shown in dollars for a coach billed in dollars', () => {
    api.buyPack.and.returnValue(of({ invoiceId: 90, credits: 450, amount: 72, currency: 'TND', redirectUrl: 'https://pay.example/90', status: 'PENDING' }));
    const go = spyOn(component, 'goToPayment');
    open();
    component.openPacks();
    component.buy(PACKS[1]);

    expect(api.buyPack).toHaveBeenCalledWith('PACK_450');
    expect(go).toHaveBeenCalledWith('https://pay.example/90');
    expect(component.buying).toBe('PACK_450'); // stays busy while the payment page opens

    subscriptionState.snapshot = { currency: 'USD' };
    expect(component.priceOf(PACKS[1])).toContain('24');
    expect(component.priceOf(PACKS[1])).toContain('$');
  });

  it('a pack refused while Fenko pauses says why, and the payment being down is said too', () => {
    open();
    component.openPacks();
    api.buyPack.and.returnValue(throwError(() => ({ status: 409, error: { message: 'YOMATE_PACKS_CLOSED:PAUSE' } })));
    component.buy(PACKS[0]);
    expect(component.packError).toBe('YOMATE.PAUSE');
    expect(component.buying).toBeNull();

    api.buyPack.and.returnValue(throwError(() => ({ status: 503, error: {} })));
    component.buy(PACKS[0]);
    expect(component.packError).toBe('YOMATE.PACKS_PAYMENT_DOWN');
  });

  it('no credit left: the error offers the packs', fakeAsync(() => {
    open();
    api.start.and.returnValue(throwError(() => ({ status: 402, error: { code: 'YOMATE_NOT_ENOUGH_CREDITS' } })));
    component.text = 'Fais mon site';
    component.send();
    tick();
    fixture.detectChanges();
    expect(component.errorOffersPacks).toBeTrue();
    expect(fixture.nativeElement.querySelector('.ym-error .ym-link')).toBeTruthy();
    flush();
  }));

  it('the packs paid while the coach was away give their credits when Fenko opens', () => {
    api.syncPacks.and.returnValue(of({ added: 450 }));
    open();
    expect(api.syncPacks).toHaveBeenCalled();
    expect(component.packsAdded).toBe(450);
    expect(api.status).toHaveBeenCalledTimes(2); // the credits read again
    expect(fixture.nativeElement.querySelector('.ym-added')).toBeTruthy();
  });

  it('says gently that Fenko pauses, without blaming the coach', () => {
    api.status.and.returnValue(of(status({ reason: 'PAUSE' })));
    open();
    expect(component.usable).toBeFalse();
    expect(fixture.nativeElement.querySelector('.ym-compose')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('YOMATE.PAUSE');
  });

  it('shows the credits and blocks the box when none is left', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 0, total: 0, resetAt: null })));
    open();
    expect(component.noCredits).toBeTrue();
    expect(fixture.nativeElement.querySelector('.ym-credits--empty')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('YOMATE.NO_CREDITS');
    expect(fixture.nativeElement.querySelector('.ym-chip')).toBeNull();
  });

  it('welcomes a new coach who never had a credit, without saying the credits are all used (2026-12-28)', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 0, total: 0, resetAt: null, firstTime: true })));
    open();
    expect(component.firstTime).toBeTrue();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('YOMATE.FIRST_TIME');
    expect(text).toContain('YOMATE.PRICES');
    expect(text).not.toContain('YOMATE.NO_CREDITS');
    expect(fixture.nativeElement.querySelector('.ym-credits--empty')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ym-welcome .ym-primary')).toBeTruthy(); // « Acheter des crédits »
    expect(fixture.nativeElement.querySelector('.ym-chip')).toBeNull();
  });

  it('offers no plan when no credit is left: no plan gives Fenko credits (2026-12-27)', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 0, total: 0, resetAt: null })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-welcome .ym-action')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('YOMATE.SEE_PLANS');
    expect(component.links({ role: 'yomate', text: 'x', photos: [], actions: ['CREDITS'], error: false, at: '' } as any))
      .toEqual([]);
  });

  it('shows the credits of the wallet, without end date (2026-12-27)', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 120, total: 120, resetAt: null })));
    open();
    const detail = fixture.nativeElement.querySelector('.ym-credits-detail').textContent;
    expect(detail).toContain('YOMATE.CREDITS_NO_END');
    expect(detail).not.toContain('YOMATE.CREDITS_MONTH');
    expect(detail).not.toContain('YOMATE.CREDITS_BOUGHT');
  });

  it('hides itself for someone the server refuses (a client, the staff)', () => {
    api.status.and.returnValue(throwError(() => ({ status: 403 })));
    open();
    expect(component.forbidden).toBeTrue();
    expect(api.available()).toBeFalse();
    expect(fixture.nativeElement.querySelector('.ym-panel')).toBeNull();
  });

  it('stays usable when the status cannot be read just now (network, server error)', () => {
    api.status.and.returnValue(throwError(() => ({ status: 503 })));
    open();
    expect(component.forbidden).toBeFalse();
    expect(component.usable).toBeTrue();
  });

  it('sends with Enter and keeps Shift+Enter for a new line', () => {
    open();
    const send = spyOn(component, 'send');
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));
    expect(send).not.toHaveBeenCalled();
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(send).toHaveBeenCalled();
  });

  it('puts a suggestion of the dashboard card in the box', () => {
    api.draft.set('Crée mon site de coach');
    open();
    expect(component.text).toBe('Crée mon site de coach');
    expect(api.draft()).toBe('');
  });

  it('opens the colors and the contact form prepared by Fenko', () => {
    const links = component.links({
      role: 'yomate', text: 'Prêt', photos: [], error: false, at: '2026-12-26T10:00:00Z',
      actions: ['BRANDING', 'CONTACT_FORM'],
    });
    expect(links).toEqual([
      { key: 'YOMATE.SEE_COLORS', path: ['/theme'] },
      { key: 'YOMATE.SEE_CONTACT_FORM', path: ['/grow/contact-form'] },
    ]);
  });

  it('shows a message prepared for a client and opens the conversation without sending it', () => {
    const turn = {
      role: 'yomate' as const, text: 'Voici', photos: [], error: false, at: '2026-12-26T10:00:00Z',
      actions: ['MESSAGE:client-1'],
      clientMessages: [{ clientId: 'client-1', clientName: 'Sami', text: 'Salut Sami !' }],
    };
    const [message] = component.clientMessages(turn);
    expect(message.text).toBe('Salut Sami !');
    api.open.set(true);
    component.openClientConversation(message);
    expect(api.open()).toBeFalse();
    expect(chat.openPanelWithClient).toHaveBeenCalledWith('client-1', 'Salut Sami !');
  });

  // ------------------------------------------------------------------ audit 2026-12-28

  it('sends the same message again with the same id after a network error, never twice the same id otherwise', fakeAsync(() => {
    open();
    api.start.and.returnValues(throwError(() => ({ status: 0 })), of(conversation()));
    component.text = 'Bonjour';
    component.send();
    tick();
    expect(component.text).toBe('Bonjour');
    component.send();
    tick();
    const first = api.start.calls.argsFor(0)[4];
    expect(first).toMatch(/^site-[A-Za-z0-9]{8,}/);
    expect(api.start.calls.argsFor(1)[4]).toBe(first);

    api.send.and.returnValue(of(conversation()));
    component.text = 'Autre chose';
    component.send();
    tick();
    expect(api.send.calls.mostRecent().args[5]).not.toBe(first);
    flush();
  }));

  it('asks before deleting a conversation, in the common delete window', () => {
    open();
    api.delete.and.returnValue(of(undefined));
    component.history = [{ id: 'c1', title: 'Mon site', updatedAt: '2026-12-25T10:00:00Z' }];
    component.deleteConversation(component.history[0], new Event('click'));
    fixture.detectChanges();
    expect(api.delete).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('app-delete-dialog')).not.toBeNull();

    component.confirmDelete();
    expect(api.delete).toHaveBeenCalledWith('c1');
    expect(component.history).toEqual([]);
    expect(component.toDelete).toBeNull();
  });

  it('keeps the delete window open with a message when the conversation could not be deleted', () => {
    open();
    api.delete.and.returnValue(throwError(() => ({ status: 500 })));
    component.history = [{ id: 'c1', title: 'Mon site', updatedAt: '2026-12-25T10:00:00Z' }];
    component.deleteConversation(component.history[0], new Event('click'));
    component.confirmDelete();
    expect(component.toDelete).not.toBeNull();
    expect(component.deleteError).toBe('YOMATE.ERROR_GENERIC');
  });

  it('says to start a new conversation when it became too long for Fenko', () => {
    open();
    component.conversation = conversation({ full: true, turns: [
      { role: 'coach', text: 'Analyse', photos: [], actions: [], error: false, at: '2026-12-25T10:00:00Z' },
      { role: 'yomate', text: null, photos: [], actions: [], error: true, errorKind: 'FULL', at: '2026-12-25T10:00:01Z' },
    ] });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('YOMATE.ANSWER_TOO_LONG');
    expect(component.canSend).toBeFalse();
  });

  it('reports an answer of Fenko once, with what is wrong', () => {
    open();
    const answered = conversation({ turns: [
      { role: 'coach', text: 'Un régime', photos: [], actions: [], error: false, at: '2026-12-25T10:00:00Z' },
      { role: 'yomate', text: 'Mangez 500 kcal', photos: [], actions: [], error: false, at: '2026-12-25T10:00:01Z' },
    ] });
    component.conversation = answered;
    fixture.detectChanges();
    const link: HTMLButtonElement = fixture.nativeElement.querySelector('.ym-report-link');
    expect(link).not.toBeNull();
    link.click();
    fixture.detectChanges();
    component.reportReason = ' Dangereux ';
    const reported = { ...answered, turns: [answered.turns[0], { ...answered.turns[1], reported: true }] };
    api.report.and.returnValue(of(reported));
    component.sendReport();
    fixture.detectChanges();
    expect(api.report).toHaveBeenCalledWith('c1', 1, 'Dangereux');
    expect(fixture.nativeElement.querySelector('.ym-report-link')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('YOMATE.REPORTED');
  });
});
