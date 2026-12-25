import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { DocumentService } from '../../../service/document.service';
import { CoachLandingPreviewComponent } from '../coach-landing-preview/coach-landing-preview.component';
import { PAGE_LANGUAGES, PageLanguage } from '../models/page-language';
import { PhotoPalette, dominantColors, palettesFromColors, readImagePixels } from '../models/photo-palette';
import {
  WizardAnswers, WizardAudience, WizardLocation, WizardSpecialty, WizardTexts, WizardTone, buildWizardTexts, suggestedOffers,
} from '../models/website-wizard-texts';
import { WizardLook, wizardLooks } from '../models/website-wizard-looks';
import { WEBSITE_PHOTO_PICK_LIMIT, WEBSITE_PHOTO_SEND_LIMIT, shrinkWebsitePhoto } from '@shared/website-photo';

export type WizardStep = 'photos' | 'about' | 'choose' | 'publish';

interface Pair { before: string; after: string; }
interface Diploma { image: string; title: string; }

/** What the assistant gives the builder. */
export interface WizardResult {
  /** Only the photos were asked (the coach came from ChatGPT / Claude, who writes the texts). */
  photosOnly: boolean;
  publish: boolean;
  photo: string;
  logo: string;
  diplomas: Diploma[];
  pairs: Pair[];
  fullName?: string;
  language?: PageLanguage;
  texts?: WizardTexts;
  look?: WizardLook;
  socialLinks?: { instagram: string; facebook: string; tiktok: string; whatsapp: string };
}

/**
 * Website assistant (2026-12-20): « Mon site en 5 minutes ». Photos, a few questions with choices to click, three
 * finished sites to choose from, publish. Ready-made texts (no AI); the coach's linked ChatGPT / Claude is offered
 * for the ones who prefer to talk. Everything can be changed afterwards in the builder.
 */
@Component({
  selector: 'app-website-wizard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, FeatherModule, CoachLandingPreviewComponent],
  templateUrl: './website-wizard.component.html',
  styleUrls: ['./website-wizard.component.scss'],
})
export class WebsiteWizardComponent implements OnInit {
  @Input() language: PageLanguage = 'fr';
  @Input() fullName = '';
  @Input() photo = '';
  @Input() logo = '';
  @Input() hasSite = false;
  /** Opened from ChatGPT / Claude's link: only the photos. */
  @Input() photosOnly = false;
  @Input() publicAddress = '';
  @Output() finished = new EventEmitter<WizardResult>();
  @Output() closed = new EventEmitter<void>();

  readonly specialties: WizardSpecialty[] = ['WEIGHT_LOSS', 'MUSCLE', 'FITNESS', 'SPORT', 'NUTRITION', 'YOGA_PILATES', 'OTHER'];
  readonly audiences: WizardAudience[] = ['WOMEN', 'MEN', 'EVERYONE', 'BEGINNERS', 'ATHLETES'];
  readonly locations: WizardLocation[] = ['ONLINE', 'GYM', 'BOTH'];
  readonly tones: WizardTone[] = ['FRIENDLY', 'MOTIVATING', 'SERIOUS', 'PREMIUM'];
  readonly languages = PAGE_LANGUAGES;
  readonly steps: WizardStep[] = ['photos', 'about', 'choose', 'publish'];
  static readonly MAX_OFFERS = 6;
  static readonly MAX_DIPLOMAS = 6;
  static readonly MAX_PAIRS = 4;

  readonly leadFields = { firstName: true, email: true, phone: true };
  step: WizardStep = 'photos';
  uploading = 0;
  uploadError = '';
  copied = false;

  diplomas: Diploma[] = [];
  pairs: Pair[] = [];
  answers: WizardAnswers = this.emptyAnswers();
  looks: WizardLook[] = [];
  texts: WizardTexts | null = null;
  chosen = 0;
  private palettes: PhotoPalette[] = [];
  private offersTouched = false;

  constructor(private documents: DocumentService, private translate: TranslateService) {}

  ngOnInit(): void {
    this.answers.language = this.language;
    this.answers.fullName = this.fullName;
    if (this.photo) this.readPalettes(this.photo);
  }

  get stepNumber(): number { return this.steps.indexOf(this.step) + 1; }
  get visibleSteps(): WizardStep[] { return this.photosOnly ? ['photos'] : this.steps; }

  // ---------- Photos ----------

  onPhoto(event: Event): void {
    const file = this.pick(event);
    if (!file) return;
    this.readPalettes(file);
    this.upload(file, (url) => (this.photo = url));
  }

  onLogo(event: Event): void {
    const file = this.pick(event);
    if (file) this.upload(file, (url) => (this.logo = url));
  }

