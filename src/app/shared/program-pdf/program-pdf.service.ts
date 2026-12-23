import { Injectable, Injector } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { AppThemeColorsService } from 'app/core/service/app-theme-colors.service';
import { AuthService } from 'app/config/auth.service';
import { AppLang, currentLang, normalizeLang } from '@shared/i18n/app-lang';
import { displayFullName } from '@shared/models/display-name';
import { planDate } from 'app/components/clients/shared/client-plan-utils';
import { workoutPdfDays } from 'app/components/clients/shared/workout-pdf';
import {
  PdfBrand, nutritionPdfDays, nutritionPdfHtml, openPdfWindow, pdfBrandColor, printInWindow, workoutPdfHtml,
} from './program-pdf';

export interface ProgramPdfOptions {
  /** The client's name on the cover (a client's program); none for a library program. */
  clientName?: string | null;
  /** The coach exports his own program: his name is read from his account when the plan does not carry it. */
  self?: boolean;
  /** Workout: the weight as the reader reads it (kg / lbs), and whether the weight column is shown. */
  weight?: (kg: number) => string;
  weightUnit?: string;
  showWeight?: boolean;
}

/**
 * « Exporter en PDF » / « Imprimer / enregistrer en PDF » of a program built in YoCoach (audit 2026-12-23): the
 * coach's brand (color and logo of his app, else the YoCoach blue and his name), then the browser's print window.
 */
@Injectable({ providedIn: 'root' })
export class ProgramPdfService {
  // Read when a PDF is made only: the pages that hold the button do not need the account nor the theme to open.
  constructor(private injector: Injector) {}

  private get themes(): AppThemeColorsService { return this.injector.get(AppThemeColorsService); }
  private get auth(): AuthService { return this.injector.get(AuthService); }

  /** The language shown (the one of the translations, else the one kept in the page). */
  get lang(): AppLang {
    const translate = this.injector.get(TranslateService, null);
    return normalizeLang(translate?.currentLang || currentLang());
  }

  /** Opened on the click itself; null when the browser blocked it (the caller says so). */
  openWindow(): Window | null { return openPdfWindow(); }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async brand(plan: any, self = false): Promise<PdfBrand> {
    // No theme (none chosen, or not readable): the YoCoach blue and the coach's name.
    let theme: { primary?: string; mobileLogoUrl?: string } | null = null;
    try {
      theme = this.themes.currentSnapshot ?? await firstValueFrom(this.themes.getCurrent(true));
    } catch {
      theme = null;
    }
    const coach = plan?.coach || {};
    let coachName = displayFullName(coach.firstName || coach.firstname, coach.lastName || coach.lastname) || '';
    if (!coachName && self) {
      try {
        const me = await this.auth.getCurrentUserDetails();
        coachName = displayFullName(me?.firstName, me?.lastName) || '';
      } catch { /* no name: the logo or nothing */ }
    }
    return { color: pdfBrandColor(theme?.primary), logoUrl: theme?.mobileLogoUrl || null, coachName };
  }

  /** Stored date of the day, else start + day number - 1; null in a library program (« Jour 3 »). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private dayDate(plan: any, day: any, index: number): Date | null {
    const own = planDate(day?.date);
    if (own) return own;
    const start = planDate(plan?.startDate);
    if (!start) return null;
    const number = Number(day?.dayNumber) > 0 ? Number(day.dayNumber) : index + 1;
    return new Date(start.getFullYear(), start.getMonth(), start.getDate() + number - 1);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async workoutHtml(plan: any, options: ProgramPdfOptions = {}): Promise<string> {
    const lang = this.lang;
    const brand = await this.brand(plan, options.self);
    const daysOf = plan?.workoutDays || [];
    const days = workoutPdfDays(plan, {
      fr: lang === 'fr',
      lang,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      dateOf: (day: any) => this.dayDate(plan, day, daysOf.indexOf(day)),
      weight: options.weight ?? (kg => `${Math.round(kg * 10) / 10}`),
      showWeight: options.showWeight !== false,
    });
    return workoutPdfHtml({
      lang, brand, days,
      name: String(plan?.name || ''),
      description: plan?.details || plan?.description || '',
      clientName: options.clientName,
      start: planDate(plan?.startDate),
      end: planDate(plan?.stoppedAt || plan?.endDate),
      showWeight: options.showWeight !== false,
      weightUnit: options.weightUnit || 'kg',
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async nutritionHtml(plan: any, options: ProgramPdfOptions = {}): Promise<string> {
    const lang = this.lang;
    const brand = await this.brand(plan, options.self);
    const daysOf = plan?.mealDays || [];
    return nutritionPdfHtml({
      lang, brand,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      days: nutritionPdfDays(plan, (day: any) => this.dayDate(plan, day, daysOf.indexOf(day))),
      name: String(plan?.name || ''),
      description: plan?.details || plan?.description || '',
      clientName: options.clientName,
      start: planDate(plan?.startDate),
      end: planDate(plan?.stoppedAt || plan?.endDate),
    });
  }

  /** Writes the page in the window opened on the click, then prints it. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async print(win: Window, kind: 'workout' | 'nutrition', plan: any, options: ProgramPdfOptions = {}): Promise<void> {
    const html = kind === 'workout' ? await this.workoutHtml(plan, options) : await this.nutritionHtml(plan, options);
    printInWindow(win, html);
  }

  /** The client's name as written on the cover. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  clientNameOf(plan: any, fallback = ''): string {
    const client = plan?.client || {};
    return displayFullName(client.firstName || client.firstname, client.lastName || client.lastname) || fallback;
  }
}
