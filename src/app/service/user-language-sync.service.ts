import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TranslateService } from '@ngx-translate/core';
import { environment } from '@env/environment';
import { AppLang, normalizeLang, storedLang } from '@shared/i18n/app-lang';

const LAST_SENT_KEY = 'userLangSent';

/** True when this language still has to be told to the server (not the one sent last in this session). */
export function langToSend(lang: string | null | undefined, lastSent: string | null | undefined): AppLang | null {
  const code = normalizeLang(lang);
  return code === lastSent ? null : code;
}

/**
 * The signed-in user's language on the server (CE PUT /api/user/language, 2026-12-22): e-mails and notifications are
 * written in it. Sent after sign-in and on every change; fire and forget, once per language in a row per session.
 */
@Injectable({ providedIn: 'root' })
export class UserLanguageSyncService {
  private started = false;

  constructor(private http: HttpClient, private translate: TranslateService) {}

  /** Called once the user is signed in. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.send(this.translate.currentLang || storedLang());
    this.translate.onLangChange.subscribe((event) => this.send(event.lang));
  }

  private send(lang: string): void {
    let lastSent: string | null = null;
    try {
      lastSent = sessionStorage.getItem(LAST_SENT_KEY);
    } catch { /* no storage: send anyway */ }
    const code = langToSend(lang, lastSent);
    if (!code) return;
    try {
      sessionStorage.setItem(LAST_SENT_KEY, code);
    } catch { /* ignore */ }
    this.http.put(`${environment.baseApiUrl}/api/user/language`, { language: code },
      { headers: { 'X-Skip-Loader': 'true' } }).subscribe({ error: () => undefined });
  }
}
