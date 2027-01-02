import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { JoinComponent } from './join.component';
import { JoinRequestService } from '../../../service/join-request.service';
import { LanguageService } from 'app/service/language.service';
import { AuthService } from '@config/auth.service';

/** Audit client 2026-12-25: « /join/…?request=1 » sent a request to the coach without any click. */
describe('JoinComponent — a request needs a click', () => {
  let joinRequests: jasmine.SpyObj<JoinRequestService>;
  let router: jasmine.SpyObj<Router>;
  let signedIn: boolean;

  const create = (query: Record<string, string>) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [JoinComponent, TranslateModule.forRoot()],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ token: 'tok' }), queryParamMap: convertToParamMap(query) } } },
        { provide: JoinRequestService, useValue: joinRequests },
        { provide: Router, useValue: router },
        { provide: LanguageService, useValue: { getCurrentLanguage: () => 'en', setLanguage: () => undefined } },
        { provide: AuthService, useValue: { isLoggedIn: () => signedIn, getId: () => Promise.resolve('client-1'), login: () => Promise.resolve() } },
      ],
    });
    const fixture = TestBed.createComponent(JoinComponent);
    fixture.detectChanges();
    return fixture;
  };

  /** sendRequest() reads the account id first (a promise). */
  const settle = () => new Promise(resolve => setTimeout(resolve));

  beforeEach(() => {
    sessionStorage.removeItem('join-click:tok');
    sessionStorage.removeItem('join-message:tok');
    sessionStorage.removeItem('join-purchase:tok');
    joinRequests = jasmine.createSpyObj<JoinRequestService>('JoinRequestService', ['getPublicLink', 'request']);
    joinRequests.getPublicLink.and.returnValue(of({ coachName: 'Sarra', available: true, waitingList: false } as any));
    joinRequests.request.and.returnValue(of({} as any));
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
    signedIn = true;
  });

  afterEach(() => {
    sessionStorage.removeItem('join-click:tok');
    sessionStorage.removeItem('join-message:tok');
    sessionStorage.removeItem('join-purchase:tok');
  });

  it('a signed-in client opening a link with « request=1 » only sees the button', async () => {
    const fixture = create({ request: '1' });
    await settle();
    fixture.detectChanges();

    expect(joinRequests.request).not.toHaveBeenCalled();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button.inv-cta');
    expect(button).withContext('« Demander à rejoindre »').not.toBeNull();
  });

  it('the click made before signing up is sent on the way back, once', async () => {
    signedIn = false;
    const before = create({});
    await before.componentInstance.sendRequest();
    expect(router.navigate).toHaveBeenCalledWith(['/register'], { queryParams: { joinToken: 'tok' } });
    expect(joinRequests.request).not.toHaveBeenCalled();

    signedIn = true;
    create({ request: '1' });
    await settle();
    expect(joinRequests.request).toHaveBeenCalledTimes(1);

    // The same address opened again sends nothing more.
    create({ request: '1' });
    await settle();
    expect(joinRequests.request).toHaveBeenCalledTimes(1);
  });

  it('a click on the button sends the request', async () => {
    const fixture = create({});
    await fixture.componentInstance.sendRequest();

    expect(joinRequests.request).toHaveBeenCalledWith('tok', '', undefined, null);
  });

  it('2026-12-28: a purchase made before signing up goes with the request, even after the sign-up page', async () => {
    signedIn = false;
    const before = create({ purchase: 'payTok_1234567890abcdef' });
    before.detectChanges();
    expect((before.nativeElement as HTMLElement).textContent).toContain('JOIN.PAID_TITLE');
    await before.componentInstance.sendRequest();
    expect(joinRequests.request).not.toHaveBeenCalled();

    // Back from the sign-up page: the address no longer has ?purchase=, this tab kept it.
    signedIn = true;
    create({ request: '1' });
    await settle();
    expect(joinRequests.request).toHaveBeenCalledWith('tok', '', undefined, 'payTok_1234567890abcdef');
    expect(sessionStorage.getItem('join-purchase:tok')).toBeNull();
  });

  it('2026-12-28: a « purchase » that is not a payment link is ignored', async () => {
    const fixture = create({ purchase: '../../evil' });
    await fixture.componentInstance.sendRequest();

    expect(joinRequests.request).toHaveBeenCalledWith('tok', '', undefined, null);
  });
});
