import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LanguageService } from 'app/service/language.service';

import { VideoViewerComponent, videoViewerEmbedUrl } from './video-viewer.component';

/** Audit client 2026-12-25: « /video-viewer?url= » opened any address given (and framed only YouTube by luck). */
describe('VideoViewerComponent', () => {
  const open = (url: string): ComponentFixture<VideoViewerComponent> => {
    TestBed.configureTestingModule({
      imports: [VideoViewerComponent, TranslateModule.forRoot()],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ url, title: 'Squat' }) } } },
        { provide: LanguageService, useValue: { getCurrentLanguage: () => 'en' } },
      ],
    });
    const fixture = TestBed.createComponent(VideoViewerComponent);
    fixture.detectChanges();
    return fixture;
  };

  it('plays YouTube (watch, youtu.be, Shorts, nocookie) and Vimeo in their own player', () => {
    expect(videoViewerEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'))
      .toBe('https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&playsinline=1');
    expect(videoViewerEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toContain('https://www.youtube.com/embed/dQw4w9WgXcQ?');
    expect(videoViewerEmbedUrl('https://youtube.com/shorts/dQw4w9WgXcQ')).toContain('https://www.youtube.com/embed/dQw4w9WgXcQ?');
    expect(videoViewerEmbedUrl('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')).toContain('https://www.youtube.com/embed/dQw4w9WgXcQ?');
    expect(videoViewerEmbedUrl('https://vimeo.com/76979871')).toBe('https://player.vimeo.com/video/76979871?autoplay=1');
  });

  it('refuses every other site, even one that looks like YouTube', () => {
    for (const url of [
      'https://evil.example/watch?v=dQw4w9WgXcQ',
      'https://youtube.com.evil.example/shorts/dQw4w9WgXcQ',
      'https://evilyoutube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=../../redirect',
      'javascript:alert(1)',
      '',
    ]) {
      expect(videoViewerEmbedUrl(url)).withContext(url).toBe('');
    }
  });

  it('a Short of another site shows « unavailable » and does not leave the page', () => {
    const fixture = open('https://youtube.com.evil.example/shorts/dQw4w9WgXcQ');
    const html: HTMLElement = fixture.nativeElement;

    expect(fixture.componentInstance.videoUrl).toBeNull();
    expect(html.querySelector('iframe')).toBeNull();
    expect(html.textContent).toContain('VIDEO_UNAVAILABLE');
  });

  it('a YouTube Short is framed from youtube.com', () => {
    const fixture = open('https://www.youtube.com/shorts/dQw4w9WgXcQ');
    const frame = (fixture.nativeElement as HTMLElement).querySelector('iframe');

    expect(frame?.getAttribute('src')).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&playsinline=1');
  });
});
