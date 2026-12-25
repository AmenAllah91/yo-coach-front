import { CheckinWhenRequest } from '../checkin-when/checkin-when';
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { CheckinInsights } from 'app/components/clients/shared/celebration';
import { environment } from '@env/environment';
import { AnswerPhoto } from '../../../models/forms.model';

export type AssignmentStatus =
  | 'ASSIGNED'
  | 'OPENED'
  | 'SUBMITTED'
  | 'REVIEWED'
  | 'CANCELED';
export interface FormAssignment {
  id: string;
  formId: string;
  formName?: string;
  ownerId: string;
  assigneeId: string;
  status: AssignmentStatus;
  assignedAt?: string;
  openedAt?: string;
  submittedAt?: string;
  dueAt?: string;
  endDate?: string | null;
  reviewedAt?: string | null;
  coachFeedback?: string | null;
  /** Coach who left the comment. */
  coachName?: string | null;
  /** When the client read the current comment (null: new comment). */
  feedbackSeenAt?: string | null;
  /** Answers in progress (page by page) and the part the client was on: they resume there. */
  draftAnswers?: any[] | null;
  draftSectionId?: string | null;
  /** Last « Relancer » by the coach (one a day). */
  nudgedAt?: string | null;
  /** « Demander une correction » (2026-12-08): what to fix and when it was asked; kept once corrected. */
  correctionNote?: string | null;
  correctionRequestedAt?: string | null;
  /** When the client sent the corrected answers. */
  correctedAt?: string | null;
}
export interface BulkAssignResult {
  created: FormAssignment[];
  errors: Array<{ assigneeId: string; reason: string }>;
  /** Clients whose series of this check-in was replaced by the new rhythm (CE 2026-12-22). */
  replaced?: string[];
}



export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number; // page index (0-based)
  size: number;
}

export interface AssignFormRequest {
  assigneeIds: string[];
  dueDate?: string | null;
  endDate?: string | null;   // ✅ ADD THIS
  /** « Sans fin » (2026-12-09): a check-in that repeats with no end date (the server needs it said in so many words). */
  noEndDate?: boolean | null;
  /** Hour a check-in sent once on {@link dueDate} leaves (« 08:00 », 2026-12-09); none: a later day at 08:00. */
  sendTime?: string | null;
  /** « Quand ? » (2026-12-22): NOW, ONCE (dueDate + sendTime) or REPEAT (schedule, the client's own rhythm). */
  mode?: 'NOW' | 'ONCE' | 'REPEAT';
  schedule?: CheckinWhenRequest['schedule'];
}
/** The coach's check-in inbox (CE CheckinInboxService, 2026-11-19). Late = 1 to 7 days, missed = more than 7 days. */
export interface CheckinInboxCounts {
  toReview: number;
  overdue: number;
  missed: number;
  sent: number;
}

/** One short answer on a row: « Poids 72,4 », « Sommeil 2/5 ». */
export interface CheckinPreviewItem {
  questionId: string;
  label: string;
  /** PHOTO: number = how many photos (2026-12-03). */
  kind: 'NUMBER' | 'RATING' | 'YES_NO' | 'CHOICE' | 'PHOTO';
  value: string;
  number?: number | null;
  maxStars?: number | null;
  previous?: number | null;
  /** A low rating (2 / 5 or less). */
  alert: boolean;
}

export interface CheckinPreviewDelta {
  questionId: string;
  label: string;
  kind: 'NUMBER' | 'RATING';
  current: number;
  previous: number;
  previousAt?: string;
  maxStars?: number | null;
}

export interface CheckinPreview {
  assignmentId: string;
  items: CheckinPreviewItem[];
  /** The client's first free-text answer, shortened. */
  note?: string | null;
  alert: boolean;
  deltas: CheckinPreviewDelta[];
  /** The previous check-in's pictures for each PHOTO question answered with some (to compare, 2026-12-03). */
  photosBefore?: CheckinPhotosBefore[] | null;
}

export interface CheckinPhotosBefore {
  questionId: string;
  previousAt: string | null;
  photos: AnswerPhoto[];
}

export interface CheckinBulkResult {
  done: number;
  failed: string[];
  /** Withdraw (G5 2026-12-25): the check-ins kept because they hold the client's answers (also in `failed`). */
  kept?: string[];
}

/** Server refusal (G5 2026-12-25): this check-in holds the client's answers, it is never withdrawn. */
export const CHECKIN_HAS_ANSWERS = 'CHECKIN_HAS_ANSWERS';

/**
 * « Demander une correction » is waiting (G5 2026-12-25): the check-in is to fill again, but the client's answers are
 * kept (the coach still reads them, and « Annuler la demande de correction » puts it back answered).
 */
