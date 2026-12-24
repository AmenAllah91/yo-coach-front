import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type ClientTaskType = 'GENERAL' | 'CLIENT_PROGRESS' | 'BODY_METRICS' | 'FORM';
export type TaskStatus = 'UPCOMING' | 'DONE' | 'MISSED';
export type HabitUnit = 'TIMES' | 'MINUTES' | 'HOURS' | 'LITERS' | 'SERVINGS' | 'STEPS' | 'CUSTOM';

export interface ClientTaskPayload {
  id?: string;
  clientId: string;
  type: ClientTaskType;
  title: string;
  instructions?: string;
  date: string;
  reminderEnabled: boolean;
  reminderTime?: string;
  allowClientComment: boolean;
  formId?: string;
  formAssignmentId?: string;
  requestedPoses?: ('FRONT' | 'SIDE' | 'BACK')[];
  requestedMeasurements?: string[];
  /** « Répéter » (2026-12-23), on creation only: one task per date, 2 to 12 in all. */
  repeatEvery?: TaskRepeat;
  repeatCount?: number;
}

export type TaskRepeat = 'WEEK' | 'TWO_WEEKS' | 'MONTH';

/** « Mes habitudes » of the coach (2026-12-23). */
export interface HabitTemplate {
  id?: string;
  /** Who made it in a team (2026-12-24); null or absent: the head coach. */
  authorId?: string | null;
  name: string;
  instructions?: string;
  goalValue: number;
  unit: HabitUnit;
  customUnit?: string;
  repeatType: 'DAILY' | 'WEEKLY';
  weekDays: string[];
}

export interface HabitPayload {
  id?: string;
  clientId: string;
  name: string;
  /** « Pourquoi / comment » for the client (2026-12-23). */
  instructions?: string;
  goalValue: number | null;
  unit: HabitUnit;
  customUnit?: string;
  startDate: string;
  endDate?: string | null;
  repeatType: 'DAILY' | 'WEEKLY';
  weekDays: string[];
  reminderEnabled: boolean;
  reminderTime?: string;
  allowClientComment: boolean;
}

export interface TaskCalendarItem {
  id: string;
  occurrenceId: string;
  itemType: 'TASK' | 'HABIT';
  taskType?: ClientTaskType;
  title: string;
  instructions?: string;
  date: string;
  status: TaskStatus;
  completedValue?: number;
  goalValue?: number;
  unit?: HabitUnit;
  customUnit?: string;
  startDate?: string;
  endDate?: string;
  repeatType?: 'DAILY' | 'WEEKLY';
  weekDays?: string[];
  reminderEnabled: boolean;
  reminderTime?: string;
  allowClientComment: boolean;
  clientComment?: string;
  formId?: string;
  formAssignmentId?: string;
  requestedPoses?: ('FRONT' | 'SIDE' | 'BACK')[];
  requestedMeasurements?: string[];
  /** A repeated task (2026-12-23). */
  seriesId?: string;
  /** A habit: its scheduled days done in a row up to today (2026-12-23). */
  streak?: number;
}

export interface TaskCalendarResponse {
  items: TaskCalendarItem[];
  summary: { completionPercent: number; done: number; missed: number; upcoming: number };
}

@Injectable({ providedIn: 'root' })
export class ClientTasksService {
  private readonly url = `${environment.baseApiUrl}/api/client-tasks`;
  constructor(private http: HttpClient) {}

  /** `skipToast`: the caller says itself when the tasks cannot be read (no second, generic message). */
  calendar(clientId: string, from: string, to: string, skipLoader = false, skipToast = false): Observable<TaskCalendarResponse> {
    const params = new HttpParams().set('clientId', clientId).set('from', from).set('to', to);
    const headers: Record<string, string> = {};
    if (skipLoader) headers['X-Skip-Loader'] = 'true';
    if (skipToast) headers['X-Skip-Toast'] = 'true';
    return this.http.get<TaskCalendarResponse>(`${this.url}/calendar`, { params, headers });
  }
  createTask(value: ClientTaskPayload) { return this.http.post<ClientTaskPayload>(this.url, value, { headers: { 'X-Skip-Loader': 'true' } }); }
  updateTask(id: string, value: ClientTaskPayload) { return this.http.put<ClientTaskPayload>(`${this.url}/${id}`, value, { headers: { 'X-Skip-Loader': 'true' } }); }
  /** `following`: a repeated task, this one and the next ones (2026-12-23). */
  deleteTask(id: string, following = false) {
    return this.http.delete<void>(`${this.url}/${id}`, { params: following ? { following: 'true' } : {}, headers: { 'X-Skip-Loader': 'true' } });
  }
  habitTemplates() { return this.http.get<HabitTemplate[]>(`${this.url}/habit-templates`, { headers: { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } }); }
  saveHabitTemplate(value: HabitTemplate) { return this.http.post<HabitTemplate>(`${this.url}/habit-templates`, value, { headers: { 'X-Skip-Loader': 'true' } }); }
  deleteHabitTemplate(id: string) { return this.http.delete<void>(`${this.url}/habit-templates/${id}`, { headers: { 'X-Skip-Loader': 'true' } }); }
  setTaskCompletion(id: string, completed: boolean) { return this.http.patch<void>(`${this.url}/${id}/completion`, { completed }); }
  commentTask(id: string, comment: string) { return this.http.patch<void>(`${this.url}/${id}/comment`, { comment }); }
  commentHabit(id: string, date: string, comment: string) {
    return this.http.patch<void>(`${this.url}/habits/${id}/occurrences/${date}/comment`, { comment });
  }
  createHabit(value: HabitPayload) { return this.http.post<HabitPayload>(`${this.url}/habits`, value, { headers: { 'X-Skip-Loader': 'true' } }); }
  /** « Arrêter » (2026-12-23): no day from today on, the days already lived stay. */
  stopHabit(id: string) { return this.http.post<void>(`${this.url}/habits/${id}/stop`, {}, { headers: { 'X-Skip-Loader': 'true' } }); }
  updateHabit(id: string, value: HabitPayload) { return this.http.put<HabitPayload>(`${this.url}/habits/${id}`, value, { headers: { 'X-Skip-Loader': 'true' } }); }
  deleteHabit(id: string) { return this.http.delete<void>(`${this.url}/habits/${id}`, { headers: { 'X-Skip-Loader': 'true' } }); }
  setHabitCompletion(id: string, date: string, completed: boolean, completedValue?: number) {
    return this.http.patch<void>(`${this.url}/habits/${id}/occurrences/${date}/completion`, { completed, completedValue });
  }
}
