import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, of, shareReplay, tap, map, switchMap } from 'rxjs';
import { environment } from '@env/environment';
import { TeamSpaceService } from './team-space.service';
import {
  DEFAULT_INACTIVE_DAYS, DEFAULT_PROGRAM_WEEKS, DEFAULT_REST_SECONDS, inactiveDaysOf, programWeeksOf, restSecondsOf,
} from '@shared/models/coach-defaults';

export interface CoachSettingsConfig {
  id?: string;
  coachId?: string;

  nutrition: {
    fullMealPlan: boolean;
    macroPlanDaily: boolean;
    macroPlanMeal: boolean;
    defaultMeals: string;
    autoCreateMeals: boolean;

    /** Controls imported nutrition files (PDF / Excel) across the app. */
    nutritionFileEnabled?: boolean;
  };

  quickActions: {
    assignAfterNutrition: boolean;
    assignAfterWorkout: boolean;
    assignAfterCheckIn: boolean;
  };

  workout: {
    workoutSets: string;
    workoutReps: string;
    cardioSets: string;
    cardioMinutes: string;
    autoFillDefaults: boolean;

    /** Controls if the weight column/input is visible in workout program editors. */
    showExerciseWeight: boolean;

    /** Controls imported workout files (PDF / Excel) across the app. */
    workoutFileEnabled: boolean;

    /** « Repos entre les séries » of a new exercise, in seconds (2026-12-09; 60 when never chosen). */
    restSeconds?: number;
  };

  defaults: {
    language: string;
    weightUnit?: 'kg' | 'lbs';
    distanceUnit?: 'km' | 'miles';
    measurementUnit?: 'cm' | 'in';
    /** How the program editors open (workouts and nutrition); the coach can still switch on the editor's page. */
    programEditorView?: 'list' | 'calendar';
    /** « Durée d'un nouveau programme », in weeks: workout programs and nutrition plans (2026-12-09; 4 by default). */
    programWeeks?: number;
  };
  notifications: {
    enabled: boolean;
    workoutCompleted: boolean;
    measurementAdded: boolean;
    progressPictureAdded: boolean;
    messageReceived: boolean;
    checkInSubmitted: boolean;
    programEndingSoon: boolean;
    /** « Ahmed n'a rien fait depuis 7 jours » (2026-11-18). */
    clientInactive?: boolean;
    /** After how many days without activity a client is « inactif »: 3, 5, 7 or 14 (2026-12-09; 7 by default). */
    clientInactiveDays?: number;
  };
  publicProfile: CoachPublicProfile;
  /** Sent in the chat, in the coach's name, when a new client finishes the onboarding. "{prenom}": first name. */
  welcomeMessage: { enabled: boolean; text: string };
  /** « Rappels envoyés à vos clients »: the automatic reminders YoCoach sends to the clients (true = sent). */
  clientReminders: ClientRemindersSettings;
  /** The client's own « Mes rappels » (his settings, not the coach's): the reminders he receives on his phone. */
  myReminders: MyRemindersSettings;
}

/**
 * The reminders the server sends to the coach's clients on its own, between 08:00 and 21:00 (2026-12-09). Missing
 * from the server (older version) = all on. {@code taskOverdue} covers the tasks and the habits.
 */
export interface ClientRemindersSettings {
  workoutToday: boolean;
  workoutOverdue: boolean;
  nutritionOverdue: boolean;
  checkInOverdue: boolean;
  taskOverdue: boolean;
}

export const CLIENT_REMINDER_KEYS: (keyof ClientRemindersSettings)[] =
  ['workoutToday', 'workoutOverdue', 'nutritionOverdue', 'checkInOverdue', 'taskOverdue'];

/** Each reminder on unless the server says it is off. */
export function normalizeClientReminders(value: Partial<ClientRemindersSettings> | null | undefined): ClientRemindersSettings {
  const result = {} as ClientRemindersSettings;
  for (const key of CLIENT_REMINDER_KEYS) result[key] = value?.[key] !== false;
  return result;
}

/**
 * « Mes rappels » of a client (2026-12-09): the reminders he receives on his phone. Missing from the server (older
 * version) = all on; always sent when saving. The coach's messages, a new check-in he sends and his « Relancer » are
 * not affected. {@code tasks} covers the tasks and the habits.
 */