export function correctionPending(a: FormAssignment | null | undefined): boolean {
  return !!a?.correctionRequestedAt && !a.correctedAt && (a.status === 'ASSIGNED' || a.status === 'OPENED');
}

/** The check-in holds the client's answers: never offered to « Retirer » (the server refuses it too). */
export function checkinHasAnswers(a: FormAssignment | null | undefined): boolean {
  if (!a) return false;
  return a.status === 'SUBMITTED' || a.status === 'REVIEWED' || !!a.submittedAt || !!a.correctionRequestedAt;
}

@Injectable({ providedIn: 'root' })
export class AssignmentsApiService {
  private readonly baseUrl = `${environment.baseApiUrl}/api/v1/assignments`;

  constructor(private http: HttpClient) {}

  assign(formId: string, assigneeId: string): Observable<FormAssignment> {
    const params = new HttpParams().set('formId', formId).set('assigneeId', assigneeId);
    return this.http.post<FormAssignment>(this.baseUrl, null, { params });
  }

  listByForm(formId: string): Observable<FormAssignment[]> {
    return this.http.get<FormAssignment[]>(`${this.baseUrl}/by-form/${formId}`);
  }

  // The inbox routes (2026-11-19) are read in the background and an older server answers 404: the page then works
  // without them, so no error toast and no global loader.
  private static readonly QUIET = { 'X-Skip-Toast': 'true', 'X-Skip-Loader': 'true' };

  ownerCounts(): Observable<CheckinInboxCounts> {
    return this.http.get<CheckinInboxCounts>(`${this.baseUrl}/owner/counts`, { headers: AssignmentsApiService.QUIET });
  }

  ownerPreviews(ids: string[]): Observable<Record<string, CheckinPreview>> {
    let params = new HttpParams();
    ids.forEach(id => (params = params.append('ids', id)));
    return this.http.get<Record<string, CheckinPreview>>(`${this.baseUrl}/owner/previews`, {
      params, headers: AssignmentsApiService.QUIET,
    });
  }

  bulkReview(ids: string[]): Observable<CheckinBulkResult> {
    return this.http.post<CheckinBulkResult>(`${this.baseUrl}/owner/bulk-review`, { ids }, {
      headers: { 'X-Skip-Toast': 'true' },
    });
  }

  bulkCancel(ids: string[]): Observable<CheckinBulkResult> {
    return this.http.post<CheckinBulkResult>(`${this.baseUrl}/owner/bulk-cancel`, { ids }, {
      headers: { 'X-Skip-Toast': 'true' },
    });
  }

