import { ClientThemeService } from 'app/core/service/client-theme.service';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ToastrModule } from 'ngx-toastr';
import { of } from 'rxjs';
import { ChatService } from 'app/service/chat.service';
import { ChatUnreadService } from 'app/service/chat-unread.service';
import { ClientsComponent } from 'app/template/clients.component';
import { AuthService } from 'app/config/auth.service';

import { ProfilClientComponent } from './profil-client.component';

/** « Voir comme mon client » from the list of clients (2026-12-15): one click, the profile opens on the client's view. */
describe('Voir comme mon client, depuis la liste', () => {
  const base = [TranslateModule.forRoot(), FeatherModule.pick(allIcons), ToastrModule.forRoot()];
  const providers = [
    provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(),
    { provide: ChatService, useValue: jasmine.createSpyObj('ChatService', ['openPanelWithClient']) },
    // The unread messages of the badge on « Envoyer un message » (2026-12-29): none here.
    { provide: ChatUnreadService, useValue: { unreadCounts$: of(new Map<string, number>()) } },
  ];

  afterEach(() => {
    TestBed.inject(HttpTestingController).match(() => true);
    document.body.classList.remove('client-preview-open');
  });

  it('the eye of a row opens that profile with ?apercu=1, without opening the row twice', async () => {
    const auth = jasmine.createSpyObj('AuthService', { extractUserId: Promise.resolve('coach1'), getUserRoles: [] });
    await TestBed.configureTestingModule({
      imports: [ClientsComponent, ...base],
      providers: [...providers, provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ClientsComponent);
    const c: any = fixture.componentInstance;
    fixture.detectChanges();
    c.clients = [{ id: 'c1', firstName: 'Sara', lastName: 'Ben Ali', status: 'ACTIVE' }];
    c.loading = false;
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    const byUrl = spyOn(router, 'navigateByUrl').and.resolveTo(true);
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.client-row .client-preview-btn')!.click();

    expect(navigate).toHaveBeenCalledOnceWith(['/clients/profil-client', 'c1'], jasmine.objectContaining({ queryParams: { apercu: 1 } }));
    expect(byUrl).not.toHaveBeenCalled();
  });

  it('the profile opened with ?apercu=1 shows the client view, then takes it out of the address', async () => {
    const route = {
      paramMap: of(convertToParamMap({ id: 'c1' })), queryParams: of({ apercu: '1' }), queryParamMap: of(convertToParamMap({ apercu: '1' })),
      snapshot: { paramMap: convertToParamMap({ id: 'c1' }), queryParamMap: convertToParamMap({ apercu: '1' }), queryParams: { apercu: '1' } },
    };
    await TestBed.configureTestingModule({
      imports: [ProfilClientComponent, ...base],
      providers: [...providers, provideRouter([]), { provide: ActivatedRoute, useValue: route }],
    }).compileComponents();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(ProfilClientComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.clientPreviewOpen).toBeTrue();
    expect(navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { apercu: null }, replaceUrl: true }));
  });

  it('reads the coach\'s colors again at each opening of the preview (2026-12-27)', async () => {
    const route = {
      paramMap: of(convertToParamMap({ id: 'c1' })), queryParams: of({}), queryParamMap: of(convertToParamMap({})),
      snapshot: { paramMap: convertToParamMap({ id: 'c1' }), queryParamMap: convertToParamMap({}), queryParams: {} },
    };
    await TestBed.configureTestingModule({
      imports: [ProfilClientComponent, ...base],
      providers: [...providers, provideRouter([]), { provide: ActivatedRoute, useValue: route }],
    }).compileComponents();
    const refresh = spyOn(TestBed.inject(ClientThemeService), 'refresh');
    const fixture = TestBed.createComponent(ProfilClientComponent);
    fixture.componentInstance.openClientPreview();
    fixture.componentInstance.closeClientPreview();
    fixture.componentInstance.openClientPreview();
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