export interface MyRemindersSettings {
  workouts: boolean;
  nutrition: boolean;
  checkIns: boolean;
  tasks: boolean;
}

export const MY_REMINDER_KEYS: (keyof MyRemindersSettings)[] = ['workouts', 'nutrition', 'checkIns', 'tasks'];

/** Each reminder on unless the server says it is off. */
export function normalizeMyReminders(value: Partial<MyRemindersSettings> | null | undefined): MyRemindersSettings {
  const result = {} as MyRemindersSettings;
  for (const key of MY_REMINDER_KEYS) result[key] = value?.[key] !== false;
  return result;
}

/**
 * « Un nouveau plan commence avec [N] repas par jour »: one number for the two stored fields. Without
 * {@code autoCreateMeals} the nutrition editors (web and mobile) create one empty meal, so that is 1.
 */
export function mealsPerNewDay(nutrition: { defaultMeals: string; autoCreateMeals: boolean }): number {
  if (!nutrition.autoCreateMeals) return 1;
  const value = Number(nutrition.defaultMeals);
  return Number.isInteger(value) && value > 0 ? value : 1;
}

/** Text proposed in Settings; also used by the server when the coach leaves the text blank. */
export const DEFAULT_WELCOME_MESSAGE =
  'Bienvenue {prenom} ! 🎉 Ravi de vous accompagner. Je regarde vos réponses et je reviens vers vous très vite 💪';
export const WELCOME_MESSAGE_MAX_LENGTH = 1000;

export interface CoachPublicProfile {
  professionalTitle: string;
  bio: string;
  specialties: string[];
  experience: string;
  certifications: string[];
  languages: string[];
  location: string;
  coachingType: string;
  instagramUrl: string;
  websiteUrl: string;
  photoUrl: string;
  photoVisible: boolean;
  introductionVisible: boolean;
  expertiseVisible: boolean;
  practicalDetailsVisible: boolean;
  socialLinksVisible: boolean;
}

export interface DemoWorkspaceStatus {
  active: boolean;
  clientCount: number;
  workoutProgramCount: number;
  nutritionProgramCount: number;
  checkInCount: number;
  messageCount: number;
  notificationCount: number;
}

export function normalizeDemoWorkspaceStatus(status: Record<string, any> | null): DemoWorkspaceStatus {
  const count = (current: string, legacy: string): number => {
    const value = Number(status?.[current] ?? status?.[legacy] ?? 0);
    return Number.isFinite(value) && value > 0 ? value : 0;
  };
  const result: DemoWorkspaceStatus = {
    active: status?.['active'] === true,
    clientCount: count('demoClients', 'clientCount'),
    workoutProgramCount: count('demoWorkoutPlans', 'workoutProgramCount'),
    nutritionProgramCount: count('demoMealPlans', 'nutritionProgramCount'),
    checkInCount: count('demoCheckIns', 'checkInCount'),
    messageCount: count('demoMessages', 'messageCount'),
    notificationCount: count('demoNotifications', 'notificationCount'),
  };
  result.active ||= Object.entries(status ?? {}).some(([key, value]) =>
    (key.startsWith('demo') && typeof value === 'number' && value > 0)) ||
    Object.entries(result).some(([key, value]) => key !== 'active' && Number(value) > 0);
  return result;
}

/** "Mes horaires": one day of the coach's working hours (1 = Monday … 7 = Sunday, times "HH:mm"). */
export interface WorkingHoursDay {
  day: number;
  open: boolean;
  start: string;
  end: string;
}

/** Working hours of a coach: information only (clients see them, nothing is blocked). */
export interface WorkingHours {
  enabled: boolean;
  timezone?: string;
  days: WorkingHoursDay[];
  /** Computed by the server in the coach's time zone. */
  availableNow?: boolean;
  /**
   * « Couper mes notifications en dehors de ces horaires » (2026-12-09): outside these hours the coach's notifications
   * stay in the app without ringing his phone. Only in the coach's own hours (absent from an older server: off).
   */
  quietNotifications?: boolean;
}

/** Translation keys of the short day names, Monday first (index = day - 1). */
export const WORKING_DAY_KEYS = ['DAY_MON', 'DAY_TUE', 'DAY_WED', 'DAY_THU', 'DAY_FRI', 'DAY_SAT', 'DAY_SUN'];