  /** « Relancer »: notifies the client about a check-in not answered yet (409 if already done today). */
  nudge(assignmentId: string): Observable<FormAssignment> {
    return this.http.post<FormAssignment>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}/nudge`, null, {
      // The profile says itself what went wrong (already reminded today, notifications down).
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    });
  }

  /** « Retirer ». Refused (409 CHECKIN_HAS_ANSWERS, with its message) on a check-in holding answers: said by the page. */
  cancel(assignmentId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}`, {
      headers: { 'X-Skip-Toast': 'true' },
    });
  }

  /**
   * « Annuler la demande de correction » (G5 2026-12-25): while the client has not sent the corrected answers, the
   * check-in is answered again (or reviewed) as before. 409 CORRECTION_ALREADY_SENT once they did.
   */
  cancelCorrection(assignmentId: string): Observable<FormAssignment> {
    return this.http.post<FormAssignment>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}/cancel-correction`, null, {
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    });
  }

  /** « Changer la date » (2026-12-08): a check-in not answered yet is due on `dueDate` (« 2026-12-12 »). */
  changeDueDate(assignmentId: string, dueDate: string): Observable<FormAssignment> {
    return this.http.patch<FormAssignment>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}/due-date`, { dueDate }, {
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    });
  }

  /** « Demander une correction »: the answered check-in goes back to the client, their answers filled in. */
  requestCorrection(assignmentId: string, note: string | null): Observable<FormAssignment> {
    return this.http.post<FormAssignment>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}/request-correction`, { note }, {
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    });
  }

  /** « Remettre à relire »: a check-in marked reviewed by mistake is to review again. */
  unreview(assignmentId: string): Observable<FormAssignment> {
    return this.http.post<FormAssignment>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}/unreview`, null, {
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    });
  }

  bulkAssign(formId: string, body: AssignFormRequest) {
    return this.http.post<BulkAssignResult>(
      `${this.baseUrl}/bulk/by-form/${formId}`,
      body
    );
  }

  getById(assignmentId: string): Observable<FormAssignment> {
    return this.http.get<FormAssignment>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}`);
  }
  pageMyAssignments(
    page: number,
    size: number,
    sortBy = 'assignedAt',
    direction: 'ASC' | 'DESC' = 'DESC',
    status?: AssignmentStatus,
    skipLoader = false,
    statuses: AssignmentStatus[] = []
  ) {
    let params = new HttpParams().set('page', page).set('size', size).set('sortBy', sortBy).set('direction', direction);
    if (status) params = params.set('status', status);
    // Repeated: the backend takes several statuses at once (client "Submitted" tab: SUBMITTED and REVIEWED).
    statuses.forEach(value => { params = params.append('status', value); });
    return this.http.get<PageResponse<FormAssignment>>(`${this.baseUrl}/me/page`, {
      params,
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    });
  }


  listMyAssignments(status?: AssignmentStatus) {
    const params: any = {};
    if (status) params.status = status;
    return this.http.get<FormAssignment[]>(`${this.baseUrl}/me`, { params });
  }


  markOpened(assignmentId: string) {
    return this.http.post<FormAssignment>(`${this.baseUrl}/${assignmentId}/open`, null);
  }

  pageOwnerAssignmentsByAsigneeId(
    page: number,
    size: number,
    sortBy = 'assignedAt',
    direction: 'ASC' | 'DESC' = 'DESC',
    assigneeId?: string,
    status?: AssignmentStatus
  ): Observable<PageResponse<FormAssignment>> {
    const params: any = { page, size, sortBy, direction };
    if (assigneeId) params.assigneeId = assigneeId;
    if (status) params.status = status;

    return this.http.get<PageResponse<FormAssignment>>(`${this.baseUrl}/owner/page`, { params });
  }

  pageOwnerAssignmentsByAssigneeIdStatuses(
    page: number,
    size: number,
    sortBy = 'assignedAt',
    direction: 'ASC' | 'DESC' = 'DESC',
    assigneeId?: string,
    statuses: AssignmentStatus[] = [],
    search?: string,
    skipLoader = false,
    /** Lists only: the server leaves out the frozen questions and the answers in progress (rows show names only). */
    summary = false,
    /** The check-ins page: active clients only (archived left out), as the badge and the dashboard count them. */
    activeClients = false
  ): Observable<PageResponse<FormAssignment>> {
    let params = new HttpParams()
      .set('page', page)
      .set('size', size)
      .set('sortBy', sortBy)
      .set('direction', direction);
    if (summary) params = params.set('summary', 'true');
    if (activeClients) params = params.set('activeClients', 'true');

    if (assigneeId) params = params.set('assigneeId', assigneeId);
    statuses.forEach((status) => {
      params = params.append('status', status);
    });
    if (search?.trim()) params = params.set('search', search.trim());

    return this.http.get<PageResponse<FormAssignment>>(`${this.baseUrl}/owner/page`, {
      params,
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    });
  }

  pageOwnerAssignments(
    page: number,
    size: number,
    sortBy = 'dueAt',
    direction: 'ASC' | 'DESC' = 'ASC',
    skipLoader = false
  ): Observable<PageResponse<FormAssignment>> {
    const params: any = { page, size, sortBy, direction };
    return this.http.get<PageResponse<FormAssignment>>(`${this.baseUrl}/owner/page`, {
      params,
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    });
  }

  reviewAssignment(assignmentId: string, feedback: string | null) {
    return this.http.post<FormAssignment>(
      `${this.baseUrl}/${encodeURIComponent(assignmentId)}/review`,
      { feedback }
    );
  }
  /** Change since the previous check-in of the form and the on-time streak (« Check-in sent » screen). */
  getInsights(assignmentId: string): Observable<CheckinInsights> {
    return this.http.get<CheckinInsights>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}/insights`, {
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    });
  }

  /** The client's on-time check-in streak (CE is the single source). */
  getMyStreak(): Observable<{ streak: number }> {
    return this.http.get<{ streak: number }>(`${this.baseUrl}/me/streak`, {
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    });
  }

  /** The client opened the coach's comment: the "New" badge goes away. */
  markFeedbackSeen(assignmentId: string): Observable<FormAssignment> {
    return this.http.post<FormAssignment>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}/feedback-seen`, null, {
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    });
  }

  /** Keeps the client's answers in progress and the part they are on (silent: saved while they answer). */
  saveDraft(assignmentId: string, answers: any[], sectionId: string | null): Observable<FormAssignment> {
    return this.http.put<FormAssignment>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}/draft`, { answers, sectionId }, {
      headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' },
    });
  }

  hardDelete(assignmentId: string): Observable<void> {
    // The page says what went wrong (G5: a check-in holding answers is refused with its message).
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(assignmentId)}/hard`, {
      headers: { 'X-Skip-Toast': 'true' },
    });
  }
}
