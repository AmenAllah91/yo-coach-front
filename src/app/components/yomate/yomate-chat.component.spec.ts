import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { DefaultUrlSerializer, NavigationEnd, Router, UrlTree } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { DocumentService } from 'app/service/document.service';
import { ChatService } from 'app/service/chat.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { YoMateConversation, YoMatePack, YoMateService, YoMateStatus, YoMateTurn } from 'app/service/yomate.service';
import { YoMateChatComponent, cardOf, groupHistory } from './yomate-chat.component';

describe('YoMateChatComponent', () => {
  let fixture: ComponentFixture<YoMateChatComponent>;
  let component: YoMateChatComponent;
  let api: jasmine.SpyObj<YoMateService>;
  let router: jasmine.SpyObj<Router>;
  let routerEvents: Subject<unknown>;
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
      ['status', 'list', 'get', 'start', 'send', 'delete', 'openChat', 'packs', 'buyPack', 'syncPacks', 'agree', 'report',
        'confirm', 'profile', 'saveProfile', 'warmUp', 'takeWarmList']);
    (api as any).place = signal(null);
    (api as any).lastStatus = signal(null);
    (api as any).listWanted = true;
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
    routerEvents = new Subject<unknown>();
    router = jasmine.createSpyObj<Router>('Router', ['navigate', 'createUrlTree', 'serializeUrl', 'parseUrl', 'navigateByUrl'],
      { events: routerEvents as any, url: '/coach-dashboard' });
    router.serializeUrl.and.returnValue('/workout/program-library');
    router.parseUrl.and.callFake((url: string) => new DefaultUrlSerializer().parse(url));
    router.navigateByUrl.and.resolveTo(true);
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

  /** 2026-12-30: the page reached from a link of ChatGPT / Claude (fenko_link). */
  function arriveBy(url: string): void {
    (Object.getOwnPropertyDescriptor(router, 'url')!.get as jasmine.Spy).and.returnValue(url);
    routerEvents.next(new NavigationEnd(1, url, url));
  }

  it('opens Fenko with the request of a ChatGPT / Claude link, once, and takes it out of the address (2026-12-30)', () => {
    arriveBy('/theme?fenko=Choisis%20mes%20couleurs%20%26%20mon%20logo&tab=2');
    expect(api.openChat).toHaveBeenCalledOnceWith('Choisis mes couleurs & mon logo');
    const [tree, extras] = router.navigateByUrl.calls.mostRecent().args;
    expect(new DefaultUrlSerializer().serialize(tree as UrlTree)).toBe('/theme?tab=2');
    expect(extras).toEqual({ replaceUrl: true });
    arriveBy('/theme?fenko=Choisis%20mes%20couleurs%20%26%20mon%20logo&tab=2');
    expect(api.openChat).toHaveBeenCalledTimes(1);
  });

  it('cuts a too long request of a link and opens nothing for an empty one (2026-12-30)', () => {
    arriveBy('/websites/create?fenko=' + 'a'.repeat(500));
    expect(api.openChat).toHaveBeenCalledOnceWith('a'.repeat(400));
    api.openChat.calls.reset();
    arriveBy('/grow/contact-form?fenko=%20%20');
    expect(api.openChat).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalled();
  });

  it('puts the request of a link in the box when Fenko is already open (2026-12-30)', () => {
    open();
    arriveBy('/coach-dashboard?fenko=Qui%20relancer%20%3F');
    expect(api.openChat).not.toHaveBeenCalled();
    expect(component.text).toBe('Qui relancer ?');
  });

  it('opens the chat (from the round of the top bar) with the conversations left', () => {
    expect(fixture.nativeElement.querySelector('.ym-launcher')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ym-panel')).toBeNull();
    open();
    expect(api.status).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.ym-panel')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-count')).toBeTruthy();
    // 2026-12-30 (« par défaut comme pour ChatGPT vide »): one question, « Tarifs » and the guides, no idea yet
    expect(fixture.nativeElement.querySelector('.ym-hello').textContent).toContain('YOMATE.WELCOME_ASK');
    expect(fixture.nativeElement.querySelectorAll('.ym-idea').length).toBe(0);
    expect(fixture.nativeElement.querySelector('.ym-prices-open')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-guides')).toBeTruthy();
  });

  it('asks the coach to accept once before anything is sent to the AI provider (audit 2026-12-28)', () => {
    api.status.and.returnValue(of(status({ agreed: false })));
    api.agree.and.returnValue(of(status({ agreed: true })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-agreement')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-compose')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.ym-idea').length).toBe(0);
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
    const texts = component.groups.flatMap((g) => g.items.map((i) => i.text));
    expect(texts).not.toContain('YOMATE.SUGGEST_POSTER');
    expect(texts.length).toBe(11);
    expect(component.priceList.map((p) => p.label)).not.toContain('YOMATE.PRICE_POSTER');
  });

  it('suggests a poster and gives its price when posters are back on the server', () => {
    api.status.and.returnValue(of(status({ prices: { MESSAGE: 1, WEBSITE_CREATE: 10, WEBSITE_CHANGE: 5, POSTER: 5 } })));
    open();
    expect(component.postersOn).toBeTrue();
    expect(component.groups.find((g) => g.key === 'brand')!.items.map((i) => i.text)).toContain('YOMATE.SUGGEST_POSTER');
    expect(component.groups).toBe(component.groups); // the same list each time: no endless redraw
    expect(component.priceList.map((p) => p.label)).toContain('YOMATE.PRICE_POSTER');
  });

  it('sends a PDF and an Excel file for Fenko to read, and counts a credit for each (2026-12-27)', async () => {
    api.status.and.returnValue(of(status({ prices: { MESSAGE: 2, WEBSITE_CREATE: 48, WEBSITE_CHANGE: 16, FILE: 5 } })));
    open();
    expect(component.priceList.map((p) => p.label)).toContain('YOMATE.PRICE_FILE');
    (fixture.nativeElement.querySelector('.ym-prices-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-prices-group[data-group="programs"] .ym-idea-price')).toBeTruthy();
    expect(component.groups.find((g) => g.key === 'programs')!.items.find((i) => i.kind === 'file')!.price).toBe('5+');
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
    open(); // 2026-12-30: then the conversation, as if the coach had just opened it
    component.conversation = conversation({
      turns: [{ role: 'coach', text: 'Crée-le', photos: [], files: [{ id: 'file1', name: 'programme.pdf', kind: 'PDF' }],
        actions: [], error: false, at: new Date().toISOString() }],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-file .ym-file-name').textContent).toContain('programme.pdf');
  });

  it('shows the pages of a PDF, paid by 10 pages (2026-12-27)', () => {
    open(); // 2026-12-30: then the conversation, as if the coach had just opened it
    component.conversation = conversation({
      turns: [{ role: 'coach', text: 'Lis-le', photos: [], files: [{ id: 'file1', name: 'livre.pdf', kind: 'PDF', pages: 23 }],
        actions: [], error: false, at: new Date().toISOString() }],
    });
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
    open(); // 2026-12-30: then the conversation, as if the coach had just opened it
    component.conversation = conversation({
      turns: [{ role: 'coach', text: 'Fais mon site', photos: [], actions: [], error: false, at: new Date().toISOString() },
        { role: 'yomate', text: null, photos: [], actions: [], error: true, errorKind: 'INTERRUPTED', at: new Date().toISOString() } as any],
    });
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
    expect(api.start).toHaveBeenCalledWith('Fais mon site', [], undefined, [], jasmine.any(String), null);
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

  it('opens on an empty chat, even just after a conversation: it stays in the history (2026-12-30)', () => {
    api.list.and.returnValue(of([
      { id: 'old', title: 'Vieux', updatedAt: '2020-01-01T00:00:00Z' },
      { id: 'c1', title: 'Mon site', updatedAt: new Date().toISOString() },
    ]));
    api.get.and.returnValue(of(conversation()));
    open();
    expect(api.get).toHaveBeenCalledOnceWith('c1'); // is Fenko still writing its answer?
    expect(component.conversation).toBeNull();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-hello')).toBeTruthy();
  });

  it('opens again the last conversation while Fenko still writes its answer (2026-12-30)', () => {
    api.list.and.returnValue(of([{ id: 'c1', title: 'Mon site', updatedAt: new Date().toISOString() }]));
    api.get.and.returnValue(of(conversation({ pending: true })));
    open();
    expect(component.conversation?.id).toBe('c1');
  });

  it('reads nothing back when the last conversation is older than Fenko\'s longest answer', () => {
    api.list.and.returnValue(of([{ id: 'old', title: 'Vieux', updatedAt: new Date(Date.now() - 12 * 60 * 1000).toISOString() }]));
    open();
    expect(api.get).not.toHaveBeenCalled();
    expect(component.conversation).toBeNull();
  });

  it('keeps the conversation of this visit when Fenko opens again, unless it is quiet for 30 minutes (2026-12-30)', () => {
    open();
    component.conversation = conversation({ updatedAt: new Date(Date.now() - 5 * 60 * 1000).toISOString() });
    api.open.set(false);
    fixture.detectChanges();
    open();
    expect(component.conversation?.id).toBe('c1');
    component.conversation = conversation({ updatedAt: new Date(Date.now() - 31 * 60 * 1000).toISOString() });
    api.open.set(false);
    fixture.detectChanges();
    open();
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
    component.openConversation({ id: 'c1', title: 'Mon site', updatedAt: new Date().toISOString() });
    fixture.detectChanges();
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
    expect(api.send).toHaveBeenCalledWith('c1', 'Plus de bleu', [], undefined, [], jasmine.any(String), null);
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
    // 2026-12-29: the ideas stay visible, quieter, and open the packs (2026-12-30: under « Tarifs »)
    (fixture.nativeElement.querySelector('.ym-prices-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-ideas--off')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('textarea').getAttribute('placeholder')).toBe('YOMATE.PLACEHOLDER_NO_CREDITS');
  });

  it('welcomes a new coach who never had a credit, without saying the credits are all used (2026-12-28)', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 0, total: 0, resetAt: null, firstTime: true })));
    open();
    expect(component.firstTime).toBeTrue();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('YOMATE.FIRST_TIME');
    expect(text).not.toContain('YOMATE.NO_CREDITS');
    expect(fixture.nativeElement.querySelector('.ym-credits--empty')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ym-start .ym-primary')).toBeTruthy(); // « Acheter des crédits »
    expect(fixture.nativeElement.querySelector('textarea').getAttribute('placeholder')).toBe('YOMATE.PLACEHOLDER_FIRST_TIME');
    (fixture.nativeElement.querySelector('.ym-prices-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('YOMATE.PRICES_TEXT_NO_CREDITS');
    (fixture.nativeElement.querySelector('.ym-idea') as HTMLButtonElement).click(); // a line of « Tarifs » opens the packs
    expect(api.showPacks()).toBeTrue();
  });

  it('shows a new coach an empty chat too, without examples, and the packs (2026-12-30)', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 0, total: 0, resetAt: null, firstTime: true,
      prices: { MESSAGE: 2, WEBSITE_CREATE: 48, PROGRAM: 36 } })));
    open();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.ym-examples')).toBeNull();
    expect(el.querySelector('.ym-turn')).toBeNull();
    expect(el.querySelectorAll('.ym-idea').length).toBe(0);
    (el.querySelector('.ym-start-credits .ym-primary') as HTMLButtonElement).click();
    expect(api.showPacks()).toBeTrue();
  });

  it('reminds under « Tarifs » that « Mon site en 5 minutes » is free (C4, 2026-12-29)', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 0, total: 0, resetAt: null, firstTime: true })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-example-free')).toBeNull();
    (fixture.nativeElement.querySelector('.ym-prices-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    const free: HTMLElement = fixture.nativeElement.querySelector('.ym-example-free');
    expect(free.textContent).toContain('YOMATE.FREE_SITE');
    (free.querySelector('.ym-link') as HTMLButtonElement).click();
    expect(router.navigate).toHaveBeenCalledWith(['/websites/create'], { queryParams: { assistant: 'start' } });
    expect(api.open()).toBeFalse();
  });

  it('shows no examples to a coach who already had credits', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 0, total: 0, resetAt: null })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-examples')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('YOMATE.NO_CREDITS');
  });

  it('offers no plan when no credit is left: no plan gives Fenko credits (2026-12-27)', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 0, total: 0, resetAt: null })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-start .ym-action')).toBeNull();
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

  it('says how many credits are owed after a pack was refunded once used (2026-12-30)', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 0, total: 0, resetAt: null, owed: 80 })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-owed').textContent).toContain('YOMATE.CREDITS_OWED');
  });

  it('says nothing is owed when nothing is', () => {
    api.status.and.returnValue(of(status({ monthlyLimit: 0, monthlyLeft: 0, bought: 120, total: 120, resetAt: null })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-owed')).toBeNull();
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

  /** A paste into the box (the browser then keeps what fits: done by hand in the tests). */
  function paste(text: string, box: HTMLTextAreaElement): void {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    const event = new ClipboardEvent('paste', { clipboardData: data });
    Object.defineProperty(event, 'target', { value: box });
    component.onPaste(event);
  }

  it('stops the box at 2,000 characters, as the server, and shows the count from 1,600 (2026-12-28)', () => {
    open();
    const box: HTMLTextAreaElement = fixture.nativeElement.querySelector('.ym-compose textarea');
    expect(box.getAttribute('maxlength')).toBe('2000');
    component.text = 'a'.repeat(1599);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-length')).toBeNull();
    component.text = 'a'.repeat(1850);
    fixture.detectChanges();
    const length = fixture.nativeElement.querySelector('.ym-length');
    expect(length.textContent).toMatch(/1.?850 \/ 2.?000/);
    expect(length.classList).not.toContain('ym-length--full');
    component.text = 'a'.repeat(2000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-length').classList).toContain('ym-length--full');
  });

  it('says a long paste was cut and how to send a longer text, then forgets it (2026-12-28)', () => {
    open();
    const box: HTMLTextAreaElement = fixture.nativeElement.querySelector('.ym-compose textarea');
    component.text = 'Bonjour ';
    box.value = component.text;
    box.setSelectionRange(8, 8);
    paste('x'.repeat(2100), box);
    expect(component.textCut).toBeTrue();
    component.text = ('Bonjour ' + 'x'.repeat(2100)).slice(0, 2000); // what the browser keeps
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-length-cut').textContent).toContain('YOMATE.TEXT_CUT');
    component.onTextChange(component.text); // what the box kept
    expect(component.textCut).toBeTrue();
    component.onTextChange(component.text.slice(0, 1990));
    expect(component.textCut).toBeFalse();
  });

  it('does not speak of a cut when the paste fits, even replacing a selection (2026-12-28)', () => {
    open();
    const box: HTMLTextAreaElement = fixture.nativeElement.querySelector('.ym-compose textarea');
    component.text = 'y'.repeat(1500);
    fixture.detectChanges();
    box.value = component.text;
    box.setSelectionRange(0, 1000);
    paste('z'.repeat(1400), box); // 1,500 - 1,000 + 1,400 = 1,900
    expect(component.textCut).toBeFalse();
    box.setSelectionRange(1500, 1500);
    paste('z'.repeat(501), box); // 2,001
    expect(component.textCut).toBeTrue();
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

  it('says a long conversation expired after a long pause, with « Nouvelle conversation » (2026-12-30)', () => {
    open();
    component.conversation = conversation({ full: true, expired: true, turns: [
      { role: 'coach', text: 'Bonjour', photos: [], actions: [], error: false, at: '2026-12-25T10:00:00Z' },
    ] });
    fixture.detectChanges();
    const closed = fixture.nativeElement.querySelector('.ym-full').textContent;
    expect(closed).toContain('YOMATE.EXPIRED');
    expect(closed).not.toContain('YOMATE.FULL');
    expect(closed).toContain('YOMATE.NEW');
    expect(component.canSend).toBeFalse();
  });

  it('closes the conversation when the server says it expired while the coach was writing', () => {
    open();
    component.conversation = conversation({ turns: [] });
    const text = (component as any).messageOf({ status: 409, error: { code: 'YOMATE_CONVERSATION_EXPIRED' } });
    expect(text).toBe('YOMATE.EXPIRED');
    expect(component.conversation?.expired).toBeTrue();
    expect(component.conversation?.full).toBeTrue();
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

  // ------------------------------------------------------------------ 2026-12-29 (lot rapide)

  it('« Tarifs » shows what Fenko makes, each with its price, and puts a line in the box without sending it (2026-12-30)', fakeAsync(() => {
    api.status.and.returnValue(of(status({ prices: { MESSAGE: 2, PROGRAM: 36, CHECK_IN: 10, FILE: 5, WEBSITE_CREATE: 48,
      WEBSITE_CHANGE: 32, BRANDING: 45, CONTACT_FORM: 45 } })));
    open();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.ym-prices')).toBeNull();
    (el.querySelector('.ym-prices-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    const groups = Array.from(el.querySelectorAll('.ym-prices-group[data-group]')) as HTMLElement[];
    expect(groups.map((g) => g.getAttribute('data-group'))).toEqual(['clients', 'programs', 'brand']);
    expect(groups[0].textContent).toContain('YOMATE.ITEM_URGENT');
    expect(groups[0].querySelectorAll('.ym-idea-price').length).toBe(3); // a message each
    expect(groups[2].textContent).toContain('YOMATE.ITEM_BRANDING');
    expect(groups[2].textContent).toContain('YOMATE.ITEM_CONTACT_FORM');
    expect(groups[2].querySelectorAll('.ym-idea-price').length).toBe(3); // « 48 crédits »… in words (no price sent for a part)
    expect(component.otherPrices.map((p) => p.label)).toEqual(['YOMATE.PRICE_WEBSITE_CHANGE']);
    expect(el.querySelectorAll('.ym-price-list li').length).toBe(1);
    expect(el.textContent).toContain('YOMATE.MESSAGE_PRICE');
    (groups[1].querySelector('.ym-idea') as HTMLButtonElement).click();
    tick();
    expect(component.text).toBe('YOMATE.SUGGEST_WORKOUT_ANY');
    expect(api.start).not.toHaveBeenCalled();
    expect(api.send).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(el.querySelector('.ym-prices')).toBeNull(); // back to the chat, the request in the box
    expect(el.querySelector('.ym-hello')).toBeTruthy();
    // « Retour » too
    (el.querySelector('.ym-prices-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('.ym-prices .ym-packs-head .ym-link') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.ym-prices')).toBeNull();
    flush();
  }));

  it('opens Fenko again on the empty chat, « Tarifs » closed (2026-12-30)', () => {
    open();
    component.showPrices = true;
    api.open.set(false);
    fixture.detectChanges();
    TestBed.flushEffects?.();
    open();
    expect(component.showPrices).toBeFalse();
  });

  it('opens the free guides from their own card, even without credits, and puts nothing in the box', fakeAsync(() => {
    api.status.and.returnValue(of(status({ monthlyLeft: 0, bought: 0, total: 0 })));
    open();
    const opened = spyOn(component.showMe, 'openPanel').and.returnValue(Promise.resolve());
    const free = fixture.nativeElement.querySelector('.ym-guides') as HTMLButtonElement;
    expect(free.textContent).toContain('SHOW_ME.MENU_ITEM');
    expect(free.textContent).toContain('YOMATE.GUIDES_FREE');
    expect(free.closest('.ym-ideas--off')).toBeNull(); // never greyed
    free.click();
    tick();
    expect(opened).toHaveBeenCalled();
    expect(component.text).toBe('');
    expect(component.noCredits).toBeTrue();
    expect((api as any).showPacks()).toBeFalse(); // free: the packs do not open
    flush();
  }));

  it('opens the file picker for « Recopier un PDF ou un Excel »', fakeAsync(() => {
    open();
    const pick = spyOn(component, 'pickPhotos');
    const file = component.groups.find((g) => g.key === 'programs')!.items.find((i) => i.kind === 'file')!;
    component.useItem(file);
    tick();
    expect(pick).toHaveBeenCalled();
    expect(component.text).toBe('YOMATE.SUGGEST_FILE');
    flush();
  }));

  it('shows the short answers of Fenko under its last answer and sends the one clicked', fakeAsync(() => {
    open();
    component.conversation = conversation({ turns: [
      { role: 'coach', text: 'Urgent ?', photos: [], actions: [], error: false, at: '2026-12-29T09:00:00Z' },
      { role: 'yomate', text: 'Sami ne fait plus rien. Je prépare un message ?', photos: [], actions: [], error: false,
        credits: 2, replies: ['Oui, prépare-le', 'Non merci'], at: '2026-12-29T09:00:10Z' },
    ] });
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('.ym-reply');
    expect(buttons.length).toBe(2);
    component.text = 'Autre chose';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.ym-reply').length).toBe(0); // the coach writes: they go
    component.text = '';
    fixture.detectChanges();
    api.send.and.returnValue(of(conversation({ pending: true })));
    (fixture.nativeElement.querySelector('.ym-reply') as HTMLButtonElement).click();
    tick();
    expect(api.send).toHaveBeenCalledWith('c1', 'Oui, prépare-le', [], undefined, [], jasmine.stringMatching(/^site-/), null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.ym-reply').length).toBe(0); // gone while Fenko writes
    component.newConversation(false);
    flush();
  }));

  it('shows no short answer under an older answer, an error or a coach message', () => {
    open();
    component.conversation = conversation({ turns: [
      { role: 'yomate', text: 'Avant', photos: [], actions: [], error: false, replies: ['Oui'], at: '' },
      { role: 'coach', text: 'Bonjour', photos: [], actions: [], error: false, at: '' },
    ] });
    expect(component.replies).toEqual([]);
    component.conversation = conversation({ turns: [
      { role: 'yomate', text: null, photos: [], actions: [], error: true, replies: ['Oui'], at: '' },
    ] });
    expect(component.replies).toEqual([]);
  });

  it('shows what Fenko is doing while it writes, done steps checked, an unknown one left out', () => {
    open();
    component.conversation = conversation({ pending: true, steps: ['CLIENTS', 'SOMETHING_NEW', 'PROGRAM'] });
    fixture.detectChanges();
    const steps = Array.from(fixture.nativeElement.querySelectorAll('.ym-step')) as HTMLElement[];
    expect(steps.length).toBe(2);
    expect(steps[0].textContent).toContain('YOMATE.STEP_CLIENTS');
    expect(steps[0].querySelector('svg')).toBeTruthy();
    expect(steps[1].classList).toContain('ym-step--now');
    expect(steps[1].querySelector('.ym-dots')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-typing')).toBeNull();
    component.conversation = conversation({ pending: true });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-typing')).toBeTruthy(); // no step yet: « Fenko écrit… »
    component.newConversation(false);
  });

  it('says « 1 crédit utilisé » and « 38 crédits utilisés »', () => {
    expect(component.costKey(1)).toBe('YOMATE.COST_ONE');
    expect(component.costKey(38)).toBe('YOMATE.COST');
  });
  // ------------------------------------------------------------------ lot 2 (2026-12-29)

  const answer = (over: Partial<YoMateTurn> = {}): YoMateTurn =>
    ({ role: 'yomate', text: 'Prêt', photos: [], actions: [], error: false, at: '2026-12-29T10:01:00Z', ...over });

  it('sends the page the chat was opened from with the next message, shows it, then forgets it (lot 2)', fakeAsync(() => {
    open();
    (api as any).place.set({ kind: 'CLIENT', id: 'client-1', label: 'Sami' });
    fixture.detectChanges();
    const chip: HTMLElement = fixture.nativeElement.querySelector('.ym-place-chip');
    expect(chip.textContent).toContain('YOMATE.PLACE_CLIENT');
    api.start.and.returnValue(of(conversation()));
    component.text = 'Fais son bilan';
    component.send();
    tick();
    expect(api.start).toHaveBeenCalledWith('Fais son bilan', [], undefined, [], jasmine.any(String),
      { kind: 'CLIENT', id: 'client-1', label: 'Sami' });
    expect((api as any).place()).toBeNull();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-place-chip')).toBeNull();

    flush();
  }));

  it('the coach can take the page away before sending (lot 2)', () => {
    open();
    (api as any).place.set({ kind: 'PROGRAM', id: 'p1', label: null });
    fixture.detectChanges();
    expect(component.placeText('PROGRAM', null)).toBe('YOMATE.PLACE_THIS_PROGRAM');
    fixture.nativeElement.querySelector('.ym-place-chip button').click();
    expect((api as any).place()).toBeNull();
  });

  it('shows what Fenko made as cards, with « Ouvrir », and no second button for it (lot 2)', () => {
    open();
    const turn = answer({
      actions: ['WORKOUT:p1', 'DASHBOARD'],
      results: [{ kind: 'WORKOUT', id: 'p1', name: 'Full Body', weeks: 8, daysPerWeek: 3, exercises: 1 } as any],
    });
    component.conversation = conversation({ turns: [...conversation().turns, turn] });
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('.ym-card');
    expect(card.textContent).toContain('Full Body');
    expect(card.textContent).toContain('YOMATE.RESULT_WORKOUT');
    expect(component.cards(turn)[0].facts.map((f) => f.key)).toEqual(['YOMATE.FACT_WEEKS', 'YOMATE.FACT_DAYS', 'YOMATE.FACT_EXERCISES_ONE']);
    expect(component.links(turn).map((l) => l.path)).toEqual([['/coach-dashboard']]);
    (card.querySelector('.ym-card-open') as HTMLButtonElement).click();
    expect(router.navigate).toHaveBeenCalledWith(['/workout/edit-workout', 'p1']);
  });

  it('the website card takes the place of « Voir mon site » and shows its colors (lot 2)', () => {
    open();
    const turn = answer({
      actions: ['WEBSITE'],
      results: [{ kind: 'WEBSITE', name: 'Coach Sami', subtitle: 'Plus fort chaque semaine', colors: ['#112233', '#ff6600', 'red'] } as any],
    });
    component.conversation = conversation({ turns: [...conversation().turns, turn] });
    fixture.detectChanges();
    expect(component.websiteButton(turn)).toBeFalse();
    expect(fixture.nativeElement.querySelector('.ym-card-site-title').textContent).toContain('Coach Sami');
    expect(component.cards(turn)[0].colors).toEqual(['#112233', '#ff6600']); // only real colors
    fixture.nativeElement.querySelector('.ym-card-open').click();
    expect(router.navigate).toHaveBeenCalledWith(['/websites/create']);
    // an older answer, without cards, keeps its button
    expect(component.websiteButton(answer({ actions: ['WEBSITE'] }))).toBeTrue();
  });

  it('says « 1 semaine », the form of an application, and the calories rounded (lot 2)', () => {
    expect(cardOf({ kind: 'MEAL_PLAN', weeks: 1, kcal: 1847 } as any).facts).toEqual([
      { key: 'YOMATE.FACT_WEEKS_ONE', count: 1 }, { key: 'YOMATE.FACT_KCAL', count: 1850 },
    ]);
    expect(cardOf({ kind: 'CONTACT_FORM', form: 'APPLICATION', questions: 6 } as any).kind).toBe('YOMATE.RESULT_APPLICATION');
  });

  it('shows the price before a big job; « Créer » makes it, « Changer ma demande » only puts the coach in the box (lot 2)', fakeAsync(() => {
    open();
    const proposal = { job: 'WEBSITE', what: 'Votre site de coach', credits: 48 };
    component.conversation = conversation({ turns: [...conversation().turns, answer({ text: 'Voici le prix.', proposal })] });
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('.ym-proposal');
    expect(card.textContent).toContain('Votre site de coach');
    expect(card.textContent).toContain('YOMATE.CREDITS');
    const [change, create] = Array.from(card.querySelectorAll('button')) as HTMLButtonElement[];
    change.click();
    tick();
    expect(api.confirm).not.toHaveBeenCalled();
    api.confirm.and.returnValue(of(conversation({ pending: true })));
    api.get.and.returnValue(of(conversation()));
    create.click();
    tick();
    expect(api.confirm).toHaveBeenCalledWith('c1', undefined, jasmine.any(String));
    expect(api.send).not.toHaveBeenCalled();
    tick(2500);
    expect(api.get).toHaveBeenCalledWith('c1');

    flush();
  }));

  it('an older price card has no button any more (lot 2)', () => {
    open();
    const proposal = { job: 'PROGRAM', what: 'Programme 8 semaines', credits: 36 };
    component.conversation = conversation({
      turns: [...conversation().turns, answer({ proposal }), { role: 'coach', text: 'Non, plutôt 4 semaines', photos: [], actions: [], error: false, at: '' }],
    });
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('.ym-proposal');
    expect(card.classList).toContain('ym-proposal--past');
    expect(card.querySelectorAll('button').length).toBe(0);
  });

  it('ranks the conversations by today, this week and older (lot 2)', () => {
    const now = new Date(2026, 11, 29, 15, 0);
    const groups = groupHistory([
      { id: 'a', title: 'Ancien', updatedAt: new Date(2026, 10, 2).toISOString() },
      { id: 't', title: 'Ce matin', updatedAt: new Date(2026, 11, 29, 8, 0).toISOString() },
      { id: 'w', title: 'Lundi', updatedAt: new Date(2026, 11, 24, 9, 0).toISOString() },
    ] as any, now);
    expect(groups.map((g) => [g.key, g.items.map((i) => i.id)])).toEqual([
      ['YOMATE.HISTORY_TODAY', ['t']], ['YOMATE.HISTORY_WEEK', ['w']], ['YOMATE.HISTORY_OLDER', ['a']],
    ]);
  });

  it('searches the conversations once the coach stops typing (lot 2)', fakeAsync(() => {
    open();
    api.list.calls.reset();
    component.openHistory();
    expect(api.list).toHaveBeenCalledWith('');
    api.list.and.returnValue(of([{ id: 'c9', title: 'Bilan de Sami', updatedAt: new Date().toISOString(), topic: 'CLIENT' }] as any));
    component.onSearch('sa');
    component.onSearch('sami');
    tick(299);
    expect(api.list).not.toHaveBeenCalledWith('sami');
    tick(1);
    expect(api.list.calls.allArgs().filter((a) => a[0] !== '')).toEqual([['sami']]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-topic').getAttribute('data-topic')).toBe('CLIENT');
    expect(fixture.nativeElement.querySelector('.ym-history-group h4').textContent).toContain('YOMATE.HISTORY_TODAY');

    flush();
  }));

  it('« Ce que Fenko sait de vous »: read, changed and saved by the coach (lot 2)', () => {
    open();
    api.profile.and.returnValue(of({ specialty: 'Perte de poids', clients: null, place: 'Sousse', tone: null, equipment: null,
      offers: null, other: null, saved: false, updatedAt: null } as any));
    component.openProfile();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-profile-signup')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-compose')).toBeNull();
    component.setProfileValue('tone', 'Chaleureux');
    api.saveProfile.and.returnValue(of({ specialty: 'Perte de poids', place: 'Sousse', tone: 'Chaleureux', saved: true } as any));
    component.saveProfile();
    expect(api.saveProfile).toHaveBeenCalledWith({ specialty: 'Perte de poids', clients: null, place: 'Sousse', tone: 'Chaleureux',
      equipment: null, offers: null, other: null } as any);
    expect(component.profileSaved).toBeTrue();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-profile-signup')).toBeNull();
  });
  // ------------------------------------------------------------------ 2026-12-29 « Fenko est long à s'ouvrir »

  it('opens at once on the last status read, and reads it again behind', () => {
    (api as any).lastStatus.set(status({ total: 40 }));
    const fresh = new Subject<YoMateStatus>();
    api.status.and.returnValue(fresh);
    open();
    expect(fixture.nativeElement.querySelector('.ym-loading')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ym-hello')).toBeTruthy();
    expect(component.status?.total).toBe(40);
    fresh.next(status({ total: 12 }));
    fresh.complete();
    expect(component.status?.total).toBe(12);
  });

  it('shows Fenko waiting, never an empty window, while the first status is read', () => {
    const first = new Subject<YoMateStatus>();
    api.status.and.returnValue(first);
    open();
    expect(fixture.nativeElement.querySelector('.ym-loading')).toBeTruthy();
    first.next(status());
    first.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-loading')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ym-hello')).toBeTruthy();
  });

  it('uses the list asked when the mouse came over Fenko\'s round', () => {
    api.takeWarmList.and.returnValue(of([{ id: 'c1', title: 'Mon site', updatedAt: new Date().toISOString() }]));
    api.get.and.returnValue(of(conversation({ pending: true })));
    open();
    expect(api.list).not.toHaveBeenCalled();
    expect(component.conversation?.id).toBe('c1');
  });

  it('shows Fenko waiting instead of the welcome while the last conversation comes back', () => {
    api.list.and.returnValue(of([{ id: 'c1', title: 'Mon site', updatedAt: new Date().toISOString() }]));
    const last = new Subject<YoMateConversation>();
    api.get.and.returnValue(last);
    open();
    expect(fixture.nativeElement.querySelector('.ym-loading')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-start')).toBeNull();
    last.next(conversation({ pending: true }));
    last.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-loading')).toBeNull();
    expect(component.conversation?.id).toBe('c1');
  });

  it('never replaces what the coach started while the last conversation was read', () => {
    api.list.and.returnValue(of([{ id: 'c1', title: 'Mon site', updatedAt: new Date().toISOString() }]));
    const last = new Subject<YoMateConversation>();
    api.get.and.returnValue(last);
    open();
    component.newConversation(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-start')).toBeTruthy();
    last.next(conversation());
    last.complete();
    expect(component.conversation).toBeNull();
  });

  it('opens Fenko at once on « Accepter »; nothing is sent before the server keeps the « oui »', () => {
    api.status.and.returnValue(of(status({ agreed: false })));
    const kept = new Subject<YoMateStatus>();
    api.agree.and.returnValue(kept);
    open();
    fixture.nativeElement.querySelector('.ym-agreement .ym-primary').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-agreement')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ym-compose')).toBeTruthy();
    component.text = 'Bonjour';
    expect(component.canSend).toBeFalse();
    kept.next(status({ agreed: true }));
    kept.complete();
    expect(component.canSend).toBeTrue();
  });

  it('brings the agreement back with why when the « oui » could not be kept', () => {
    api.status.and.returnValue(of(status({ agreed: false })));
    api.agree.and.returnValue(throwError(() => ({ status: 500 })));
    open();
    fixture.nativeElement.querySelector('.ym-agreement .ym-primary').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-agreement')).toBeTruthy();
    expect(component.agreementError).toBe('YOMATE.ERROR_GENERIC');
  });

  it('keeps Fenko open when a status read before the « oui » arrives late', () => {
    const late = new Subject<YoMateStatus>();
    (api as any).lastStatus.set(status({ agreed: false }));
    api.status.and.returnValue(late);
    api.agree.and.returnValue(new Subject<YoMateStatus>());
    open();
    fixture.nativeElement.querySelector('.ym-agreement .ym-primary').click();
    late.next(status({ agreed: false }));
    late.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-agreement')).toBeNull();
  });

  it('asks the status before the first click, once the page is calm', fakeAsync(() => {
    const again = TestBed.createComponent(YoMateChatComponent);
    again.detectChanges();
    expect(api.warmUp).not.toHaveBeenCalled();
    tick(2000);
    expect(api.warmUp).toHaveBeenCalled();
    again.destroy();
  }));
  // ------------------------------------------------------------------ voice (2027-01-02)

  /** A microphone that records without a real one. */
  function fakeMicrophone(take: { blob: Blob; seconds: number } | null = { blob: new Blob([new Uint8Array(4000)], { type: 'audio/webm' }), seconds: 5 }) {
    const mic = jasmine.createSpyObj('FenkoVoiceRecorder', ['start', 'stop', 'cancel'], { elapsed: 3 });
    mic.start.and.resolveTo();
    mic.stop.and.resolveTo(take);
    (component as any).voiceRecorder = mic;
    (component as any).voiceHere = true;
    (api as any).hear = jasmine.createSpy('hear');
    return mic;
  }

  it('shows the microphone next to « Envoyer » only when the server writes voices down (2027-01-02)', () => {
    fakeMicrophone();
    api.status.and.returnValue(of(status({ agreed: true, voice: false })));
    open();
    expect(fixture.nativeElement.querySelector('.ym-mic')).toBeNull();

    component.status = status({ agreed: true, voice: true, voiceSeconds: 120 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-mic')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('textarea')).toBeTruthy(); // writing stays possible

    component.status = status({ agreed: true, voice: true, total: 0 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ym-mic')).toBeNull(); // no credit: no message to send either
  });

  it('puts what was said after the text of the box, to read before sending: nothing is sent to Fenko (2027-01-02)', async () => {
    const mic = fakeMicrophone();
    api.status.and.returnValue(of(status({ agreed: true, voice: true, voiceSeconds: 120 })));
    open();
    (api as any).hear.and.returnValue(of({ text: '  Nheb programme jdid, 3 séances fel jemaa ' }));
    component.text = 'Pour Sami :';

    await component.startVoice();
    fixture.detectChanges();
    expect(component.recording).toBeTrue();
    expect(fixture.nativeElement.querySelector('.ym-voice-bar')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-compose-row')).toBeNull();
    expect(component.canSend).toBeFalse();

    await component.finishVoice();
    fixture.detectChanges();
    expect((api as any).hear).toHaveBeenCalledOnceWith(jasmine.any(Blob), 5);
    expect(component.text).toBe('Pour Sami : Nheb programme jdid, 3 séances fel jemaa');
    expect(component.recording).toBeFalse();
    expect(component.hearing).toBeFalse();
    expect(api.start).not.toHaveBeenCalled();
    expect(api.send).not.toHaveBeenCalled();
    expect(mic.stop).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.ym-compose-row')).toBeTruthy();
  });

  it('« Annuler » throws the recording away and closing Fenko lets the microphone go (2027-01-02)', async () => {
    const mic = fakeMicrophone();
    api.status.and.returnValue(of(status({ agreed: true, voice: true })));
    open();
    await component.startVoice();
    component.cancelVoice();
    expect(mic.cancel).toHaveBeenCalledTimes(1);
    expect(component.recording).toBeFalse();
    expect((api as any).hear).not.toHaveBeenCalled();

    await component.startVoice();
    component.close();
    expect(mic.cancel).toHaveBeenCalledTimes(2);
  });

  it('tells the coach why the voice did not work: blocked microphone, nothing heard, limit of the day (2027-01-02)', async () => {
    const mic = fakeMicrophone();
    api.status.and.returnValue(of(status({ agreed: true, voice: true })));
    open();
    const { VoiceStartError } = await import('./yomate-voice');
    mic.start.and.rejectWith(new VoiceStartError('DENIED'));
    await component.startVoice();
    expect(component.error).toBe('YOMATE.VOICE_DENIED');
    expect(component.recording).toBeFalse();

    mic.start.and.resolveTo();
    (api as any).hear.and.returnValue(of({ text: '   ' }));
    await component.startVoice();
    await component.finishVoice();
    expect(component.error).toBe('YOMATE.VOICE_NOTHING');

    (api as any).hear.and.returnValue(throwError(() => ({ status: 429, error: { code: 'YOMATE_VOICE_DAY_LIMIT' } })));
    await component.startVoice();
    await component.finishVoice();
    expect(component.error).toBe('YOMATE.VOICE_DAY_LIMIT');

    mic.stop.and.resolveTo({ blob: new Blob([new Uint8Array(10)]), seconds: 0 });
    (api as any).hear.calls.reset();
    await component.startVoice();
    await component.finishVoice();
    expect(component.error).toBe('YOMATE.VOICE_SHORT');
    expect((api as any).hear).not.toHaveBeenCalled(); // too short: nothing goes to the server
  });
});
