import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject, catchError, concat, map, of, tap } from 'rxjs';
import { withUploadProgress } from '@shared/models/program-file-check';
import { environment } from '../../environments/environment';
import { WorkoutPlan } from '@shared/models/workout.models';


export interface PageResponse<T> {
  content: T[];
  totalPages: number;
  totalElements: number;
  number: number;
  size: number;
}
export interface SaveWorkoutSetRequest {
  setNumber: number;
  reps: number | null;
  weight?: number | null;
  duration?: number;
  restMin: number;
  restSec: number;
  type?: 'REGULAR' | 'WARM_UP' | 'DROP_SET' | 'FAILURE';
}

export interface SaveWorkoutExerciseRequest {
  name: string;
  type: 'CARDIO' | 'STRENGTH';
  duration?: number;
  description?: string;
  videoLink?: string;
  exerciseRef?: string;
  supersetGroupId?: string | null;
  sets: SaveWorkoutSetRequest[];
}

export interface SaveWorkoutSessionRequest {
  name: string;
  exercises: SaveWorkoutExerciseRequest[];
}

export interface SaveWorkoutDayRequest {
  title: string;
  date: string;
  restDay: boolean;
  description?: string;
  dayNumber?: number;
  workoutSessions: SaveWorkoutSessionRequest[];
}

export interface UpdateWorkoutDayRequest extends SaveWorkoutDayRequest {}

@Injectable({
  providedIn: 'root',
})
export class WorkoutService {
  private apiUrl = `${environment.baseApiUrl}/api/workout-plan/`;

  constructor(private http: HttpClient) {}

  getWorkouts(
    page: number = 0,
    size: number = 12,
    search?: string,
    isTemplate?: boolean
  ): Observable<PageResponse<WorkoutPlan>> {
    let params = `page=${page}&size=${size}`;
    if (search) params += `&search=${search}`;
    if (isTemplate !== undefined) params += `&isTemplate=${isTemplate}`;
    return this.http.get<PageResponse<WorkoutPlan>>(`${this.apiUrl}?${params}`);
  }

  getTemplates(
    page: number = 0,
    size: number = 12,
    skipLoader = false
  ): Observable<PageResponse<WorkoutPlan>> {
    return this.http.get<PageResponse<WorkoutPlan>>(
      `${this.apiUrl}templates?page=${page}&size=${size}`,
      { headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {} }
    );
  }

  getMyLibrary(
    page: number = 0,
    size: number = 12,
    skipLoader = false
  ): Observable<PageResponse<WorkoutPlan>> {
    return this.http.get<PageResponse<WorkoutPlan>>(
      `${this.apiUrl}my-library?page=${page}&size=${size}`,
      { headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {} }
    );
  }

  getAllLibrary(): Observable<PageResponse<WorkoutPlan>> {
    return this.http.get<PageResponse<WorkoutPlan>>(`${this.apiUrl}my-library`);
  }

  createWorkout(workout: WorkoutPlan, skipLoader = false): Observable<WorkoutPlan> {
    return this.http.post<WorkoutPlan>(this.apiUrl, workout, {
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    });
  }


  /** {@code overlap}: the coach's choice when the program grew over the next one (backlog-programmes.md P9). */
  updateWorkout(id: string, workout: WorkoutPlan, skipLoader = false, overlap?: 'SHIFT' | 'REMOVE' | null): Observable<WorkoutPlan> {
    // allSessions: this site shows every workout of a day; without it the server keeps the ones an older app could
    // not see (it read only the first one).
    return this.http.put<WorkoutPlan>(`${this.apiUrl}${id}`, { ...workout, allSessions: true }, {
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
      ...(overlap ? { params: { overlap } } : {}),
    });
  }

  assignWorkout(id: string, workout: WorkoutPlan): Observable<WorkoutPlan> {
    return this.http.put<WorkoutPlan>(`${this.apiUrl}assign`, workout);
  }

  /**
   * New programs left empty that the editor is removing (2026-12-22): the library list leaves them out until it is
   * done, then reloads (`libraryChanged`), so an empty program never flashes in it, and one kept (filled in another
   * tab) comes back.
   */
  readonly discarding = new Set<string>();
  readonly libraryChanged = new Subject<void>();

  /**
   * « Créer un programme » left without saving: the new program is read again from the server and removed only if it
   * still has no exercise on any day (a program filled and saved in another tab stays), never a PDF / Excel one.
   * Silent: no loader, no message; a failure leaves it as it was.
   */
  discardIfStillEmpty(id: string, isEmpty: (plan: WorkoutPlan) => boolean): void {
    if (!id || this.discarding.has(id)) return;
    this.discarding.add(id);
    const done = () => {
      this.discarding.delete(id);
      this.libraryChanged.next();
    };
    this.getWorkoutById(id, true, true).subscribe({
      next: (plan) => {
        if (!plan || !isEmpty(plan)) return done();
        this.deleteWorkout(id, true, true).subscribe({ next: done, error: done });
      },
      error: done,
    });
  }

