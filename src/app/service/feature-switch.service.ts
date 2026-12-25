import { Injectable, Injector, OnDestroy, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '@env/environment';

/**
 * Codes of the switches (CE FeatureSwitchService.SWITCHES). The server sends the codes under a switch turned off too
 * (« ai » off sends « ai.workout », « ai.nutrition »...), so one code is enough to check.
 */
export type FeatureSwitchCode =
  | 'ai'
  | 'ai.workout'
  | 'ai.nutrition'
  | 'ai.website'
  | 'ai.yomate'
  | 'feature.ai_connect'
  | 'feature.website'
  | 'feature.branding'
  | 'feature.contact_form'
  | 'feature.referral'
  | 'feature.video_call'
  | 'feature.client_payments'
  | 'signup.open'
  | 'site.open'
  | 'founding.coach'
  | 'app.force_update';

/** Admin list line (CE FeatureSwitchService.AdminView). */
export interface AdminFeatureSwitch {
  code: FeatureSwitchCode;
  /** The switch above it (« ai »), or null. */
  parent: FeatureSwitchCode | null;
  off: boolean;
  /** On, but turned off by the switch above it. */
  offByParent: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

/** How often a coach's page asks again (the server refuses a feature turned off at once anyway). */
export const FEATURE_SWITCH_REFRESH_MS = 5 * 60 * 1000;

/**
 * Feature switches (2026-12-11): what the admin turned off for every coach. The pages hide what is off: nothing about
 * the AI, the referral or the video calls shows while it is off. Unknown (not read yet, or the server did not answer) =
 * everything on, as before.
 */
@Injectable({ providedIn: 'root' })
export class FeatureSwitchService implements OnDestroy {
  private readonly base = `${environment.baseApiUrl}/api`;
  private readonly offCodes = signal<ReadonlySet<string>>(new Set());
  private timer: ReturnType<typeof setInterval> | null = null;
  private firstLoad: Promise<void> | null = null;
  /** 2026-12-20: true once the first answer came (or failed). Cards that would flash before it wait for it. */
  readonly loaded = signal(false);

  /** HttpClient taken when first needed: a page that only reads the switches never needs it (simpler tests). */
  constructor(private injector: Injector) {}

  private get http(): HttpClient {
    return this.injector.get(HttpClient);
  }

  /** True when the admin turned this feature off for every coach. Reads a signal: templates follow the changes. */
  isOff(code: FeatureSwitchCode): boolean {
    return this.offCodes().has(code);
  }

  isOn(code: FeatureSwitchCode): boolean {
    return !this.isOff(code);
  }

  /** Reads the switches now, then every {@link FEATURE_SWITCH_REFRESH_MS} (once signed in). */
  start(): void {
    if (!this.firstLoad) {
      this.firstLoad = this.refresh();
    }
    if (!this.timer) {
      this.timer = setInterval(() => this.refresh(), FEATURE_SWITCH_REFRESH_MS);
    }
  }

  /** Resolved once the first answer came (or failed): for a page opened by its address (the referral page). */
  whenLoaded(): Promise<void> {
    this.start();
    return this.firstLoad as Promise<void>;
  }

  refresh(): Promise<void> {
    return new Promise((resolve) => {
      this.http.get<{ off?: string[] }>(`${this.base}/feature-switches`).subscribe({
        next: (r) => {
          this.offCodes.set(new Set(Array.isArray(r?.off) ? r.off : []));
          this.loaded.set(true);
          resolve();
        },
        error: () => {
          // The last answer stays (a network problem never hides a feature that was on).
          this.loaded.set(true);
          resolve();
        },
      });
    });
  }

  /** For the tests and the admin page: the answer of the server, as if just read. */
  apply(off: string[]): void {
    this.offCodes.set(new Set(off));
    this.loaded.set(true);
  }

  adminList() {
    return this.http.get<AdminFeatureSwitch[]>(`${this.base}/admin/feature-switches`);
  }

  adminSet(code: FeatureSwitchCode, off: boolean) {
    return this.http.put<AdminFeatureSwitch[]>(`${this.base}/admin/feature-switches`, { code, off });
  }

  ngOnDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }
}