  onDiploma(event: Event): void {
    const file = this.pick(event);
    if (!file || this.diplomas.length >= WebsiteWizardComponent.MAX_DIPLOMAS) return;
    const diploma: Diploma = { image: '', title: '' };
    this.diplomas.push(diploma);
    this.upload(file, (url) => (diploma.image = url), () => this.diplomas.splice(this.diplomas.indexOf(diploma), 1));
  }

  removeDiploma(index: number): void { this.diplomas.splice(index, 1); }

  addPair(): void {
    if (this.pairs.length < WebsiteWizardComponent.MAX_PAIRS) this.pairs.push({ before: '', after: '' });
  }

  onPairImage(pair: Pair, side: 'before' | 'after', event: Event): void {
    const file = this.pick(event);
    if (file) this.upload(file, (url) => (pair[side] = url));
  }

  removePair(index: number): void { this.pairs.splice(index, 1); }

  get canAddDiploma(): boolean { return this.diplomas.length < WebsiteWizardComponent.MAX_DIPLOMAS; }
  get canAddPair(): boolean { return this.pairs.length < WebsiteWizardComponent.MAX_PAIRS; }

  // ---------- Questions ----------

  setSpecialty(value: WizardSpecialty): void {
    this.answers.specialty = value;
    // The ready offers follow the job until the coach changes one of them.
    if (!this.offersTouched) this.answers.offers = suggestedOffers(this.answers.language, value);
  }

  setLanguage(value: PageLanguage): void {
    this.answers.language = value;
    if (!this.offersTouched && this.answers.specialty) this.answers.offers = suggestedOffers(value, this.answers.specialty);
  }

  toggleAudience(value: WizardAudience): void {
    const list = this.answers.audience;
    if (value === 'EVERYONE') { this.answers.audience = list.includes('EVERYONE') ? [] : ['EVERYONE']; return; }
    const without = list.filter((x) => x !== 'EVERYONE' && x !== value);
    this.answers.audience = list.includes(value) ? without : [...without, value];
  }

  offerChanged(): void { this.offersTouched = true; }

  addOffer(): void {
    if (this.answers.offers.length >= WebsiteWizardComponent.MAX_OFFERS) return;
    this.offersTouched = true;
    this.answers.offers.push({ title: '', price: '', description: '' });
  }

  removeOffer(index: number): void {
    this.offersTouched = true;
    this.answers.offers.splice(index, 1);
  }

  get needsCity(): boolean { return this.answers.location === 'GYM' || this.answers.location === 'BOTH'; }

  /** What is still missing on the questions page (the button says it). */
  get aboutMissing(): string {
    const a = this.answers;
    if (!a.fullName.trim()) return 'WIZ_MISSING_NAME';
    if (!a.specialty || (a.specialty === 'OTHER' && !a.specialtyOther.trim())) return 'WIZ_MISSING_JOB';
    if (!a.audience.length) return 'WIZ_MISSING_CLIENTS';
    if (!a.location) return 'WIZ_MISSING_PLACE';
    if (!a.tone) return 'WIZ_MISSING_TONE';
    if (!a.offers.some((o) => o.title.trim())) return 'WIZ_MISSING_OFFER';
    return '';
  }

  copyPhrase(): void {
    const phrase = this.translate.instant('WIZ_AI_PHRASE');
    navigator.clipboard?.writeText(phrase).then(() => {
      this.copied = true;
      setTimeout(() => (this.copied = false), 2000);
    }).catch(() => {});
  }

  // ---------- Steps ----------

  next(): void {
    if (this.uploading) return;
    if (this.step === 'photos') {
      if (this.photosOnly) { this.finish(false); return; }
      this.step = 'about';
    } else if (this.step === 'about') {
      if (this.aboutMissing) return;
      this.makeLooks();
      this.step = 'choose';
    } else if (this.step === 'choose') {
      this.step = 'publish';
    }
  }

  back(): void {
    const index = this.steps.indexOf(this.step);
    if (index > 0) this.step = this.steps[index - 1];
  }

  /** Three new looks (and new sentences) with the same answers. */
  makeLooks(): void {
    this.texts = buildWizardTexts(this.answers);
    this.looks = wizardLooks(this.answers.tone, this.answers.specialty, this.palettes);
    this.chosen = 0;
    this.buildPreview();
  }

  choose(index: number): void { this.chosen = index; }

