import { CheckinWhenRequest } from '../checkin-when/checkin-when';
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import {map, Observable, of, throwError} from 'rxjs';
import { environment } from '@env/environment';
import { catchError, switchMap } from 'rxjs/operators';
import {ClientScheduleItemDto, MyUpcomingCheckIn} from "../../../models/client-schedule.model";
/** Why automatic check-ins do not leave now (CE GET /client-schedules/sending-paused, 2026-12-22). */
export type SendingPausedReason = 'READ_ONLY' | 'PLAN';
export interface SendingPaused {
  paused: boolean;
  reason: SendingPausedReason | null;
}
export const NOT_PAUSED: SendingPaused = { paused: false, reason: null };

export type FormStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | 'UNSAVED';

/** ====== BACK MODELS ====== */
export type QuestionTypeBE =
  | 'SCALE'
  | 'MULTIPLE_CHOICE'
  | 'STAR_RATING'
  | 'YES_NO'
  | 'TEXT'
  | 'OPINION_RATING'
  | 'SIGNATURE'
  | 'MEDIA'
  | 'DATE'
  | 'PROGRESS_PHOTO'
  | 'PHOTO';

export interface OptionItemBE {
  id: string;
  label: string;
}

/** Body measurements a number question can fill (Progrès → Mensurations). */
export type CheckinMeasurement = 'BODYWEIGHT' | 'WAIST';
export const CHECKIN_MEASUREMENTS: readonly CheckinMeasurement[] = ['BODYWEIGHT', 'WAIST'];

export interface QuestionBE {
  id: string;
  type: QuestionTypeBE;
  label: string;
  required: boolean;
  order: number;
  options?: OptionItemBE[] | null;
  /** MULTIPLE_CHOICE only: the client can tick several answers. */
  multiple?: boolean | null;
  /** STAR_RATING: 5 (stars) or 10 (a scale from 1 to 10). */
  maxStars?: number | null;
  /** TEXT only: LONG (several lines) or NUMBER; none = short answer. */
  textFormat?: 'LONG' | 'NUMBER' | null;
  /** NUMBER only: the answer is also saved in the client's body measurements (2026-12-03). */
  measurement?: CheckinMeasurement | null;
  /** The part (page) it belongs to. */
  sectionId?: string | null;
  /** Shown only when this is met. */
  condition?: ShowConditionBE | null;
}

/** "Show if [question] is [answer]": `yes` for a yes/no question, `optionIds` for a choice. */
export interface ShowConditionBE {
  questionId: string;
  yes?: boolean | null;
  optionIds?: string[] | null;
}

/** A part of a check-in: one page for the client. */
export interface FormSectionBE {
  id: string;
  title: string;
  description?: string | null;
  /** The coach's word when the client finishes the part. */
  endMessage?: string | null;
  condition?: ShowConditionBE | null;
}

export interface FormSchedule {
  frequency: 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
  time: string;
  daysOfWeek?: string[];
  biweeklyWeeks?: 'W1_3' | 'W2_4';
  monthlyMode?: 'START' | 'END' | 'SPECIFIC';
  monthlyDay?: number;
}

/** Who a check-in reaches now (GET /forms/{id}/usage): told to the coach while editing it. */
export interface FormUsage {
  clients: number;
  scheduledClients: number;
  nextSendAt: string | null;
  openCheckins: number;
}

export interface FormDetails {
  id?: string;
  title: string;
  description?: string;
  status?: FormStatus;
  createdAt?: string;
  updatedAt?: string;
  questions: QuestionBE[];
  /** Parts in page order; none: one page. */
  sections?: FormSectionBE[] | null;
  schedule?: FormSchedule;
  showInSignup?: boolean;
  /** Made for this client only (not a model of the library). */
  clientOnlyFor?: string | null;
  /** Who made it in a team (2026-12-24); null or absent: the head coach. */
  authorId?: string | null;
}

/** ====== LIST MODEL (ta liste actuelle) ====== */
export interface Form {
  id: string;
  title: string;
  name: string;
  description?: string;
  status: FormStatus;
  previousStatus?: FormStatus | null;
  updatedAt?: string;
  createdAt?: string;
  schedule?: FormSchedule | null;
  /** Who made it in a team (2026-12-24); null or absent: the head coach. */
  authorId?: string | null;
}

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}
export interface UserDto {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  login?: string;
}
@Injectable({ providedIn: 'root' })
export class FormsApiService {
  private baseUrl = `${environment.baseApiUrl}/api/v1/forms`;
  private userUrl = `${environment.baseApiUrl}/clients/clients`;
  constructor(private http: HttpClient) {}

