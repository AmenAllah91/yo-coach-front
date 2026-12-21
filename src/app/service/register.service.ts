import { Injectable } from '@angular/core';
import {HttpClient, HttpErrorResponse} from "@angular/common/http";
import {Observable, throwError} from "rxjs";
import {catchError} from "rxjs/operators";
import {environment} from "@env/environment";
import {RegistrationUser} from '../models/subscription-onboarding.model';

export class RegistrationRequestError extends Error {
  /** code: stable code of the server (EMAIL_CODE_INVALID...); details: its other fields (attemptsLeft...). */
  constructor(message: string, readonly status: number, readonly code?: string,
              readonly details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'RegistrationRequestError';
  }
}

/** Email confirmation at sign-up (2026-12-06): who asks for a code, and the language of the email. */
export interface EmailCodeRequest {
  email: string;
  /** Checked with the address before the code is sent (username already taken). */
  login?: string;
  lang: string;
  /** A client invited by email: the server checks the address is the invited one (2026-12-21). */
  invitationToken?: string;
}

@Injectable({
  providedIn: 'root'
})
export class RegisterService {
  private baseUrl = environment.baseApiUrl + '/public/register';
  private emailCodeUrl = environment.baseApiUrl + '/public/email-code';
  constructor(private http: HttpClient) { }

  /**
   * Sends the 6-digit code to the address of the sign-up form; the code then goes with the sign-up ({@code emailCode}).
   * Errors are passed on as they come ({code, error, retryAfter} of the server).
   */
  sendEmailCode(request: EmailCodeRequest): Observable<void> {
    return this.http.post<void>(this.emailCodeUrl, request, { headers: { 'X-Skip-Toast': 'true' } });
  }

  registerUser(user: RegistrationUser): Observable<void> {
    // The sign-up page shows every refusal itself (wrong code, address taken...): no generic error popup on top.
    return this.http.post<void>(this.baseUrl, user, { headers: { 'X-Skip-Toast': 'true' } }).pipe(
      catchError((error: HttpErrorResponse) => this.handleError(error))
    );
  }

  private handleError(error: HttpErrorResponse) {
    let errorMessage = '';

    if (error.status === 409) {
      errorMessage = this.getApiMessage(error, 'A user with this username or email already exists.');
    } else if (error.error instanceof ErrorEvent) {
      errorMessage = `Erreur: ${error.error.message}`;
    } else {
      errorMessage = this.getApiMessage(error, `Erreur serveur: ${error.status}\nMessage: ${error.message}`);
    }

    const body = error.error && typeof error.error === 'object' && !(error.error instanceof ErrorEvent) ? error.error : {};
    const code = typeof body.code === 'string' ? body.code : undefined;
    return throwError(() => new RegistrationRequestError(errorMessage, error.status, code, body));
  }

  private getApiMessage(error: HttpErrorResponse, fallback: string): string {
    if (typeof error.error === 'string' && error.error.trim()) {
      return error.error;
    }
    if (error.error?.error && typeof error.error.error === 'string') {
      return error.error.error;
    }
    if (error.error?.errorMessage && typeof error.error.errorMessage === 'string') {
      return error.error.errorMessage;
    }
    if (error.error?.message && typeof error.error.message === 'string') {
      return error.error.message;
    }
    return fallback;
  }
}
