import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LanguageService } from 'app/service/language.service';
import { toWebsiteVideoEmbedUrl } from '../website/models/website-video';

/**
 * Player address of the video given to the page, or '' (audit client 2026-12-25): only a YouTube (Shorts included) or
 * Vimeo video, always in their own player. Any other address shows « Video unavailable »: the page no longer jumps to
 * the address it is given (a link could send to any site) and never frames another site.
 */
export function videoViewerEmbedUrl(url: string | null | undefined): string {
  const embed = toWebsiteVideoEmbedUrl(url);
  if (!embed) return '';
  return embed.startsWith('https://player.vimeo.com/') ? `${embed}?autoplay=1` : `${embed}?autoplay=1&rel=0&playsinline=1`;
}

@Component({
  selector: 'app-video-viewer',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './video-viewer.component.html',
  styleUrl: './video-viewer.component.scss',
})
export class VideoViewerComponent {
  videoUrl: SafeResourceUrl | null = null;
  originalUrl = '';
  title = '';

  constructor(
    private route: ActivatedRoute,
    private sanitizer: DomSanitizer,
    private translate: TranslateService,
    private languageService: LanguageService,
  ) {
    this.translate.use(this.languageService.getCurrentLanguage());
    const url = this.route.snapshot.queryParamMap.get('url') ?? '';
    const title = this.route.snapshot.queryParamMap.get('title') ?? '';

    this.originalUrl = url;
    this.title = title;

    // 2026-12-25: a Short plays here too (it used to open the address given, whatever the site).
    const embedUrl = videoViewerEmbedUrl(url);

    if (embedUrl) {
      this.videoUrl = this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl);
    }
  }

  get displayTitle(): string {
    return this.title || this.translate.instant('EXERCISE_VIDEO');
  }
}
