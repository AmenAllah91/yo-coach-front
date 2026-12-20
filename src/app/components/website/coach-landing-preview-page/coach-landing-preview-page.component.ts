import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { toWebsiteVideoEmbedUrl } from '../models/website-video';
import { CoachLandingPreviewComponent } from "../coach-landing-preview/coach-landing-preview.component";

/** Full-screen preview of the draft the builder handed over (nothing is sent to the server). */
@Component({
  selector: 'app-coach-landing-preview-page',
  standalone: true,
  imports: [CommonModule, TranslateModule, CoachLandingPreviewComponent],
  template: `
    <app-coach-landing-preview
      [themeKey]="data.themeKey"
      [themeName]="data.themeName"
      [language]="data.language"
      [profile]="data.profile"
      [videoEmbedUrl]="videoEmbedUrl"
      [announcement]="data.announcement"
      [cta]="data.cta"
      [leadFields]="data.leadFields"
      [colors]="data.colors"
      [design]="data.design"
      [socialLinks]="data.socialLinks"
      [stats]="data.stats || []"
      [services]="data.services"
      [results]="data.results"
      [certificates]="data.certificates"
      [testimonials]="data.testimonials"
      [faq]="data.faq || []"
      [descriptionBlocks]="data.descriptionBlocks">
    </app-coach-landing-preview>
    <!-- Pro preview (2026-12-20): the plan has no website yet, the page says it is only a preview. -->
    <div class="pro-watermark" *ngIf="data.previewOnly" aria-hidden="true">
      <span *ngFor="let i of watermarkRows">{{ 'PRO_PREVIEW_WATERMARK' | translate }}</span>
    </div>
    <div class="pro-preview-pill" *ngIf="data.previewOnly" role="note">{{ 'PRO_PREVIEW_PILL' | translate }}</div>
  `,
  styles: [`
    .pro-watermark { position: fixed; inset: -20%; z-index: 9998; pointer-events: none; display: flex; flex-wrap: wrap;
      align-content: space-around; justify-content: space-around; gap: 80px 120px; transform: rotate(-24deg); }
    .pro-watermark span { font: 800 64px/1 system-ui, sans-serif; letter-spacing: 6px; text-transform: uppercase;
      color: rgba(120, 120, 120, 0.13); white-space: nowrap; }
    .pro-preview-pill { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 9999;
      padding: 8px 16px; border-radius: 999px; background: #1f2937; color: #ffffff; font: 600 13px/1.3 system-ui, sans-serif;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18); pointer-events: none; text-align: center; max-width: calc(100% - 32px); }
  `]
})
export class CoachLandingPreviewPageComponent {
  data = history.state || {};
  videoEmbedUrl: SafeResourceUrl | null = null;
  readonly watermarkRows = Array.from({ length: 12 }, (_, i) => i);

  constructor(
    private router: Router,
    private sanitizer: DomSanitizer
  ) {
    // Opened directly (no draft in the history state): back to the builder instead of an empty page.
    if (!this.data?.profile) {
      this.router.navigateByUrl('/websites/create');
      return;
    }
    this.videoEmbedUrl = this.buildSafeVideoUrl(this.data.videoUrl);
  }

  private buildSafeVideoUrl(url: string): SafeResourceUrl | null {
    const embedUrl = toWebsiteVideoEmbedUrl(url);
    return embedUrl
      ? this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl)
      : null;
  }
}
