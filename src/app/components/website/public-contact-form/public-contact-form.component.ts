import { CommonModule } from '@angular/common';
import { Component, inject, Input, OnChanges, OnDestroy, OnInit, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { CoachContactForm, ContactFormService } from 'app/service/contact-form.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LanguageService } from 'app/service/language.service';
import { loadMetaPixel, trackMetaPixelEvent } from '../models/meta-pixel';
import { PageLanguage, pageDirection, pageLanguage, pageTranslateProviders, usePageLanguage } from '../models/page-language';

export const CONTACT_LIMITS = { fullName: 100, email: 254, phone: 30, message: 2000 };
/** Same rule as the server: digits, spaces, ( ) . - and a leading +. */
const PHONE_PATTERN = /^\+?[0-9 ().-]{6,30}$/;

/**
 * Public page of a coach's contact form: a visitor leaves a name, an email and a message.
 * With `preview`, the same component renders a draft handed by the coach's editor instead of fetching by slug:
 * the editor's live preview is the real page, not a copy of it.
 * Its labels are in the form's language (chosen by the coach), through a TranslateService of its own: the preview
 * changes language without changing the coach's app.
 */
@Component({
  selector: 'app-public-contact-form',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule],
  providers: [pageTranslateProviders()],
  templateUrl: './public-contact-form.component.html',
  styleUrls: ['./public-contact-form.component.scss'],
})
export class PublicContactFormComponent implements OnInit, OnChanges, OnDestroy {
  readonly limits = CONTACT_LIMITS;

  /** Preview mode: renders `previewForm` inert, inside the coach's editor. */
  @Input() preview = false;
  @Input() previewForm: CoachContactForm | null = null;

  form: CoachContactForm | null = null;
  loading = true;
  submitting = false;
  submitted = false;
  error = '';

  lead = { fullName: '', email: '', phone: '', message: '', termsAccepted: false, website: '' };
  touched = { fullName: false, email: false, phone: false, message: false, terms: false };

  /** The app's service (the coach's language, or the visitor's): its copy of the language files is reused. */
  private readonly appTranslate = inject(TranslateService, { skipSelf: true });
  private readonly documentLang = document.documentElement.lang;

  constructor(
    private route: ActivatedRoute,
    private contactFormService: ContactFormService,
    private translate: TranslateService,
    private languageService: LanguageService,
    private title: Title,
  ) {
    // Until the form is known (or when it is not found): the visitor's language.
    usePageLanguage(this.translate, this.appTranslate, pageLanguage(this.languageService.getCurrentLanguage()));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.preview && changes['previewForm']) {
      this.form = this.previewForm;
      this.loading = false;
      this.showInFormLanguage();
    }
  }

  ngOnInit(): void {
    if (this.preview) {
      this.form = this.previewForm;
      this.loading = false;
      this.showInFormLanguage();
      return;
    }
    const slug = this.route.snapshot.paramMap.get('slug') || '';
    this.contactFormService.getPublic(slug).subscribe({
      next: (form) => {
        this.form = form;
        this.loading = false;
        this.showInFormLanguage();
        this.title.setTitle(`${form.coachName} · YoCoach`);
        loadMetaPixel(form.metaPixelId);
      },
      error: () => {
        this.error = this.translate.instant('CONTACT_FORM_NOT_AVAILABLE');
        this.loading = false;
      },
    });
  }

  ngOnDestroy(): void {
    if (!this.preview) document.documentElement.lang = this.documentLang;
  }

  /** Language of the form, also for the terms link: the visitor reads them in the language they are asked to accept. */
  get language(): PageLanguage {
    return pageLanguage(this.form?.language);
  }

  get direction(): 'rtl' | 'ltr' {
    return pageDirection(this.language);
  }

  private showInFormLanguage(): void {
    if (!this.form) return;
    const language = pageLanguage(this.form.language);
    usePageLanguage(this.translate, this.appTranslate, language);
    if (!this.preview) document.documentElement.lang = language;
  }

    /** Quoted so a URL containing parentheses keeps the CSS rule valid. */
  get coverStyle(): string {
    const url = this.form?.coverImage;
    return url ? `url("${url.replace(/"/g, '%22')}")` : '';
  }

  get coachInitials(): string {
    return (this.form?.coachName || '?').trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase();
  }

  private get trimmedName(): string { return this.lead.fullName.trim(); }
  private get trimmedEmail(): string { return this.lead.email.trim(); }
  private get trimmedMessage(): string { return this.lead.message.trim(); }
  private get trimmedPhone(): string { return this.lead.phone.trim(); }

  /** The coach chooses whether the form asks for a phone number, and whether it is required. */
  get phoneShown(): boolean { return !!this.form?.phoneShown; }
  get phoneRequired(): boolean { return this.phoneShown && !!this.form?.phoneRequired; }

  get fullNameError(): string {
    if (!this.trimmedName) return 'CONTACT_ERROR_NAME_REQUIRED';
    if (this.trimmedName.length > this.limits.fullName) return 'CONTACT_ERROR_NAME_LENGTH';
    return '';
  }

  get emailError(): string {
    if (!this.trimmedEmail) return 'CONTACT_ERROR_EMAIL_REQUIRED';
    if (this.trimmedEmail.length > this.limits.email) return 'CONTACT_ERROR_EMAIL_LENGTH';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.trimmedEmail)) return 'CONTACT_ERROR_EMAIL_INVALID';
    return '';
  }

  get phoneError(): string {
    if (!this.phoneShown) return '';
    if (!this.trimmedPhone) return this.phoneRequired ? 'CONTACT_ERROR_PHONE_REQUIRED' : '';
    if (!PHONE_PATTERN.test(this.trimmedPhone)) return 'CONTACT_ERROR_PHONE_INVALID';
    return '';
  }

  get messageError(): string {
    if (!this.trimmedMessage) return 'CONTACT_ERROR_MESSAGE_REQUIRED';
    if (this.trimmedMessage.length > this.limits.message) return 'CONTACT_ERROR_MESSAGE_LENGTH';
    return '';
  }

  get termsError(): string {
    return this.lead.termsAccepted ? '' : 'CONTACT_ERROR_TERMS';
  }

  get canSubmit(): boolean {
    return !this.fullNameError && !this.emailError && !this.phoneError && !this.messageError && !this.termsError && !this.submitting && !this.submitted;
  }

  submit(): void {
    if (!this.form || this.submitting || this.submitted) return;
    if (!this.canSubmit) {
      // Show every problem at once instead of a disabled button that does not say why.
      this.touched = { fullName: true, email: true, phone: true, message: true, terms: true };
      return;
    }
    this.submitting = true;
    this.error = '';
    this.contactFormService.submitLead(this.form.slug, {
      fullName: this.trimmedName,
      email: this.trimmedEmail,
      message: this.trimmedMessage,
      ...(this.phoneShown && this.trimmedPhone ? { phone: this.trimmedPhone } : {}),
      termsAccepted: this.lead.termsAccepted,
      website: this.lead.website,
    }).subscribe({
      next: () => {
        this.submitting = false;
        this.submitted = true;
        if (!this.preview) trackMetaPixelEvent('Lead');
      },
      error: (err) => {
        this.error = err?.status === 429 ? 'CONTACT_ERROR_TOO_MANY' : 'CONTACT_ERROR_SEND';
        this.submitting = false;
      },
    });
  }
}
