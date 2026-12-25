import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { AuthService } from '@config/auth.service';
import { items as SIDEBAR_ITEMS } from '../../template/layout/sidebar/sidebar-items/side-bar-items';
import { clientPagesChildGuard, coachPageGuard, isClientOnly, isCoachPage } from './client-pages.guard';

/** 2026-12-25: a client could open the coach's and the administration's pages (empty, in error: the server refuses). */
describe('Coach and administration pages closed to a client', () => {
  let roles: string[];

  beforeEach(() => {
    roles = ['ROLE_CLIENT'];
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { extractRoles: async () => roles } }],
    });
  });

  const open = async (path: string) => {
    const route = { routeConfig: { path } } as unknown as ActivatedRouteSnapshot;
    const result = await TestBed.runInInjectionContext(() => clientPagesChildGuard(route, {} as RouterStateSnapshot));
    return result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result;
  };

  it('a client only is told apart from every account that holds another role', () => {
    expect(isClientOnly(['ROLE_CLIENT'])).toBeTrue();
    expect(isClientOnly(['ROLE_CLIENT', 'offline_access', 'uma_authorization'])).toBeTrue();
    for (const other of ['ROLE_COACH', 'ROLE_COACH_ASSISTANT', 'ROLE_ADMIN', 'ROLE_SUPER_ADMIN', 'ROLE_SUPPORT', 'ROLE_FINANCE']) {
      expect(isClientOnly(['ROLE_CLIENT', other])).withContext(other).toBeFalse();
      expect(isClientOnly([other])).withContext(other).toBeFalse();
    }
    expect(isClientOnly([])).toBeFalse();
  });

  it('sends a client from a coach or administration page to their own home', async () => {
    for (const path of ['clients', 'clients/profil-client/:id', 'coach-dashboard', 'calendar', 'workout/program-library',
      'nutrition/plans', 'forms/manage-checkins', 'forms', 'grow/contact-form', 'websites/create', 'payments', 'team',
      'users', 'admin/coaches', 'admin/dashboard', 'theme', 'referral', 'billing/pay', 'payment/success',
      'subscription/keep-clients', 'full-plan/:idClient/:id/:day', 'workout/:idClient/:id/:day']) {
      expect(await open(path)).withContext(path).toBe('/client-dashboard');
    }
  });

  it('keeps the client\'s own pages open', async () => {
    for (const path of ['', 'client-dashboard', 'clients/client-workouts', 'clients/client-nutrition', 'assignments/me',
      'assignments/:id/fill', 'tasks', 'chat', 'my-payments', 'progress-pictures', 'body-measurements', 'configuration',
      'edit-profile/:id', 'subscription', 'subscription/checkout']) {
      expect(await open(path)).withContext(path).toBeTrue();
    }
    // Every entry of the client's menu.
    const clientEntries = SIDEBAR_ITEMS.filter(item => item.roles?.includes('ROLE_CLIENT') && item.path);
    expect(clientEntries.length).toBeGreaterThan(5);
    for (const item of clientEntries) expect(isCoachPage(item.path)).withContext(item.path).toBeFalse();
  });

  it('a coach, an assistant or an administrator who is also a client keeps the coach pages', async () => {
    for (const held of [['ROLE_COACH', 'ROLE_CLIENT'], ['ROLE_ADMIN', 'ROLE_CLIENT'], ['ROLE_COACH', 'ROLE_COACH_ASSISTANT'],
      ['ROLE_SUPER_ADMIN'], ['ROLE_SUPPORT', 'ROLE_CLIENT'], ['ROLE_FINANCE']]) {
      roles = held;
      expect(await open('clients/profil-client/:id')).withContext(held.join('+')).toBeTrue();
      expect(await open('admin/coaches')).withContext(held.join('+')).toBeTrue();
    }
  });

  it('the coach welcome page (outside the layout) is closed to a client too', async () => {
    const route = { routeConfig: { path: 'coach-welcome' } } as unknown as ActivatedRouteSnapshot;
    const refused = await TestBed.runInInjectionContext(() => coachPageGuard(route, {} as RouterStateSnapshot));
    expect(TestBed.inject(Router).serializeUrl(refused as UrlTree)).toBe('/client-dashboard');
    roles = ['ROLE_COACH'];
    expect(await TestBed.runInInjectionContext(() => coachPageGuard(route, {} as RouterStateSnapshot))).toBeTrue();
  });

  it('in the chat panel, a client\'s tap on their coach no longer opens a coach page; the coach still opens the client file', async () => {
    (window as any).global = window;
    const { ConversationMessagesComponent } = await import('../../components/chat/conversation-messages/conversation-messages.component');
    const router = jasmine.createSpyObj('Router', ['navigate']);
    const panel: any = Object.assign(Object.create(ConversationMessagesComponent.prototype), {
      router, closed: { emit: () => undefined },
      selectedConversation: { id: 'conv', isGroup: false, coachId: 'coach-1', clientId: 'client-1' },
    });
    panel.currentUserId = 'client-1';
    expect(panel.canOpenProfile).toBeFalse();
    panel.navigateTouserprofile();
    expect(router.navigate).not.toHaveBeenCalled();
    panel.currentUserId = 'coach-1';
    expect(panel.canOpenProfile).toBeTrue();
    panel.navigateTouserprofile();
    expect(router.navigate).toHaveBeenCalledWith(['/clients/profil-client', 'client-1']);
    // An assistant working in the coach's team opens the client file too (not the coach as a client).
    router.navigate.calls.reset();
    panel.currentUserId = 'assistant-1';
    expect(panel.canOpenProfile).toBeTrue();
    panel.navigateTouserprofile();
    expect(router.navigate).toHaveBeenCalledWith(['/clients/profil-client', 'client-1']);
  });

  it('is set on the layout, before the other checks, and on the coach welcome page', async () => {
    // The legacy SockJS dependency requires a global alias in the browser test environment (see app.routes.spec.ts).
    (window as any).global = window;
    const { APP_ROUTE } = await import('../../app.routes');
    const layout = APP_ROUTE.find(route => route.path === '' && !!route.children);
    expect(layout?.canActivateChild?.[0]).toBe(clientPagesChildGuard);
    expect(APP_ROUTE.find(route => route.path === 'coach-welcome')?.canActivate).toContain(coachPageGuard);
    // The public pages stay without it.
    for (const path of ['invitation/:token', 'join/:token', 'register', 'contact/:slug', 'site', 'pay/:token', 'buy/:token']) {
      const route = APP_ROUTE.find(item => item.path === path);
      expect(route).withContext(path).toBeDefined();
      expect(route?.canActivate ?? []).withContext(path).not.toContain(coachPageGuard);
    }
  });
});
