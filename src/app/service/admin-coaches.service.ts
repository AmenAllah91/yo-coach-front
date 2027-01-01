import { CoachOnboardingState } from '../models/coach-onboarding.model';
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '@env/environment';

export interface AdminCoach {
  id: string;
  name: string;
  email: string;
  registeredAt: string | null;
  accountStatus: string;
  trialStatus: string;
  activeClients: number;
  billingAvailable: boolean;
  clientLimitStatus?: string;
  accountHistory?: CoachAccountEvent[];
  /** Founding Coach badge (2026-12-18). */
  foundingCoach?: boolean;
  foundingCoachSince?: string | null;
  foundingCoachBy?: string | null;
  /** N° of the Founding Coach (7 → « N° 007 »). */
  foundingCoachNumber?: number | null;
  /** Test account (2026-12-18): never counted in the Founding Coach numbers. */
  testAccount?: boolean;
  /** Activité des coachs (2026-12-28): the last visit, site (WEB) or phone (APP), and the visits of the last 7 days. */
  lastSeenAt?: string | null;
  lastSeenChannel?: 'WEB' | 'APP' | null;
  visits7Days?: number;
  subscription: {
    subscriptionId: number | null;
    status: string | null;
    planId: number | null;
    planName: string | null;
    maxActiveClients: number | null;
    trialEndsAt: string | null;
    trialDaysLeft: number | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    billingCycle?: string | null;
    trialStartedAt?: string | null;
    trialMaxClients?: number | null;
    planMaxClients?: number | null;
    currentPeriodStart?: string | null;
    complimentary?: boolean;
    complimentaryId?: number;
    complimentaryPlanId?: number;
    complimentaryPlanName?: string;
    complimentaryStartsAt?: string;
    complimentaryEndsAt?: string | null;
    readOnly?: boolean;
    timeZone?: string;
    openInvoiceId?: number | null;
    /** No automatic cut-off before this instant (admin deferral or extra days after a payment incident). */
    cutoffDeferredUntil?: string | null;
    paymentIncident?: boolean;
  } | null;
}
export interface CoachPage {
  content: AdminCoach[];
  totalElements: number;
  page: number;
  size: number;
  billingAvailable: boolean;
  plans: { id: number; name: string }[];
}
/** The number a coach would get (null: test account), and how many Founding Coaches would move back one place. */
export interface FoundingPreview { number: number | null; test: boolean; already: boolean; movedBack: number; }
export interface CoachFilters { search: string; account: string; trial: string; planId: string; usage?: string; founding?: string;
  /** 2026-12-28: '' = newest sign-up first, LAST_SEEN, TRIAL_END. */
  sort?: string; page: number; size: number; }
export interface CoachInvoice {
  id: number; amount: number; currency: string; status: string; invoiceDate: string | null;
  dueDate: string | null; planName: string | null;
  events: { id: number; eventType: string; occurredAt: string }[] | null;
}
export type CoachAccountAction = 'ACTIVATE' | 'BLOCK' | 'UNBLOCK' | 'DISABLE';
export interface SubscriptionAdminEvent {id:number;subscriptionId:number;action:string;actor:string;reason:string;occurredAt:string;
  oldPlanId:number;oldPlanName:string;newPlanId:number;newPlanName:string;oldTrialEnd:string|null;newTrialEnd:string|null;status:string;
  oldDeferredUntil?:string|null;newDeferredUntil?:string|null;}
export interface CoachAccountEvent {
  action: CoachAccountAction; previousStatus: string; status: string; reason: string | null;
  note: string | null; occurredAt: string; actor: string | null;
}

export interface CoachDiagnostics {
  coach: AdminCoach; enabled:boolean; blocked:boolean; customerId:number|null; localSubscriptionId:number|null;
  archivedClients:number; pendingInvitations:number; remainingSlots:number|null;
  lastPayment:{id:number;subscriptionId:number;status:string;amount:number;currency:string;date:string|null;method:string|null;transactionId:string|null;paymentMethod:string|null}|null;
  paymentsAvailable:boolean; syncStatus:string; checkedAt:string;
  interpreted:{known:boolean;status:string|null;readOnly:boolean;brandingAllowed:boolean;maxActiveClients:number|null}|null;
  summary:{account:string;trial:string;subscription:string;payment:string;clientLimit:string;sync:string};
  issues:{code:string;severity:string}[]; historyAvailable:boolean; allowedActions:string[];
  complimentaryHistory:{id:number;planId:number;planName:string;startsAt:string;endsAt:string|null;revokedAt:string|null;reason:string;note:string|null;actor:string;revokedBy:string|null}[];
  diagnosticHistory:{action:string;actor:string;occurredAt:string}[];
  lastLogin:string|null;lastActivity:string|null;lastSync?:string|null;subscriptionEvents?:SubscriptionAdminEvent[];
}