export function defaultWorkingHours(): WorkingHours {
  return {
    enabled: false,
    days: [1, 2, 3, 4, 5, 6, 7].map(day => ({ day, open: day <= 5, start: '09:00', end: '18:00' })),
    availableNow: true,
    quietNotifications: false,
  };
}

/** Open days grouped when consecutive days have the same hours: [{ from: 1, to: 5, start: '09:00', end: '18:00' }]. */
export function groupWorkingDays(hours: WorkingHours | null | undefined): { from: number; to: number; start: string; end: string }[] {
  const groups: { from: number; to: number; start: string; end: string }[] = [];
  const days = [...(hours?.days || [])].sort((a, b) => a.day - b.day);
  for (const d of days) {
    if (!d.open) continue;
    const last = groups[groups.length - 1];
    if (last && last.to === d.day - 1 && last.start === d.start && last.end === d.end) last.to = d.day;
    else groups.push({ from: d.day, to: d.day, start: d.start, end: d.end });
  }
  return groups;
}

/** Lines like "Lun – Ven : 09:00 – 18:00"; `dayLabel` gives the short name of a day (1 = Monday). */
export function formatWorkingHours(hours: WorkingHours | null | undefined, dayLabel: (day: number) => string): string[] {
  return groupWorkingDays(hours).map(g => {
    const days = g.from === g.to ? dayLabel(g.from) : `${dayLabel(g.from)} – ${dayLabel(g.to)}`;
    return `${days} : ${g.start} – ${g.end}`;
  });
}

/** The browser's copy of the settings: the account's own space, or `…:<head coach>` in a team space. */
export const COACH_SETTINGS_CACHE_KEY = 'coach-settings-config-cache';

export function coachSettingsCacheKey(teamOwnerId: string | null | undefined): string {
  return teamOwnerId ? `${COACH_SETTINGS_CACHE_KEY}:${teamOwnerId}` : COACH_SETTINGS_CACHE_KEY;
}

@Injectable({
  providedIn: 'root',
})
export class CoachSettingsService {
  private readonly apiBase = environment.baseApiUrl.replace(/\/$/, '');
  private readonly baseUrl = `${this.apiBase}/api/coach-settings`;
  private readonly demoWorkspaceUrl = `${this.apiBase}/api/demo-workspace`;
  /**
   * The settings kept in this browser for the next page load. Équipe 2026-12-29: one copy per space (a head coach's
   * space has his own settings): after a change of space the page never starts with the other space's settings.
   */
  private readonly cacheKey = coachSettingsCacheKey(TeamSpaceService.storedOwnerId());

  private cachedConfig: CoachSettingsConfig = this.loadCachedOrDefault();
  private readonly configSubject = new BehaviorSubject<CoachSettingsConfig>(this.cachedConfig);
  readonly configChanges$ = this.configSubject.asObservable();

  constructor(private http: HttpClient) {}

  /** Time of the last answer from the server, and the request in progress (shared by every caller). */
  private loadedAt = 0;
  private loading$: Observable<CoachSettingsConfig> | null = null;

