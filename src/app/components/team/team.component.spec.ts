import { of } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { TeamComponent } from './team.component';

/** « Peut modifier la bibliothèque » (2026-12-24): « Non » at the start, sent with the access. */
describe('TeamComponent: the library box', () => {
  let api: any;
  let page: TeamComponent;
  const member = (over = {}) => ({ id: 'm1', email: 'sami@team.test', firstName: 'Sami', lastName: null, scope: 'ALL', assignedClientIds: [],
    permissions: { TRAINING: 'EDIT' }, status: 'ACTIVE', ...over }) as any;

  beforeEach(() => {
    api = jasmine.createSpyObj('TeamApiService', ['invite', 'update', 'team']);
    api.invite.and.returnValue(of(member()));
    api.update.and.returnValue(of(member()));
    api.team.and.returnValue(of({ members: [], seats: { used: 1, limit: null } }));
    TestBed.configureTestingModule({ providers: [{ provide: ConfirmDialogService, useValue: {} }] });
    page = TestBed.runInInjectionContext(() => new TeamComponent(api, {} as any, {} as any, { instant: (key: string) => key } as any, {} as any, {} as any));
  });

  it('an invitation starts on « Non »', async () => {
    page.openInvite();
    expect(page.draft!.libraryEdit).toBeFalse();
    page.draft!.email = 'sami@team.test';
    await page.save();
    expect(api.invite.calls.mostRecent().args[0].libraryEdit).toBeFalse();
  });

  it('an assistant from before (no value) is on « Non »; « Oui » is sent', async () => {
    page.openEdit(member());
    expect(page.draft!.libraryEdit).toBeFalse();
    page.draft!.libraryEdit = true;
    await page.save();
    expect(api.update.calls.mostRecent().args[1].libraryEdit).toBeTrue();
    page.openEdit(member({ libraryEdit: true }));
    expect(page.draft!.libraryEdit).toBeTrue();
  });

  it('asked only of somebody who writes in a module that has a library', () => {
    page.openInvite();
    expect(page.asksLibrary(page.draft!)).toBeTrue();
    page.draft!.permissions = { TRAINING: 'READ', NUTRITION: 'NONE', TRACKING: 'READ', PHOTOS: 'EDIT', CHAT: 'EDIT', NOTES: 'EDIT' };
    expect(page.asksLibrary(page.draft!)).toBeFalse();
  });
});
