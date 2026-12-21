import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import {
  OnboardingRequest,
  OnboardingResponse,
  ReferralCodeCheck,
  SubscriptionPlanDto
} from '../models/subscription-onboarding.model';

@Injectable({
  providedIn: 'root'
})
export class SubscriptionOnboardingService {
  private readonly publicUrl = `${environment.baseApiUrl}/public`;

  constructor(private http: HttpClient) {}

  /** skipLoader: the plans page shows its own loading line (as on yo-coach.app), not the app's full-screen loader. */
  getPlans(skipLoader = false): Observable<SubscriptionPlanDto[]> {
    const headers: Record<string, string> = { 'X-Skip-Toast': 'true' };
    if (skipLoader) headers['X-Skip-Loader'] = 'true';
    return this.http.get<SubscriptionPlanDto[]>(`${this.publicUrl}/subscription-plans`, { headers });
  }

  onboard(request: OnboardingRequest): Observable<OnboardingResponse> {
    return this.http.post<OnboardingResponse>(`${this.publicUrl}/onboarding`, request, {
      headers: { 'X-Skip-Toast': 'true' }
    });
  }

  /** AFF-10: checks a referral code; an error of the server means "not checked", never "invalid". */
  checkReferralCode(code: string): Observable<ReferralCodeCheck> {
    return this.http.get<ReferralCodeCheck>(`${this.publicUrl}/referral/code`, {
      params: { code },
      headers: { 'X-Skip-Toast': 'true' }
    });
  }
}
