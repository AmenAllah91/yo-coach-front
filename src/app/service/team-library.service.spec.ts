import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { TeamApiService } from './team-api.service';
import { TeamLibraryService } from './team-library.service';
import { TeamSpaceService } from './team-space.service';

/** The library a team shares (2026-12-24): who made what, « Les miens », what an assistant only uses and copies. */
describe('TeamLibraryService', () => {
  const authors = [{ id: 'coach-1', name: 'Karim', owner: true }, { id: 'sami', name: 'Sami', owner: false }];
  let api: jasmine.SpyObj<TeamApiService>;
  let space: { isTeamSpace: () => boolean; active: () => { libraryEdit?: boolean } | null };

  function service(team: boolean, libraryEdit?: boolean): TeamLibraryService {
    space = { isTeamSpace: () => team, active: () => (team ? { libraryEdit } : null) };
    TestBed.configureTestingModule({ providers: [{ provide: TeamApiService, useValue: api }, { provide: TeamSpaceService, useValue: space }] });
    return TestBed.inject(TeamLibraryService);
  }

  beforeEach(() => {
    api = jasmine.createSpyObj<TeamApiService>('TeamApiService', ['authors']);
    api.authors.and.returnValue(of(authors));
    sessionStorage.setItem('actorId', 'sami');
  });
  afterEach(() => sessionStorage.removeItem('actorId'));

  it('an assistant on « Non »: the others\' models are locked, his own are not', () => {
    const library = service(true, false);
    expect(library.locked({ authorId: null })).toBeTrue();
    expect(library.locked({})).toBeTrue();
    expect(library.locked({ authorId: 'other' })).toBeTrue();
    expect(library.locked({ authorId: 'sami' })).toBeFalse();
    expect(library.locked(null)).toBeFalse();
  });

  it('an assistant on « Oui », an older server and the head coach change everything', () => {
    expect(service(true, true).locked({ authorId: null })).toBeFalse();
    TestBed.resetTestingModule();
    expect(service(true, undefined).locked({ authorId: null })).toBeFalse();
    TestBed.resetTestingModule();
    expect(service(false).locked({ authorId: 'sami' })).toBeFalse();
  });

  it('removes only what he created, even on « Oui »; the head coach and an older server remove everything', () => {
    for (const right of [true, false]) {
      const library = service(true, right);
      expect(library.removable({ authorId: null })).toBeFalse();
      expect(library.removable({})).toBeFalse();
      expect(library.removable({ authorId: 'other' })).toBeFalse();
      expect(library.removable({ authorId: 'sami' })).toBeTrue();
      TestBed.resetTestingModule();
    }
    expect(service(true, undefined).removable({})).toBeTrue();
    TestBed.resetTestingModule();
    expect(service(false).removable({ authorId: 'sami' })).toBeTrue();
  });

  it('names the others, never one\'s own models', () => {
    const library = service(true, false);
    expect(library.authorName({ authorId: null })).toBeNull(); // not read yet
    library.load();
    library.load();
    expect(api.authors).toHaveBeenCalledTimes(1);
    expect(library.shared()).toBeTrue();
    expect(library.authorName({ authorId: null })).toBe('Karim');
    expect(library.authorName({ authorId: 'sami' })).toBeNull();
    expect(library.authorName({ authorId: 'gone' })).toBeNull();
    expect(library.lockedTitleKey({ authorId: null })).toBe('TEAM_LIBRARY.READ_ONLY_TITLE');
    expect(library.lockedTitleKey({ authorId: 'gone' })).toBe('TEAM_LIBRARY.READ_ONLY_TITLE_TEAM');
  });

  it('for the head coach, « Les miens » are the ones without an author', () => {
    const library = service(false);
    library.load();
    expect(library.isMine({ authorId: null })).toBeTrue();
    expect(library.isMine({ authorId: 'sami' })).toBeFalse();
    expect(library.authorName({ authorId: 'sami' })).toBe('Sami');
  });

  it('a coach alone, or a server without the names: nothing shown', () => {
    api.authors.and.returnValue(of([authors[0]]));
    const alone = service(false);
    alone.load();
    expect(alone.shared()).toBeFalse();
    TestBed.resetTestingModule();
    api.authors.and.returnValue(throwError(() => new Error('404')));
    const older = service(true, false);
    older.load();
    expect(older.shared()).toBeFalse();
  });
});