/**
 * Features offered on top of the plan (2027-01-02): one yes / no feature given to one coach. status: ACTIVE (the coach
 * has it thanks to the gift), IN_PLAN (the plan already gives it), WAITING (no paid plan, trial or offered period now),
 * ENDED, REVOKED.
 */
export interface FeatureGiftAdmin {
  id: number; code: string; labelFr?: string | null; labelEn?: string | null; labelAr?: string | null;
  startsAt: string; endsAt: string | null; revokedAt: string | null; reason: string; note: string | null;
  actor: string | null; revokedBy: string | null; status: 'ACTIVE' | 'IN_PLAN' | 'WAITING' | 'ENDED' | 'REVOKED' | null;
}
/** A yes / no feature that may be offered, and whether the coach has it now (by the plan or a gift). */
export interface OfferableFeature {
  code: string; labelFr?: string | null; labelEn?: string | null; labelAr?: string | null; allowedNow: boolean; byGift: boolean;
}
export interface CoachFeatureGifts { gifts: FeatureGiftAdmin[]; features: OfferableFeature[]; noCustomer?: boolean; }
export interface FeatureGiftCommand {
  code: string; duration: string; amount: number | null; endDate: string | null; reason: string; note: string | null;
}

@Injectable({ providedIn: 'root' })
export class AdminCoachesService {
  private url = `${environment.baseApiUrl}/api/admin/coaches`;
  constructor(private http: HttpClient) {}
  list(filters: CoachFilters) {
    let params = new HttpParams().set('page', filters.page).set('size', filters.size);
    for (const key of ['search', 'account', 'trial', 'planId', 'usage', 'founding', 'sort'] as const) {
      if (filters[key]?.trim()) params = params.set(key, filters[key]!.trim());
    }
    return this.http.get<CoachPage>(this.url, { params });
  }
  /** The coach's sign-up answers (2026-12-17); null when the coach never opened the questions (204). */
  onboarding(id:string){return this.http.get<CoachOnboardingState|null>(`${this.url}/${encodeURIComponent(id)}/onboarding`);}
  diagnostics(id:string){return this.http.get<CoachDiagnostics>(`${this.url}/${encodeURIComponent(id)}/diagnostics`);}
  resync(id:string){return this.http.post<CoachDiagnostics>(`${this.url}/${encodeURIComponent(id)}/diagnostics/resync`,{});}
  offerAccess(id:string,command:object){return this.http.post(`${this.url}/${encodeURIComponent(id)}/complimentary`,command);}
  revokeAccess(id:string,grantId:number){return this.http.post(`${this.url}/${encodeURIComponent(id)}/complimentary/${grantId}/revoke`,{});}
  /** Features offered on top of the plan (2027-01-02). */
  featureGifts(id:string){return this.http.get<CoachFeatureGifts>(`${this.url}/${encodeURIComponent(id)}/feature-gifts`);}
  offerFeature(id:string,command:FeatureGiftCommand){return this.http.post<FeatureGiftAdmin>(`${this.url}/${encodeURIComponent(id)}/feature-gifts`,command);}
  revokeFeature(id:string,giftId:number){return this.http.post<FeatureGiftAdmin>(`${this.url}/${encodeURIComponent(id)}/feature-gifts/${giftId}/revoke`,{});}
  /** Marks or unmarks a test account (2026-12-18): the Founding Coach numbers are done again. */
  setTest(id: string, test: boolean) {
    return this.http.put<AdminCoach>(`${this.url}/${encodeURIComponent(id)}/test`, { test });
  }

  /** What giving the badge now would do (2026-12-18): the number the coach would get. Changes nothing. */
  foundingPreview(id: string) {
    return this.http.get<FoundingPreview>(`${this.url}/${encodeURIComponent(id)}/founding/preview`);
  }

  /** Gives or takes away the Founding Coach badge (2026-12-18). */
  setFounding(id: string, founding: boolean) {
    return this.http.put<AdminCoach>(`${this.url}/${encodeURIComponent(id)}/founding`, { founding });
  }
  detail(id: string) { return this.http.get<AdminCoach>(`${this.url}/${encodeURIComponent(id)}`); }
  invoices(id: string) { return this.http.get<CoachInvoice[]>(`${this.url}/${encodeURIComponent(id)}/invoices`); }
  changeAccount(id: string, command: {action: CoachAccountAction; expectedStatus: string; reason: string | null; note: string | null}) {
    return this.http.patch<AdminCoach>(`${this.url}/${encodeURIComponent(id)}/account`, command);
  }
  subscriptionHistory(id:string) {return this.http.get<SubscriptionAdminEvent[]>(`${this.url}/${encodeURIComponent(id)}/subscription/history`);}
  subscriptionChange(id:string,action:string,command:object) {return this.http.post<SubscriptionAdminEvent>(`${this.url}/${encodeURIComponent(id)}/subscription/${action}`,command);}
}