  finish(publish: boolean): void {
    const diplomas = this.diplomas.filter((d) => d.image);
    const pairs = this.pairs.filter((p) => p.before && p.after);
    if (this.photosOnly) {
      this.finished.emit({ photosOnly: true, publish: false, photo: this.photo, logo: this.logo, diplomas, pairs });
      return;
    }
    const a = this.answers;
    this.finished.emit({
      photosOnly: false, publish, photo: this.photo, logo: this.logo, diplomas, pairs,
      fullName: a.fullName.trim(), language: a.language, texts: this.texts!, look: this.looks[this.chosen],
      socialLinks: this.socialLinks(),
    });
  }

  close(): void { this.closed.emit(); }

  // ---------- Preview of a look ----------

  /** Built once per set of looks: the previews get the same objects (no redraw at every change). */
  preview: { profile: any; blocks: any[]; certificates: any[]; results: any[]; socialLinks: any; cta: any } | null = null;

  private buildPreview(): void {
    const t = this.texts!;
    const a = this.answers;
    this.preview = {
      profile: { image: this.photo, logo: this.logo, fullName: a.fullName, title: t.title, slogan: t.slogan, bio: t.bio },
      blocks: t.blocks.map((content, i) => ({ id: `b${i}`, type: 'text', content })),
      certificates: this.diplomas.filter((d) => d.image).map((d) => ({ image: d.image, title: d.title, organization: '', year: '' })),
      results: this.pairs.filter((p) => p.before && p.after).map((p) => ({ beforeImage: p.before, afterImage: p.after, text: '' })),
      socialLinks: this.socialLinks(),
      cta: { enabled: true, label: t.ctaLabel },
    };
  }

  private socialLinks() {
    const a = this.answers;
    return {
      instagram: this.link(a.instagram, 'instagram.com'), facebook: this.link(a.facebook, 'facebook.com'),
      tiktok: this.link(a.tiktok, 'tiktok.com'), whatsapp: a.whatsapp.trim(),
    };
  }

  trackByIndex(index: number): number { return index; }

  cssImage(url: string): string { return url ? `url("${url.replace(/"/g, '%22')}")` : ''; }

  // ---------- Helpers ----------

  /** « @sara.fit » or « instagram.com/sara » become a full https link. */
  private link(value: string, host: string): string {
    const v = (value || '').trim();
    if (!v) return '';
    if (/^https:\/\//i.test(v)) return v;
    if (/^http:\/\//i.test(v)) return 'https://' + v.slice(7);
    // A full address (« instagram.com/sara », « www.facebook.com/sara »), else a name (« @sara.fit », « sara.fit »).
    if (v.includes('/')) return 'https://' + v.replace(/^\/+/, '');
    return `https://${host}/${v.replace(/^@/, '')}`;
  }

  private readPalettes(source: string | Blob): void {
    readImagePixels(source).then((pixels) => (this.palettes = palettesFromColors(dominantColors(pixels))))
      .catch(() => { /* the saved photo cannot be read: ready palettes are used */ });
  }

  private pick(event: Event): File | null {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    input.value = '';
    this.uploadError = '';
    if (!file) return null;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.uploadError = 'CONTACT_IMAGE_TYPE_ERROR';
      return null;
    }
    if (file.size > WEBSITE_PHOTO_PICK_LIMIT) {
      this.uploadError = 'CONTACT_IMAGE_SIZE_ERROR';
      return null;
    }
    return file;
  }

  private async upload(picked: File, done: (url: string) => void, failed?: () => void): Promise<void> {
    // Counted from now: the wizard waits while the photo is made lighter, then sent.
    this.uploading++;
    const file = await shrinkWebsitePhoto(picked);
    if (file.size > WEBSITE_PHOTO_SEND_LIMIT) {
      this.uploading--;
      this.uploadError = 'CONTACT_IMAGE_SIZE_ERROR';
      failed?.();
      return;
    }
    const extension = file.name.includes('.') ? `.${file.name.split('.').pop()}` : '';
    const stored = new File([file], `website-${Date.now()}-${Math.random().toString(36).slice(2, 10)}${extension}`,
      { type: file.type, lastModified: file.lastModified });
    const ownerId = sessionStorage.getItem('userId') || 'coach';
    this.documents.uploadFileInPath(stored, `coach-websites/${ownerId}`, true).subscribe({
      next: (url) => { this.uploading--; done(url); },
      error: () => { this.uploading--; this.uploadError = 'CONTACT_IMAGE_UPLOAD_ERROR'; failed?.(); },
    });
  }

  private emptyAnswers(): WizardAnswers {
    return {
      language: 'fr', fullName: '', specialty: '', specialtyOther: '', audience: [], location: '', city: '', tone: '',
      years: '', clients: '', offers: [], instagram: '', facebook: '', tiktok: '', whatsapp: '',
    };
  }
}
