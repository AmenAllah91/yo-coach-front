import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

import { TeamApiService } from './team-api.service';
import { TeamRightsWatchService } from './team-rights-watch.service';
import { TeamMe, TeamSpaceService } from './team-space.service';
import { ToastService } from './toast.service';

/** Équipe 2026-12-29 (audit 12): new rights read while the assistant works. */
describe('TeamRightsWatchService', () => {
  let watch: TeamRightsWatchService;
  let space: TeamSpaceService;
  let router: { url: string; navigateByUrl: jasmine.Spy };
  let toast: jasmine.SpyObj<ToastService>;
  const me = (permissions: any, ownSpace = true): TeamMe =>
    ({ ownSpace, teams: [{ ownerId: 'A', ownerName: 'Amine', scope: 'ALL', permissions }] });

  beforeEach(() => {
    router = { url: '/nutrition', navigateByUrl: jasmine.createSpy('navigateByUrl').and.returnValue(Promise.resolve(true)) };
    toast = jasmine.createSpyObj('ToastService', ['info', 'error']);
    TestBed.configureTestingModule({
      providers: [
        { provide: TeamApiService, useValue: {} },
        { provide: Router, useValue: router },
        { provide: ToastService, useValue: toast },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
      ],
    });
    space = TestBed.inject(TeamSpaceService);
    spyOn(space, 'setMe').and.callFake((value: TeamMe) => space.me.set(value));
    spyOn(space, 'open');
    space.ownerId.set('A');
    space.me.set(me({ NUTRITION: 'EDIT' }));
    watch = TestBed.inject(TeamRightsWatchService);
  });

  it('keeps the page and says it when its module goes from « Modification » to « Lecture »', () => {
    watch.apply(me({ NUTRITION: 'READ' }));
    expect(space.canEdit('NUTRITION')).toBeFalse();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith('COACH_TEAM_RIGHTS_READ_ONLY_NOW');
  });

  it('leaves for the dashboard when the module of the page is closed', () => {
    watch.apply(me({ NUTRITION: 'NONE' }));
    expect(router.navigateByUrl).toHaveBeenCalledWith('/coach-dashboard');
  });

  it('opens the own space, or the « no team » page, when the team is gone', () => {
    watch.apply({ ownSpace: true, teams: [] });
    expect(space.open).toHaveBeenCalledWith(null, '/');
    watch.apply({ ownSpace: false, teams: [] });
    expect(space.open).toHaveBeenCalledWith(null, '/team/none');
  });
});
