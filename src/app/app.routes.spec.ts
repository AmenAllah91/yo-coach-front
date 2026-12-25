import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { adminGuard } from './config/guard/admin.guard';

describe('Application route configuration', () => {
  it('initializes the router with all real routes, including the legacy foods redirect', async () => {
    // The legacy SockJS dependency requires a global alias in the browser test environment.
    (window as any).global = window;
    const { APP_ROUTE } = await import('./app.routes');
    TestBed.configureTestingModule({providers: [provideRouter(APP_ROUTE)]});
    expect(() => TestBed.inject(Router)).not.toThrow();
    const layout = TestBed.inject(Router).config.find(route => route.children?.some(child => child.path === 'admin/foods'));
    expect(layout?.children?.find(route => route.path === 'admin/foods')?.redirectTo).toBe('nutrition/custom-foods');
  });

  it('opens « Users » to administrators only, like its menu entry (audit client 2026-12-25)', async () => {
    (window as any).global = window;
    const { APP_ROUTE } = await import('./app.routes');
    const layout = APP_ROUTE.find(route => route.children?.some(child => child.path === 'users'));
    const users = layout?.children?.find(route => route.path === 'users');
    expect(users?.canActivate).toContain(adminGuard);
  });

  it('asks to be signed in for the preview of the coach site (audit client 2026-12-25)', async () => {
    (window as any).global = window;
    const { APP_ROUTE } = await import('./app.routes');
    const preview = APP_ROUTE.find(route => route.path === 'websites/preview');
    // The sign-in check first, then the « site » feature switch.
    expect(preview?.canActivate?.length).toBe(2);
  });
});
