import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { CoachLandingPreviewComponent } from './coach-landing-preview.component';

/** Lot 2 (2026-12-20): services and reviews in several shapes, the questions section. */
describe('CoachLandingPreviewComponent — lot 2', () => {
  let fixture: ComponentFixture<CoachLandingPreviewComponent>;
  const services = [
    { title: 'Découverte', price: '50 TND', description: 'Une séance.' },
    { title: 'Suivi', price: '120 TND', description: 'Un mois.' },
    { title: 'Premium', price: '300 TND', description: 'Trois mois.' },
  ];
  const testimonials = [{ author: 'Amel', rating: 5, text: 'Super' }, { author: 'Karim', rating: 4, text: 'Top' }];

  async function render(inputs: Record<string, any>): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [CoachLandingPreviewComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(CoachLandingPreviewComponent);
    fixture.componentRef.setInput('publicMode', true);
    fixture.componentRef.setInput('profile', { fullName: 'Sara' });
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('shows price columns with the middle offer in front', async () => {
    const page = await render({ services, design: { servicesStyle: 'pricing' } });
    expect(page.querySelector('.cs-services--pricing')).toBeTruthy();
    const cards = page.querySelectorAll('.cs-service');
    expect(cards[1].classList).toContain('is-featured');
    expect(cards[0].querySelector('.cs-price--top')?.textContent?.trim()).toBe('50 TND');
  });

  it('shows the services as a list', async () => {
    const page = await render({ services, design: { servicesStyle: 'list' } });
    expect(page.querySelector('.cs-services--list')).toBeTruthy();
    expect(page.querySelector('.is-featured')).toBeNull();
  });

  it('shows one big quote at a time and moves to the next', async () => {
    const page = await render({ testimonials, design: { testimonialsStyle: 'quote' } });
    expect(page.querySelector('.cs-quote blockquote')?.textContent).toContain('Super');
    (page.querySelectorAll('.cs-quote__arrow')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(page.querySelector('.cs-quote blockquote')?.textContent).toContain('Top');
  });

  it('shows the reviews in a scrolling row', async () => {
    const page = await render({ testimonials, design: { testimonialsStyle: 'carousel' } });
    expect(page.querySelector('.cs-reviews--carousel')?.querySelectorAll('.cs-testimonial').length).toBe(2);
  });

  it('shows the filled questions, the first one open', async () => {
    const page = await render({ faq: [{ question: 'Matériel ?', answer: 'Non.' }, { question: 'Vide ?', answer: ' ' }, { question: 'Durée ?', answer: '3 mois.' }] });
    const items = page.querySelectorAll('.cs-faq details');
    expect(items.length).toBe(2);
    expect(items[0].hasAttribute('open')).toBeTrue();
    expect(items[1].hasAttribute('open')).toBeFalse();
  });

  it('has no questions section without questions', async () => {
    const page = await render({ faq: [] });
    expect(page.querySelector('.cs-faq')).toBeNull();
  });
});