  /** includeUnfinished: with excludeArchived, also lists the check-ins still "to finish" (UNSAVED); pickers that send leave it off. */
  getMyFormsPage(page: number, size: number, status?: FormStatus, excludeArchived?: boolean, clientId?: string | null, skipLoader = false, includeUnfinished = false, mine = false) {
    let params = new HttpParams()
      .set('page', page)
      .set('size', size)
      .set('sortBy', 'updatedAt')
      .set('direction', 'DESC');

    if (status) params = params.set('status', status);
    if (excludeArchived) params = params.set('excludeArchived', 'true');
    if (includeUnfinished) params = params.set('includeUnfinished', 'true');
    if (clientId) params = params.set('clientId', clientId);
    if (mine) params = params.set('mine', 'true'); // « Les miens » of a team (2026-12-24)
    return this.http.get<PageResponse<Form>>(`${this.baseUrl}/page`, { params, headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {} });
  }

  getCounts() {
    // Small badges: never the full-screen loader.
    return this.http.get<{active: number; archived: number}>(`${this.baseUrl}/counts`, { headers: { 'X-Skip-Loader': 'true' } });
  }

  /** ✅ EXISTANT */
  deleteForm(formId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(formId)}`);
  }

  /** ✅ NEW : GET (owner) */
  getForOwner(formId: string): Observable<FormDetails> {
    return this.http.get<FormDetails>(`${this.baseUrl}/${encodeURIComponent(formId)}/owner`);
  }

  /** Who this check-in reaches now (clients, next automatic send, check-ins not filled in): a quiet extra, never a toast. */
  getUsage(formId: string): Observable<FormUsage> {
    return this.http.get<FormUsage>(`${this.baseUrl}/${encodeURIComponent(formId)}/usage`, {
      headers: { 'X-Skip-Toast': 'true', 'X-Skip-Loader': 'true' },
    });
  }
  /** With `assignmentId`: the questions as that check-in was answered, even if the form was edited since. */
  getFormById(formId: string, silent = false, assignmentId?: string | null): Observable<FormDetails> {
    const params = assignmentId ? new HttpParams().set('assignmentId', assignmentId) : undefined;
    return this.http.get<FormDetails>(`${this.baseUrl}/${encodeURIComponent(formId)}`, {
      params,
      ...(silent ? { headers: { 'X-Skip-Toast': 'true', 'X-Skip-Loader': 'true' } } : {}),
    });
  }
  createForm(payload: FormDetails): Observable<FormDetails> {
    const publishError = this.getPublishValidationError(payload);
    if (payload.status === 'PUBLISHED' && publishError) {
      return throwError(() => new Error(publishError));
    }

    return this.http.post<FormDetails>(
      `${this.baseUrl}`,
      payload,
      {
        headers: {
          'X-Skip-Toast': 'true',
          'X-Skip-Loader': 'true'
        }
      }
    );
  }

  updateForm(formId: string, payload: FormDetails): Observable<FormDetails> {
    const publishError = this.getPublishValidationError(payload);
    if (payload.status === 'PUBLISHED' && publishError) {
      return throwError(() => new Error(publishError));
    }

    return this.http.put<FormDetails>(
      `${this.baseUrl}/${encodeURIComponent(formId)}`,
      payload,
      {
        headers: {
          'X-Skip-Toast': 'true',
          'X-Skip-Loader': 'true'
        }
      }
    );
  }

  private getPublishValidationError(payload: FormDetails): string | null {
    const questions = payload.questions ?? [];
    if (questions.length === 0) return 'A published check-in requires at least one question.';

    for (const question of questions) {
      if (!question.label?.trim()) return 'Every published question requires question text.';

      if (question.type === 'MULTIPLE_CHOICE') {
        const labels = (question.options ?? []).map(option => option.label?.trim() ?? '');
        if (labels.length < 2) return 'Multiple choice questions require at least two options.';
        if (labels.some(label => !label)) return 'Multiple choice options cannot be empty.';
        const normalized = labels.map(label => label.toLocaleLowerCase());
        if (new Set(normalized).size !== normalized.length) return 'Multiple choice options must be unique.';
      }
    }

    // No frequency means automatic sending is off: the editor sends `schedule: {}` for that, so there is nothing to check.
    const schedule = payload.schedule;
    if (!schedule?.frequency) return null;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.time ?? '')) return 'An automatic check-in schedule requires a valid send time.';

    if (schedule.frequency === 'WEEKLY' && !(schedule.daysOfWeek?.length)) {
      return 'Weekly check-ins require a weekday.';
    }

    if (schedule.frequency === 'BIWEEKLY' && !(schedule.daysOfWeek?.length)) {
      return 'Biweekly check-ins require a weekday.';
    }

    if (schedule.frequency === 'MONTHLY' && (!Number.isInteger(schedule.monthlyDay) || schedule.monthlyDay! < 1 || schedule.monthlyDay! > 31)) {
      return 'Monthly check-ins require a day of month between 1 and 31.';
    }

    return null;
  }

  /** une api provisoire pour recuperer les utilisateurs seulement pour tester l'affectation de formulaire */
  getAllUsers(): Observable<UserDto[]> {
    return this.http.get<UserDto[]>(`${this.userUrl}`);
  }

  /**
   * Before a send: a saved check-in (PUBLISHED, or an old DRAFT) is sent as it is, there is no publish step.
   * Only one still "to finish" (UNSAVED) is saved first, which checks it is complete.
   */
  ensurePublished(formId: string) {
    return this.getForOwner(formId).pipe(
      switchMap((details) => {
        if (details.status === 'PUBLISHED' || details.status === 'DRAFT') return of(null);

        return this.updateForm(formId, {
          ...details,
          status: 'PUBLISHED',
        }).pipe(map(() => null));
      })
    );
  }

  archiveForm(id: string) {
    return this.http.post<Form>(`${this.baseUrl}/${encodeURIComponent(id)}/archive`, {});
  }

  unarchiveForm(id: string) {
    return this.http.post<Form>(`${this.baseUrl}/${encodeURIComponent(id)}/unarchive`, {});
  }


  getClientScheduleItemsPage(clientId: string, page: number, size: number) {
    const params = new HttpParams()
      .set('page', page)
      .set('size', size)
      .set('sortBy', 'dueAt')
      .set('direction', 'ASC');

    return this.http.get<PageResponse<ClientScheduleItemDto>>(
      `${environment.baseApiUrl}/api/v1/client-schedules/clients/${clientId}/schedule-items/page`,
      { params }
    );
  }

  /** [silent]: no full-screen loader (the client profile reads it in the background). */
  getClientScheduleItems(clientId: string, silent = false) {
    return this.http.get<ClientScheduleItemDto[]>(
      `${environment.baseApiUrl}/api/v1/client-schedules/clients/${clientId}/schedule-items`,
      silent ? { headers: { 'X-Skip-Loader': 'true' } } : {}
    );
  }

  /** « Programmés » (2026-12-09): the check-ins planned for all the coach's active clients, soonest first. */
  getUpcomingSends() {
    return this.http.get<ClientScheduleItemDto[]>(`${environment.baseApiUrl}/api/v1/client-schedules/upcoming`);
  }

  /** The signed-in client's next check-ins, not sent yet (title and day only). */
  getMyUpcomingCheckIns() {
    return this.http.get<MyUpcomingCheckIn[]>(`${environment.baseApiUrl}/api/v1/client-schedules/me/upcoming`);
  }

  /** « Modifier » a planned send for this client only (CE 2026-12-22): replaced by the new « Quand ? » answer. */
  changeClientScheduleItem(id: string, when: CheckinWhenRequest) {
    return this.http.put<unknown>(`${environment.baseApiUrl}/api/v1/client-schedules/client-schedule-items/${id}`, when);
  }

  /** Sends on hold (read-only account, plan without check-ins); any error reads as not paused. */
  getSendingPaused(): Observable<SendingPaused> {
    return this.http.get<SendingPaused>(`${environment.baseApiUrl}/api/v1/client-schedules/sending-paused`,
      { headers: { 'X-Skip-Loader': 'true' } }).pipe(
      map((res) => ({ paused: !!res?.paused, reason: res?.reason ?? null })),
      catchError(() => of(NOT_PAUSED)),
    );
  }

  deleteClientScheduleItem(id: string) {
    return this.http.delete<void>(`${environment.baseApiUrl}/api/v1/client-schedules/client-schedule-items/${id}`);
  }
}
