import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { EMPTY, Observable, catchError, expand, reduce, shareReplay, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { EnumResponse, Exercise } from '@shared/models/exercice.models';

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

/** The library's lists, kept by ExerciseService for the visit. */
export interface LibraryCache {
  key: string;
  mine: Exercise[];
  templates: Exercise[];
}

/** Size of one page when the whole library is read: a few big pages rather than many small ones. */
export const LIBRARY_PAGE_SIZE = 500;

/** All the pages of a list, one after the other, joined. Stops at the last page, or at an empty one. */
export function allPages(fetchPage: (page: number) => Observable<PageResponse<Exercise>>): Observable<Exercise[]> {
  return fetchPage(0).pipe(
    expand((response, index) =>
      (response.content?.length ?? 0) > 0 && index + 1 < (response.totalPages ?? 0) ? fetchPage(index + 1) : EMPTY,
    ),
    reduce((all, response) => all.concat(response.content ?? []), [] as Exercise[]),
  );
}

@Injectable({
  providedIn: 'root',
})
export class ExerciseService {
  private apiUrl = `${environment.baseApiUrl}/api/exercise-ref`;
  private enumUrl = `${environment.baseApiUrl}/public/enums`;

  constructor(private http: HttpClient) {}

  createExercise(exercise: Exercise): Observable<Exercise> {
    return this.http.post<Exercise>(`${this.apiUrl}/`, exercise);
  }

  getAllExercises(
    page: number = 0,
    size: number = 10,
    equipment?: string,
    muscle?: string,
    type?: string,
    name?: string
  ): Observable<PageResponse<Exercise>> {
    let params = `page=${page}&size=${size}`;
    if (equipment) params += `&equipment=${equipment}`;
    if (muscle) params += `&muscle=${muscle}`;
    if (type) params += `&type=${type}`;
    if (name) params += `&name=${name}`;
    return this.http.get<PageResponse<Exercise>>(`${this.apiUrl}/?${params}`);
  }

  /** `quiet` : sans l'écran de chargement ni message d'erreur (fiche lue en arrière-plan). */
  getExerciseById(id: string, quiet = false): Observable<Exercise> {
    const headers: Record<string, string> = quiet ? { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } : {};
    return this.http.get<Exercise>(`${this.apiUrl}/${id}`, { headers });
  }

  updateExercise(id: string, exercise: Exercise): Observable<Exercise> {
    return this.http.put<Exercise>(`${this.apiUrl}/${id}`, exercise);
  }

  deleteExercise(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  private enums$?: Observable<EnumResponse>;

  /** Server constants (categories, equipment...): asked once per session, without the page loader. */
  getEnums(): Observable<EnumResponse> {
    this.enums$ ??= this.http.get<EnumResponse>(`${this.enumUrl}/`, { headers: { 'X-Skip-Loader': 'true' } }).pipe(
      catchError((error) => {
        this.enums$ = undefined; // a failure is not kept: the next page asks again
        return throwError(() => error);
      }),
      shareReplay(1),
    );
    return this.enums$;
  }

  getTemplateExercises(
    page: number = 0,
    size: number = 10,
    skipLoader = false
  ): Observable<PageResponse<Exercise>> {
    return this.http.get<PageResponse<Exercise>>(
      `${this.apiUrl}/templates?page=${page}&size=${size}`,
      { headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {} }
    );
  }

  getMyExercises(
    page: number = 0,
    size: number = 10,
    skipLoader = false
  ): Observable<PageResponse<Exercise>> {
    return this.http.get<PageResponse<Exercise>>(
      `${this.apiUrl}/my-exercises?page=${page}&size=${size}`,
      { headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {} }
    );
  }

  /** Every exercise of the coach, page after page: none left out, however many (before: the first 1000). */
  getAllMyExercises(skipLoader = false): Observable<Exercise[]> {
    return allPages((page) => this.getMyExercises(page, LIBRARY_PAGE_SIZE, skipLoader));
  }

  /** Every YoCoach exercise, page after page (before: the first 1000). */
  getAllTemplateExercises(skipLoader = false): Observable<Exercise[]> {
    return allPages((page) => this.getTemplateExercises(page, LIBRARY_PAGE_SIZE, skipLoader));
  }

  /**
   * The library's last lists, kept for the visit (until the page is reloaded): the library shows them at once
   * when it opens again, then asks the server quietly. `key` = the coach and the team space they belong to.
   */
  libraryCache: LibraryCache | null = null;

  getExercises(page: number, size: number, filters: any, skipLoader = false): Observable<PageResponse<Exercise>> {
    let params = new HttpParams().set('page', page).set('size', size);

    if (filters.name) params = params.set('name', filters.name);
    if (filters.muscle) params = params.set('muscle', filters.muscle);
    if (filters.equipment) params = params.set('equipment', filters.equipment);
    if (filters.type) params = params.set('type', filters.type);

    return this.http.get<PageResponse<Exercise>>(this.apiUrl + '/', {
      params,
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    });
  }
}
