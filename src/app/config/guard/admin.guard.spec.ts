import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, UrlTree } from '@angular/router';
import { AuthService } from '@config/auth.service';
import { adminGuard } from './admin.guard';

describe('Admin dashboard access', () => {
  it('allows admins and redirects coaches away from the dashboard', async () => {
    let roles = ['ROLE_ADMIN'];
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: { extractRoles: async () => roles } }] });
    const route: any = {};
    const state: any = {};
    expect(await TestBed.runInInjectionContext(() => adminGuard(route, state))).toBeTrue();
    roles = ['ROLE_COACH'];
    const result = await TestBed.runInInjectionContext(() => adminGuard(route, state));
    expect(result instanceof UrlTree).toBeTrue();
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/coach-dashboard');
  });
});

describe('Pages of the administration open to Support / Finance (2026-12-14)', () => {
  it('lets the named role in and sends the others home', async () => {
    const { staffGuard } = await import('./admin.guard');
    let roles = ['ROLE_FINANCE'];
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: { extractRoles: async () => roles } }] });
    const route: any = {}; const state: any = {};
    expect(await TestBed.runInInjectionContext(() => staffGuard('ROLE_FINANCE')(route, state))).toBeTrue();
    roles = ['ROLE_SUPPORT'];
    const refused = await TestBed.runInInjectionContext(() => staffGuard('ROLE_FINANCE')(route, state));
    expect(TestBed.inject(Router).serializeUrl(refused as UrlTree)).toBe('/landing-page');
    roles = ['ROLE_ADMIN'];
    expect(await TestBed.runInInjectionContext(() => staffGuard('ROLE_FINANCE')(route, state))).toBeTrue();
  });
});
