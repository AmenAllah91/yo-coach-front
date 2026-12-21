import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController, TestRequest } from '@angular/common/http/testing';

import { Exercise } from '@shared/models/exercice.models';
import { ExerciseService, LIBRARY_PAGE_SIZE } from './exercise.service';

/** The library read in full (2026-12-19): before, only the first 1000 exercises of each list. */
describe('ExerciseService: the whole library, page after page', () => {
  let service: ExerciseService;
  let http: HttpTestingController;

  const exercises = (from: number, count: number): Exercise[] =>
    Array.from({ length: count }, (_, i) => ({ id: `e${from + i}`, name: `Exercice ${from + i}` }) as Exercise);

  const answer = (request: TestRequest, page: number, total: number) => {
    const start = page * LIBRARY_PAGE_SIZE;
    request.flush({
      content: exercises(start, Math.max(0, Math.min(LIBRARY_PAGE_SIZE, total - start))),
      totalElements: total,
      totalPages: Math.ceil(total / LIBRARY_PAGE_SIZE),
      size: LIBRARY_PAGE_SIZE,
      number: page,
    });
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(ExerciseService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads every page of the coach\'s exercises: 1200 exercises, 3 pages, none left out', () => {
    let result: Exercise[] = [];
    service.getAllMyExercises().subscribe((all) => (result = all));
    for (let page = 0; page < 3; page++) {
      const request = http.expectOne((r) => r.url.includes('/api/exercise-ref/my-exercises') && r.url.includes(`page=${page}&size=${LIBRARY_PAGE_SIZE}`));
      expect(request.request.headers.has('X-Skip-Loader')).toBeFalse();
      answer(request, page, 1200);
    }
    expect(result.length).toBe(1200);
    expect(result[0].id).toBe('e0');
    expect(result[1199].id).toBe('e1199');
  });

  it('reads YoCoach\'s exercises quietly when asked (no loader)', () => {
    let result: Exercise[] = [];
    service.getAllTemplateExercises(true).subscribe((all) => (result = all));
    const request = http.expectOne((r) => r.url.includes('/api/exercise-ref/templates') && r.url.includes('page=0'));
    expect(request.request.headers.get('X-Skip-Loader')).toBe('true');
    answer(request, 0, 3);
    expect(result.map((e) => e.id)).toEqual(['e0', 'e1', 'e2']);
  });

  it('stops at an empty page, even if the server announced more', () => {
    let result: Exercise[] | null = null;
    service.getAllMyExercises().subscribe((all) => (result = all));
    http.expectOne((r) => r.url.includes('page=0')).flush({ content: [], totalElements: 900, totalPages: 2, size: LIBRARY_PAGE_SIZE, number: 0 });
    expect(result!).toEqual([]);
  });
});
