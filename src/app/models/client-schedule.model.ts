export type ClientScheduleKind = 'ASSIGNED' | 'PLANNED';

export interface FormScheduleDto {
  frequency?: string;
  time?: string;
  daysOfWeek?: string[];
  biweeklyWeeks?: string;
  monthlyMode?: string;
  monthlyDay?: number;
  /** « Toutes les 2 semaines » counted from this day (yyyy-mm-dd, 2026-12-22). */
  startDate?: string | null;
}

export interface FormOptionDto {
  id?: string;
  label: string;
}

export interface FormQuestionDto {
  id: string;
  type: string;
  label: string;
  required: boolean;
  order?: number;
  options?: FormOptionDto[];
}

export interface ClientScheduleItemDto {
  kind: ClientScheduleKind;
  id: string;
  /** The client (« Programmés » lists every client's sends; CE 2026-12-09). */
  assigneeId?: string;
  formId: string;
  formTitle: string;
  dueAt: string;
  createdAt: string;
  source?: string;
  status?: string;
  schedule?: FormScheduleDto | null;
  questions?: FormQuestionDto[];
  /** Recurrence end (planned sends). */
  stopAt?: string | null;
  reminderEnabled?: boolean;
  /** "09:00:00" */
  reminderTime?: string | null;
  /** The client's zone (« America/Montreal », « Africa/Tunis » when unknown): send hours are the client's (2026-12-22). */
  timeZone?: string | null;
}

/** One of the client's next check-ins, not sent yet (CE GET /client-schedules/me/upcoming, 2026-12-09). */
export interface MyUpcomingCheckIn {
  formId: string;
  title: string;
  /** When it leaves (ISO instant). */
  sendAt: string;
}