  /** `silent`: no loader and no error toast (a removal the coach did not ask for, e.g. an empty new program left). */
  deleteWorkout(id: string, skipLoader = false, silent = false): Observable<void> {
    const headers: Record<string, string> = {};
    if (skipLoader || silent) headers['X-Skip-Loader'] = 'true';
    if (silent) headers['X-Skip-Toast'] = 'true';
    return this.http.delete<void>(`${this.apiUrl}${id}`, { headers });
  }

  duplicateWorkout(id: string, skipLoader = false): Observable<WorkoutPlan> {
    return this.http.post<WorkoutPlan>(`${this.apiUrl}${id}/duplicate`, {}, {
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    });
  }


  /** How many active clients have their own copy of this library program (they keep it as it was). */
  countClientCopies(id: string): Observable<{ activeClients: number }> {
    return this.http.get<{ activeClients: number }>(`${this.apiUrl}${id}/client-copies`, {
      headers: { 'X-Skip-Loader': 'true' },
    });
  }

  /**
   * The active clients who have a copy of this library program, by name, each with his copy (2026-12-09): the editor
   * banner links to their programs. A server not updated yet answers 404: the count above is used instead.
   */
  listClientCopies(id: string): Observable<{ clientId: string; firstName?: string | null; lastName?: string | null; planId: string; finished?: boolean }[]> {
    return this.http.get<{ clientId: string; firstName?: string | null; lastName?: string | null; planId: string; finished?: boolean }[]>(
      `${this.apiUrl}${id}/client-copies/clients`,
      { headers: { 'X-Skip-Loader': 'true' } },
    );
  }

  /**
   * Library list (2026-12-16): per program, how many active clients follow it now (« 2 en cours »). Programs at 0 are
   * absent from the answer.
   */
  countInProgressCopies(ids: string[]): Observable<Record<string, number>> {
    return this.http.post<Record<string, number>>(`${this.apiUrl}client-copies/in-progress`, ids, {
      headers: { 'X-Skip-Loader': 'true' },
    });
  }

  getWorkoutById(id: string, skipLoader = false, silent = false): Observable<WorkoutPlan> {
    const headers: Record<string, string> = {};
    if (skipLoader || silent) headers['X-Skip-Loader'] = 'true';
    if (silent) headers['X-Skip-Toast'] = 'true';
    return this.http.get<WorkoutPlan>(`${this.apiUrl}${id}`, { headers });
  }
  getWorkoutByCoachIdAndClient(
    coachId: string,
    clientId: string,
    page: number,
    size: number,
    type: 'ALL' | 'APP' | 'FILES' = 'ALL',
    period: 'ALL' | 'ACTIVE' | 'NON_ACTIVE' = 'ALL',
    statusFilter: 'ALL' | 'UPCOMING' | 'COMPLETED' | 'OVERLAP' = 'ALL',
    sort: 'RECOMMENDED' | 'START_ASC' | 'START_DESC' | 'END_ASC' | 'END_DESC' = 'RECOMMENDED',
    skipLoader = false
  ) {
    return this.http.get<PageResponse<WorkoutPlan>>(
      `${this.apiUrl}client/${clientId}/coach/${coachId}`,
      {
        params: { page, size, type, period, statusFilter, sort, t: Date.now().toString() },
        headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
      }
    );
  }




  createAndAssignFileWorkoutOnly(
    file: File,
    name: string,
    details: string | undefined,
    clientId: string,
    startDate: string,
    endDate: string,
    onProgress?: (percent: number) => void
  ): Observable<WorkoutPlan> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', name);
    if (details) formData.append('details', details);
    formData.append('clientId', clientId);
    formData.append('startDate', startDate);
    formData.append('endDate', endDate);

