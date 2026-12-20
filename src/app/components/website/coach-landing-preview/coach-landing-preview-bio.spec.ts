import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { CoachLandingPreviewComponent } from './coach-landing-preview.component';

/** 2026-12-20: the bio stays on the page when the coach (or the AI) also wrote paragraphs. */
describe('CoachLandingPreviewComponent — bio and paragraphs', () => {
  async function render(bio: string, blocks: any[]): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [CoachLandingPreviewComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(CoachLandingPreviewComponent);
    fixture.componentRef.setInput('profile', { fullName: 'Sara', bio });
    fixture.componentRef.setInput('descriptionBlocks', blocks);
    fixture.componentRef.setInput('publicMode', true);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.cs-prose');
  }

  it('shows the bio, then the paragraphs', async () => {
    const prose = await render('Ma bio.', [{ id: '1', type: 'text', content: 'Ma méthode.' }]);
    const texts = Array.from(prose.querySelectorAll('p')).map((p) => p.textContent?.trim());
    expect(texts).toEqual(['Ma bio.', 'Ma méthode.']);
  });

  it('shows the bio alone, as before', async () => {
    const prose = await render('Ma bio.', []);
    expect(Array.from(prose.querySelectorAll('p')).map((p) => p.textContent?.trim())).toEqual(['Ma bio.']);
  });

  it('shows only the paragraphs without a bio', async () => {
    const prose = await render('  ', [{ id: '1', type: 'text', content: 'Ma méthode.' }]);
    expect(prose.querySelectorAll('.cs-prose__bio').length).toBe(0);
    expect(prose.querySelectorAll('p').length).toBe(1);
  });
});