  /**
   * The layout, the header, the sidebar and the page all ask for the settings when a page opens: they share one
   * request, and an answer under 30 s old is reused (a save here updates it at once).
   */
  loadConfig(skipLoader = false): Observable<CoachSettingsConfig> {
    if (Date.now() - this.loadedAt < 30000) return of(this.cachedConfig);
    this.loading$ ??= this.http.get<CoachSettingsConfig>(
      this.baseUrl,
      skipLoader ? { headers: { 'X-Skip-Loader': 'true' } } : {},
    ).pipe(
      tap({
        next: (config) => {
          this.cachedConfig = this.mergeWithDefaults(config);
          localStorage.setItem(this.cacheKey, JSON.stringify(this.cachedConfig));
          this.loadedAt = Date.now();
          this.configSubject.next(this.cachedConfig);
        },
        finalize: () => { this.loading$ = null; },
      }),
      map(() => this.cachedConfig),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.loading$;
  }

  /** Settings of another coach (client pages): one request per coach and minute, shared while it runs. */
  private readonly coachConfigs = new Map<string, { at: number; config$: Observable<CoachSettingsConfig> }>();

  getConfigForCoach(coachId: string, skipLoader = false): Observable<CoachSettingsConfig> {
    const known = this.coachConfigs.get(coachId);
    if (known && Date.now() - known.at < 60_000) return known.config$;
    const config$ = this.http
      .get<CoachSettingsConfig>(
        `${this.baseUrl}/coach/${coachId}`,
        skipLoader ? { headers: { 'X-Skip-Loader': 'true' } } : {},
      )
      .pipe(
        tap({ next: (config) => this.mergeWithDefaults(config), error: () => this.coachConfigs.delete(coachId) }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    this.coachConfigs.set(coachId, { at: Date.now(), config$ });
    return config$;
  }

  saveConfig(config: CoachSettingsConfig): Observable<CoachSettingsConfig> {
    const payload = this.mergeWithDefaults(config);

    return this.http.put<CoachSettingsConfig>(this.baseUrl, payload).pipe(
      tap((saved) => {
        this.coachConfigs.clear();
        this.cachedConfig = this.mergeWithDefaults(saved);
        localStorage.setItem(this.cacheKey, JSON.stringify(this.cachedConfig));
        this.loadedAt = Date.now();
        this.configSubject.next(this.cachedConfig);
      }),
    );
  }

  /** "Mes horaires" of the signed-in coach. */
  getWorkingHours(): Observable<WorkingHours> {
    return this.http.get<WorkingHours>(`${this.baseUrl}/working-hours`, { headers: { 'X-Skip-Loader': 'true' } });
  }

  saveWorkingHours(hours: WorkingHours): Observable<WorkingHours> {
    const payload: WorkingHours = {
      enabled: !!hours.enabled,
      timezone: hours.timezone,
      days: hours.days.map(d => ({ day: d.day, open: !!d.open, start: d.start, end: d.end })),
      quietNotifications: !!hours.quietNotifications,
    };
    return this.http.put<WorkingHours>(`${this.baseUrl}/working-hours`, payload).pipe(
      tap(() => this.coachHours.clear()),
    );
  }

  /** Working hours of another coach (client pages): kept one minute, so "available now" stays fresh. */
  private readonly coachHours = new Map<string, { at: number; hours$: Observable<WorkingHours> }>();

  getWorkingHoursForCoach(coachId: string): Observable<WorkingHours> {
    const known = this.coachHours.get(coachId);
    if (known && Date.now() - known.at < 60_000) return known.hours$;
    const hours$ = this.http
      .get<WorkingHours>(`${this.baseUrl}/coach/${coachId}/working-hours`, { headers: { 'X-Skip-Loader': 'true' } })
      .pipe(
        tap({ error: () => this.coachHours.delete(coachId) }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    this.coachHours.set(coachId, { at: Date.now(), hours$ });
    return hours$;
  }

  getDemoWorkspaceStatus(): Observable<DemoWorkspaceStatus> {
    // Background information on the settings page: no full-screen loader.
    return this.http.get<DemoWorkspaceStatus>(`${this.demoWorkspaceUrl}/status`, { headers: { 'X-Skip-Loader': 'true' } })
      .pipe(map(normalizeDemoWorkspaceStatus));
  }

  generateDemoWorkspace(): Observable<DemoWorkspaceStatus> {
    return this.http.post<DemoWorkspaceStatus>(`${this.demoWorkspaceUrl}/generate`, {}).pipe(map(normalizeDemoWorkspaceStatus));
  }

  resetDemoWorkspace(): Observable<DemoWorkspaceStatus> {
    return this.http.post<DemoWorkspaceStatus>(`${this.demoWorkspaceUrl}/reset`, {}).pipe(map(normalizeDemoWorkspaceStatus));
  }

  removeDemoWorkspace(): Observable<DemoWorkspaceStatus> {
    return this.http.delete(this.demoWorkspaceUrl).pipe(
      switchMap(() => this.getDemoWorkspaceStatus()),
      map(status => {
        if (status.active) throw new Error('Demo data remains. Please retry removal.');
        return status;
      }),
    );
  }

  getConfig(): CoachSettingsConfig {
    return this.cachedConfig;
  }

  getDefaultConfig(): CoachSettingsConfig {
    return {
      nutrition: {
        fullMealPlan: true,
        macroPlanDaily: true,
        macroPlanMeal: true,
        defaultMeals: '3',
        autoCreateMeals: true,

      nutritionFileEnabled: true,},
      quickActions: {
        assignAfterNutrition: true,
        assignAfterWorkout: true,
        assignAfterCheckIn: true,
      },
      workout: {
        workoutSets: '4',
        workoutReps: '12',
        cardioSets: '3',
        cardioMinutes: '20',
        autoFillDefaults: true,
        showExerciseWeight: true,
        workoutFileEnabled: true,
        restSeconds: DEFAULT_REST_SECONDS,
      },
      defaults: {
        language: 'French',
        weightUnit: 'kg',
        distanceUnit: 'km',
        measurementUnit: 'cm',
        programEditorView: 'list',
        programWeeks: DEFAULT_PROGRAM_WEEKS,
      },
      notifications: {
        enabled: true,
        workoutCompleted: true,
        measurementAdded: true,
        progressPictureAdded: true,
        messageReceived: true,
        checkInSubmitted: true,
        programEndingSoon: true,
        clientInactive: true,
        clientInactiveDays: DEFAULT_INACTIVE_DAYS,
      },
      publicProfile: {
        professionalTitle: '', bio: '', specialties: [], experience: '',
        certifications: [], languages: [], location: '', coachingType: '',
        instagramUrl: '', websiteUrl: '', photoUrl: '', photoVisible: true,
        introductionVisible: true, expertiseVisible: true,
        practicalDetailsVisible: true, socialLinksVisible: true,
      },
      welcomeMessage: { enabled: false, text: '' },
      clientReminders: normalizeClientReminders(null),
      myReminders: normalizeMyReminders(null),
    };
  }

  getWeightUnit(): 'kg' | 'lbs' {
    return this.getConfig().defaults.weightUnit === 'lbs' ? 'lbs' : 'kg';
  }

  getDistanceUnit(): 'km' | 'miles' {
    return this.getConfig().defaults.distanceUnit === 'miles' ? 'miles' : 'km';
  }

  getMeasurementUnit(): 'cm' | 'in' {
    return this.getConfig().defaults.measurementUnit === 'in' ? 'in' : 'cm';
  }

  /** Settings › Preferences: the view a program editor opens with (« Liste » unless the coach chose « Calendrier »). */
  getProgramEditorView(): 'list' | 'calendar' {
    return this.getConfig().defaults.programEditorView === 'calendar' ? 'calendar' : 'list';
  }

  /** Settings › Preferences: the weeks a new workout program or nutrition plan starts with (4 unless chosen). */
  getProgramWeeks(): number {
    return programWeeksOf(this.getConfig().defaults.programWeeks);
  }

  /** Settings › Preferences: the rest between the sets of a new exercise, in seconds (60 unless chosen). */
  getRestSeconds(): number {
    return restSecondsOf(this.getConfig().workout.restSeconds);
  }

  /** Settings › Notifications: after how many days without activity a client is « inactif » (7 unless chosen). */
  getInactiveDays(): number {
    return inactiveDaysOf(this.getConfig().notifications.clientInactiveDays);
  }

  convertWeightFromKg(value: number | null | undefined): number | null {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
    return this.getWeightUnit() === 'lbs' ? Number(value) * 2.2046226218 : Number(value);
  }

  convertWeightToKg(value: number | null | undefined): number | null {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
    return this.getWeightUnit() === 'lbs' ? Number(value) / 2.2046226218 : Number(value);
  }

  convertMeasurementFromCm(value: number | null | undefined): number | null {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
    return this.getMeasurementUnit() === 'in' ? Number(value) / 2.54 : Number(value);
  }

  convertMeasurementToCm(value: number | null | undefined): number | null {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
    return this.getMeasurementUnit() === 'in' ? Number(value) * 2.54 : Number(value);
  }

  formatNumber(value: number | null | undefined): string {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return '--';
    return Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  }

  formatWeight(valueKg: number | null | undefined): string {
    const converted = this.convertWeightFromKg(valueKg);
    return converted === null ? '--' : `${this.formatNumber(converted)} ${this.getWeightUnit()}`;
  }

  formatMeasurement(valueCm: number | null | undefined): string {
    const converted = this.convertMeasurementFromCm(valueCm);
    return converted === null ? '--' : `${this.formatNumber(converted)} ${this.getMeasurementUnit()}`;
  }

  getDefaultMealsCount(): number {
    const value = Number(this.getConfig().nutrition.defaultMeals);
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  getWorkoutSets(): number {
    const value = Number(this.getConfig().workout.workoutSets);
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  getWorkoutReps(): string {
    const value = String(this.getConfig().workout.workoutReps || '').trim();
    return value || '8';
  }

  getCardioSets(): number {
    const value = Number(this.getConfig().workout.cardioSets);
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  getCardioMinutes(): number {
    const value = Number(this.getConfig().workout.cardioMinutes);
    return Number.isFinite(value) && value > 0 ? value : 10;
  }

  shouldAutoFillWorkoutDefaults(): boolean {
    return this.getConfig().workout.autoFillDefaults;
  }

  shouldShowExerciseWeight(): boolean {
    return this.getConfig().workout.showExerciseWeight !== false;
  }

  shouldUseNutritionFiles(): boolean {
    return this.cachedConfig.nutrition.nutritionFileEnabled !== false;
  }

  shouldUseWorkoutFiles(): boolean {
    return this.getConfig().workout.workoutFileEnabled !== false;
  }

  canCreateFullMealPlan(): boolean {
    return this.getConfig().nutrition.fullMealPlan;
  }

  canCreateMacroDailyPlan(): boolean {
    return this.getConfig().nutrition.macroPlanDaily;
  }

  canCreateMacroEachMealPlan(): boolean {
    return this.getConfig().nutrition.macroPlanMeal;
  }

  canCreateAnyMacroPlan(): boolean {
    const config = this.getConfig();
    return config.nutrition.macroPlanDaily || config.nutrition.macroPlanMeal;
  }

  private loadCachedOrDefault(): CoachSettingsConfig {
    const cached = localStorage.getItem(this.cacheKey);

    if (!cached) {
      return this.getDefaultConfig();
    }

    try {
      return this.mergeWithDefaults(JSON.parse(cached));
    } catch {
      return this.getDefaultConfig();
    }
  }

  private mergeWithDefaults(config: Partial<CoachSettingsConfig>): CoachSettingsConfig {
    const defaults = this.getDefaultConfig();

    return {
      id: config.id,
      coachId: config.coachId,
      nutrition: {
        ...defaults.nutrition,
        ...(config.nutrition || {}),
      },
      quickActions: {
        ...defaults.quickActions,
        ...(config.quickActions || {}),
      },
      workout: {
        ...defaults.workout,
        ...(config.workout || {}),
        showExerciseWeight: (config.workout as any)?.showExerciseWeight !== false,
        workoutFileEnabled: (config.workout as any)?.workoutFileEnabled !== false,
        restSeconds: restSecondsOf((config.workout as any)?.restSeconds),
      },
      defaults: {
        ...defaults.defaults,
        ...(config.defaults || {}),
        weightUnit: (config.defaults as any)?.weightUnit === 'lbs' ? 'lbs' : 'kg',
        distanceUnit: (config.defaults as any)?.distanceUnit === 'miles' ? 'miles' : 'km',
        measurementUnit: (config.defaults as any)?.measurementUnit === 'in' ? 'in' : 'cm',
        programEditorView: (config.defaults as any)?.programEditorView === 'calendar' ? 'calendar' : 'list',
        programWeeks: programWeeksOf((config.defaults as any)?.programWeeks),
      },
      notifications: {
        ...defaults.notifications,
        ...(config.notifications || {}),
        clientInactiveDays: inactiveDaysOf((config.notifications as any)?.clientInactiveDays),
      },
      publicProfile: {
        ...defaults.publicProfile,
        ...(config.publicProfile || {}),
        specialties: [...(config.publicProfile?.specialties || [])],
        certifications: [...(config.publicProfile?.certifications || [])],
        languages: [...(config.publicProfile?.languages || [])],
      },
      welcomeMessage: {
        enabled: config.welcomeMessage?.enabled === true,
        text: config.welcomeMessage?.text || '',
      },
      clientReminders: normalizeClientReminders(config.clientReminders),
      myReminders: normalizeMyReminders(config.myReminders),
    };
  }
}
