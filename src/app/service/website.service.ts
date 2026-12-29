import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {environment} from "@env/environment";
import { SocialLinks, StatItem, WebsiteDesign } from 'app/components/website/models/website-design';
import { PageLanguage } from 'app/components/website/models/page-language';

export interface CoachWebsiteLead {
  id: string;
  websiteId: string;
  coachId: string;
  slug: string;
  firstName?: string;
  lastName?: string;
  email: string;
  phone?: string;
  message?: string;
  sourceType?: LeadSource;
  status?: LeadStatus;
  sourceTheme?: string;
  createdAt: string;
  /** Answers to the contact form's questions, in order (2026-12-21). */
  answers?: LeadAnswer[] | null;
}

/** A visitor's answer to one question, as the question was when they answered. */
export interface LeadAnswer {
  questionId: string;
  label: string;
  type: string;
  /** YES / NO for yes-no, a number for a rating, several for several choices. */
  values: string[];
  highlight: boolean;
  /** A rating's top (5 or 10); null for older answers, out of 10. */
  scaleMax?: number | null;
}

export type LeadStatus = 'NEW' | 'INVITED' | 'DECLINED';
export type LeadSource = 'COACH_WEBSITE' | 'CONTACT_FORM';

/** Counters of the whole inbox, whatever the current search. */
export interface CoachWebsiteLeadSummary {
  total: number;
  newCount: number;
  invited: number;
  declined: number;
  website: number;
  contactForm: number;
}

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
  first: boolean;
  last: boolean;
}

/** Sent by a visitor of a coach website: every field is optional, but an email or a phone is required. */
export interface CoachWebsiteLeadPayload {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  message?: string;
  website?: string;
}

/** DNS check of the coach's own domain, as answered by the API. */
export interface CustomDomainCheck {
  domain: string;
  ownershipVerified: boolean;
  pointsToPlatform: boolean;
  status: 'PENDING' | 'VERIFIED';
}

export interface CoachWebsitePayload {
  slug: string;
  /** Id of the design preset the coach started from (old sites: elegance | dynamic | trust | serenity). */
  themeKey: string;
  themeName: string;

  design: WebsiteDesign;
  socialLinks: SocialLinks;
  stats: StatItem[];
  /** The coach's own domain (apex, without www); empty when the site only uses the slug. */
  customDomain: string;
  /** Meta (Facebook) Pixel id, digits only; empty when the coach does not use one. */
  metaPixelId?: string;
  /** Language of the page's fixed labels (buttons, form fields), chosen by the coach. */
  language: PageLanguage;

  descriptionBlocks: Array<{
    id: string;
    type: 'text' | 'heading' | 'image';
    content: string;
  }>;

  profile: {
    image: string;
    fullName: string;
    title: string;
    slogan: string;
    bio: string;
  };

  video: {
    url: string;
  };

  announcement: {
    enabled: boolean;
    message: string;
    bgColor: string;
    textColor: string;
  };

  cta: {
    enabled: boolean;
    label: string;
    sticky: boolean;
  };

  leadFields: {
    firstName: boolean;
    lastName: boolean;
    email: boolean;
    phone: boolean;
    buttonLabel: string;
  };

  colors: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    text: string;
    announcementBg: string;
    announcementText: string;
  };

  results: Array<{
    beforeImage: string;
    afterImage: string;
    text: string;
  }>;

  services: Array<{
    image: string;
    title: string;
    price: string;
    description: string;
  }>;

  certificates: Array<{
    image: string;
    title: string;
    organization: string;
    year: string;
  }>;

  testimonials: Array<{
    author: string;
    rating: number;
    text: string;
  }>;

  /** Lot 2 (2026-12-20): « Questions fréquentes ». */
  faq: Array<{ question: string; answer: string }>;

  published: boolean;
}
/** IA-20: the coach's answers for the AI website (fixed codes, a few short texts, nothing personal). */
export interface WebsiteAiDraftRequest {
  specialty: 'WEIGHT_LOSS' | 'MUSCLE' | 'FITNESS' | 'SPORT' | 'NUTRITION' | 'YOGA_PILATES' | 'OTHER';
  specialtyOther?: string | null;
  audience: ('WOMEN' | 'MEN' | 'EVERYONE' | 'BEGINNERS' | 'ATHLETES')[];
  location: 'ONLINE' | 'GYM' | 'BOTH';
  city?: string | null;
  style: 'SERIOUS' | 'FRIENDLY' | 'MOTIVATING' | 'PREMIUM';
  language: PageLanguage;
  yearsExperience?: number | null;
  clientsCoached?: number | null;
  prices?: string | null;
}
/** IA-20: what the AI proposes. Never photos, testimonials, certificates, results, social links or domain. */
export interface WebsiteAiDraft {
  title: string; slogan: string; bio: string;
  services: { title: string; description: string; price: string }[];
  ctaLabel: string; descriptionBlocks: string[]; preset: string;
}

/**
 * Website by ChatGPT / Claude (2026-12-20): the draft the coach's linked AI prepared. Nothing is online before the
 * coach applies it in the builder and saves. slug: proposed address, only for a coach without a saved site.
 */
