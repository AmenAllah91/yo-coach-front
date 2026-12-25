import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

@Component({ standalone: true, template: 'settings' })
class SettingsStubComponent {}

/** Audit client 2026-12-25: the old page « /edit-profile/:id » was still open (a copy of « Réglages », linked from nowhere). */
describe('Old profile page', () => {
  it('opens the settings, whatever the id, so old bookmarks keep working', async () => {
    // The legacy SockJS dependency requires a global alias in the browser test environment (see app.routes.spec.ts).
    (window as any).global = window;
    const { APP_ROUTE } = await import('./app.routes');
    const layout = APP_ROUTE.find(route => route.path === '' && !!route.children);
    const old = layout?.children?.find(route => route.path === 'edit-profile/:id') as Route;

    expect(old).toBeDefined();
    expect(old.loadComponent).toBeUndefined();
    expect(old.redirectTo).toBe('configuration');
    expect(layout?.children?.some(route => route.path === 'configuration')).toBeTrue();

    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '', children: [old, { path: 'configuration', component: SettingsStubComponent }] }])],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/edit-profile/someone-else');

    expect(TestBed.inject(Router).url).toBe('/configuration');
  });
});