    return this.http.post<WorkoutPlan>(`${this.apiUrl}file/assign-only`, formData, { reportProgress: true, observe: 'events' }).pipe(withUploadProgress(onProgress));
  }

  createFileWorkout(
    file: File,
    name: string,
    details?: string,
    isWorkoutPlanTemplate: boolean = false,
    onProgress?: (percent: number) => void
  ): Observable<WorkoutPlan> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', name);
    if (details) formData.append('details', details);
    formData.append('isWorkoutPlanTemplate', String(isWorkoutPlanTemplate));
    return this.http.post<WorkoutPlan>(`${this.apiUrl}file`, formData, { reportProgress: true, observe: 'events' }).pipe(withUploadProgress(onProgress));
  }


  /** « J'ai fait ma séance » on a file program, by its client (audit PDF/Excel 2026-11-23, lot 3). */
  markWorkoutFileDay(id: string, date: string, done: boolean): Observable<WorkoutPlan> {
    return this.http.put<WorkoutPlan>(`${this.apiUrl}${id}/file/done`, { date, done }, { headers: { 'X-Skip-Loader': 'true' } });
  }

  /** Renames a file program (coach). */
  updateWorkoutFileDetails(id: string, name: string, details?: string): Observable<WorkoutPlan> {
    return this.http.patch<WorkoutPlan>(`${this.apiUrl}${id}/file/details`, { name, details: details ?? '' });
  }

  /**
   * `applyToClients` (library file, 2026-12-23): the clients' copies running or to come get the new file too, and
   * those clients are told; the answer's `clientsUpdated` says how many.
   */
  replaceWorkoutFile(id: string, file: File, onProgress?: (percent: number) => void, applyToClients = false): Observable<WorkoutPlan & { clientsUpdated?: number }> {
    const formData = new FormData();
    formData.append('file', file);
    const query = applyToClients ? '?applyToClients=true' : '';
    return this.http.put<WorkoutPlan & { clientsUpdated?: number }>(`${this.apiUrl}${id}/file/replace${query}`, formData, { reportProgress: true, observe: 'events' })
      .pipe(withUploadProgress(onProgress));
  }

  /** Client copies of this library file still running or to come: `{ active: 3 }` (0 when it cannot be read). */
  fileClientCopies(id: string): Observable<{ active: number }> {
    return this.http.get<{ active: number }>(`${this.apiUrl}${id}/file/client-copies`, { headers: { 'X-Skip-Loader': 'true' } })
      .pipe(map(answer => ({ active: Math.max(0, Number(answer?.active) || 0) })), catchError(() => of({ active: 0 })));
  }

  /** The CLIENT opened the file (« Ouvert par le client le 12 déc. » for the coach): fire and forget. */
  markFileOpened(id: string): void {
    if (!id) return;
    this.http.post(`${this.apiUrl}${id}/file/opened`, {}, { headers: { 'X-Skip-Loader': 'true' } }).subscribe({ error: () => undefined });
  }

  /** « Modifier les dates » (backlog-programmes.md CD-01): the next programs are shifted unless `overlap` is REMOVE. */
  updateWorkoutPlanDates(id: string, startDate: string, endDate: string, overlap: 'SHIFT' | 'REMOVE' = 'SHIFT'): Observable<WorkoutPlan> {
    return this.http.patch<WorkoutPlan>(`${this.apiUrl}${id}/dates`, {
      startDate,
      endDate,
    }, { params: { overlap } });
  }

  getWorkoutFileUrl(plan?: Partial<WorkoutPlan> | null): string {
    if (!plan) return '';

    const direct = plan.fileUrl || '';

    // Absolute file URL
    if (direct && /^https?:\/\//i.test(direct)) {
      return direct;
    }

    // IMPORTANT:
    // Prefer the program id endpoint instead of /file/{fileName}.
    // Reason: after Replace File from client > Workouts, a stale library item can still contain
    // the old fileName in memory/DB. The id endpoint lets backend resolve the latest file metadata
    // and fallback to sourceWorkoutPlanId when needed.
    if (plan.id) {
      return `${this.apiUrl}${plan.id}/file/download`;
    }

    // Fallback only when we do not have an id.
    if (plan.fileName) {
      return `${this.apiUrl}file/download?objectPath=${encodeURIComponent(plan.fileName)}`;
    }

    // Relative stable backend URL saved in DB; backend redirects to a short-lived MinIO URL.
    // Keep it last because it can also contain an old filename.
    if (direct && direct.startsWith('/api/')) {
      return `${environment.baseApiUrl}${direct}`;
    }

    return direct;
  }

  getWorkoutFileBlob(plan?: Partial<WorkoutPlan> | null): Observable<Blob> {
    return this.http.get(this.getWorkoutFileUrl(plan), {
      responseType: 'blob',
      params: { t: Date.now().toString() },
    });
  }

  /** Last plans of each client (client app): a revisit shows them at once, the fresh answer follows. */
  private readonly clientPlans = new Map<string, WorkoutPlan[]>();

  getWorkoutPlansByClient(clientId: string): Observable<WorkoutPlan[]> {
    const known = this.clientPlans.get(clientId);
    const request$ = this.fetchWorkoutPlansByClient(clientId, !!known).pipe(tap((plans) => this.clientPlans.set(clientId, plans)));
    return known ? concat(of(known), request$) : request$;
  }

  private fetchWorkoutPlansByClient(clientId: string, quiet: boolean): Observable<WorkoutPlan[]> {
    return this.http.get<WorkoutPlan[]>(`${this.apiUrl}client/${clientId}`, {
      params: { t: Date.now().toString() },
      headers: {
        ...(quiet ? { 'X-Skip-Loader': 'true' } : {}),
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    });
  }
  addWorkoutDay(programId: string, body: SaveWorkoutDayRequest) {
    return this.http.post(`${this.apiUrl}${programId}/days`, body);
  }

  updateWorkoutDay(
    programId: string,
    dayId: string,
    body: UpdateWorkoutDayRequest
  ) {
    return this.http.put(`${this.apiUrl}${programId}/days/${dayId}`, body);
  }

  deleteWorkoutDay(programId: string, dayId: string) {
    return this.http.delete(`${this.apiUrl}${programId}/days/${dayId}`);
  }
}