export interface WebsiteAssistantDraft extends WebsiteAiDraft {
  /** Lot 2: the whole design chosen by the AI (on top of the preset). */
  design?: Partial<WebsiteDesign> | null;
  /** Lot 2: the AI's colors; null when the coach keeps theirs. */
  colors?: CoachWebsitePayload['colors'] | null;
  faq?: { question: string; answer: string }[] | null;
  /** Assistant (2026-12-20): only what the coach gave. */
  stats?: { value: string; label: string }[] | null;
  socialLinks?: Partial<SocialLinks> | null;
  videoUrl?: string | null;
  language?: string | null;
  slug?: string | null;
  createdAt?: string | null;
  /** Fenko (2026-12-25): photos the coach sent in the chat, put in their places (null = the page's photo stays). */
  profileImage?: string | null;
  logo?: string | null;
  heroImage?: string | null;
  /**
   * Fenko (2026-12-29): only this part of the page changed (top, about, services, faq, stats, links, look); null = the
   * whole website. The other fields hold the rest as it was.
   */
  part?: WebsiteDraftPart | null;
  /** The draft this one was made from (its createdAt); null = made from the saved website. */
  basedOn?: string | null;
}

/** The parts of the website Fenko can change alone (WebsitePartTool.PARTS). */
export type WebsiteDraftPart = 'top' | 'about' | 'services' | 'faq' | 'stats' | 'links' | 'look';

@Injectable({
  providedIn: 'root'
})
export class WebsiteService {
  private resourceUrl = environment.baseApiUrl + '/api/websites';
  private leadsUrl = environment.baseApiUrl + '/api/website-leads';

  constructor(private http: HttpClient) {}

  saveMyWebsite(payload: CoachWebsitePayload): Observable<any> {
    return this.http.post(`${this.resourceUrl}/me`, payload);
  }

  getMyWebsite(): Observable<any> {
    return this.http.get(`${this.resourceUrl}/me`);
  }

  getPublicWebsite(slug: string): Observable<any> {
    return this.http.get(`${this.resourceUrl}/public/${encodeURIComponent(slug)}`);
  }

  /** The site behind the host the visitor typed (slug.yo-coach.app or a coach's own domain). */
  resolvePublicWebsite(host: string): Observable<any> {
    const params = new HttpParams({ fromObject: { host } });
    return this.http.get(`${this.resourceUrl}/public/resolve`, { params });
  }

  /** IA-20: texts and design proposed by the AI (a draft: nothing is saved). Counted in the ai.website quota. */
  draftWithAi(answers: WebsiteAiDraftRequest): Observable<WebsiteAiDraft> {
    return this.http.post<WebsiteAiDraft>(`${this.resourceUrl}/me/ai-draft`, answers, { headers: { 'X-Skip-Loader': 'true' } });
  }

  /** Website by ChatGPT / Claude: the waiting draft, or null. */
  getAssistantDraft(): Observable<WebsiteAssistantDraft | null> {
    return this.http.get<WebsiteAssistantDraft | null>(`${this.resourceUrl}/me/assistant-draft`, { headers: { 'X-Skip-Loader': 'true' } });
  }

  /** Website by ChatGPT / Claude: the coach ignored the draft, or applied and saved it. */
  deleteAssistantDraft(): Observable<void> {
    return this.http.delete<void>(`${this.resourceUrl}/me/assistant-draft`, { headers: { 'X-Skip-Loader': 'true' } });
  }

  verifyCustomDomain(): Observable<CustomDomainCheck> {
    return this.http.post<CustomDomainCheck>(`${this.resourceUrl}/me/custom-domain/verify`, {}, { headers: { 'X-Skip-Loader': 'true' } });
  }

  submitPublicLead(slug: string, payload: CoachWebsiteLeadPayload): Observable<void> {
    return this.http.post<void>(`${this.leadsUrl}/public/${encodeURIComponent(slug)}`, payload);
  }

  getMyLeads(search = '', page = 0, size = 10, status: LeadStatus | '' = '', source: LeadSource | '' = ''): Observable<PageResponse<CoachWebsiteLead>> {
    const params = new HttpParams({ fromObject: { search, page, size, status, source } });
    return this.http.get<PageResponse<CoachWebsiteLead>>(`${this.leadsUrl}/me`, {
      params,
      headers: { 'X-Skip-Loader': 'true' }, // the leads page shows its own loading state
    });
  }

  /** The application a client sent before becoming one (by e-mail); null when none. */
  getApplicationByEmail(email: string): Observable<CoachWebsiteLead | null> {
    return this.http.get<CoachWebsiteLead | null>(`${this.leadsUrl}/me/application`, {
      headers: { 'X-Skip-Loader': 'true' },
      params: { email },
    });
  }

  getMyLeadsSummary(): Observable<CoachWebsiteLeadSummary> {
    return this.http.get<CoachWebsiteLeadSummary>(`${this.leadsUrl}/me/summary`, { headers: { 'X-Skip-Loader': 'true' } });
  }

  updateLeadStatus(id: string, status: LeadStatus): Observable<CoachWebsiteLead> {
    return this.http.patch<CoachWebsiteLead>(
      `${this.leadsUrl}/${encodeURIComponent(id)}/status?status=${status}`,
      {},
    );
  }
}
