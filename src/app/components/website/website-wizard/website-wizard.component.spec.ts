import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';
import { WebsiteWizardComponent, WizardResult } from './website-wizard.component';
import { DocumentService } from '../../../service/document.service';

/** Website assistant (2026-12-20): photos, questions, three sites, publish. */
describe('WebsiteWizardComponent', () => {
  let fixture: ComponentFixture<WebsiteWizardComponent>;
  let wizard: WebsiteWizardComponent;
  let results: WizardResult[];

  async function create(inputs: Record<string, any> = {}): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [WebsiteWizardComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: DocumentService, useValue: { uploadFileInPath: () => of('https://cdn/up.jpg') } }],
    }).compileComponents();
    fixture = TestBed.createComponent(WebsiteWizardComponent);
    wizard = fixture.componentInstance;
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    results = [];
    wizard.finished.subscribe((r) => results.push(r));
    fixture.detectChanges();
  }

  function answerAll(): void {
    wizard.setSpecialty('NUTRITION');
    wizard.toggleAudience('WOMEN');
    wizard.answers.location = 'ONLINE';
    wizard.answers.tone = 'SERIOUS';
  }

  it('goes from the photos to the questions, and says what is missing', async () => {
    await create({ fullName: 'Sara Ben Ali' });
    wizard.next();
    expect(wizard.step).toBe('about');
    expect(wizard.aboutMissing).toBe('WIZ_MISSING_JOB');
    wizard.next();
    expect(wizard.step).toBe('about');
    answerAll();
    expect(wizard.aboutMissing).toBe('');
    expect(wizard.answers.offers.length).toBe(3);
  });

  it('keeps the offers the coach changed when the job changes', async () => {
    await create({ fullName: 'Sara' });
    wizard.setSpecialty('NUTRITION');
    wizard.answers.offers[0].title = 'Mon offre';
    wizard.offerChanged();
    wizard.setSpecialty('MUSCLE');
    expect(wizard.answers.offers[0].title).toBe('Mon offre');
  });

  it('shows three finished sites and gives the chosen one', async () => {
    await create({ fullName: 'Sara Ben Ali', photo: '' });
    wizard.next();
    answerAll();
    wizard.answers.instagram = '@sara.fit';
    wizard.next();
    fixture.detectChanges();
    expect(wizard.step).toBe('choose');
    expect(fixture.nativeElement.querySelectorAll('.wz-look').length).toBe(3);
    wizard.choose(2);
    wizard.next();
    expect(wizard.step).toBe('publish');
    wizard.finish(true);
    expect(results.length).toBe(1);
    expect(results[0].publish).toBeTrue();
    expect(results[0].look).toBe(wizard.looks[2]);
    expect(results[0].texts!.title).toContain('nutrition');
    expect(results[0].socialLinks!.instagram).toBe('https://instagram.com/sara.fit');
    wizard.answers.instagram = 'instagram.com/sara';
    wizard.answers.tiktok = 'sara.fit';
    wizard.answers.facebook = 'http://facebook.com/sara';
    wizard.finish(false);
    expect(results[1].socialLinks!.instagram).toBe('https://instagram.com/sara');
    expect(results[1].socialLinks!.tiktok).toBe('https://tiktok.com/sara.fit');
    expect(results[1].socialLinks!.facebook).toBe('https://facebook.com/sara');
  });

  it('only asks the photos when opened from ChatGPT / Claude', async () => {
    await create({ photosOnly: true });
    expect(fixture.nativeElement.querySelector('.wz__steps')).toBeNull();
    wizard.diplomas.push({ image: 'https://cdn/d.jpg', title: 'BPJEPS' }, { image: '', title: 'en cours' });
    wizard.pairs.push({ before: 'https://cdn/a.jpg', after: '' });
    wizard.next();
    expect(results.length).toBe(1);
    expect(results[0].photosOnly).toBeTrue();
    expect(results[0].diplomas).toEqual([{ image: 'https://cdn/d.jpg', title: 'BPJEPS' }]);
    expect(results[0].pairs).toEqual([]);
  });

  it('refuses a file that is not a picture', async () => {
    await create();
    const input = { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })], value: 'a.pdf' };
    wizard.onLogo({ target: input } as any);
    expect(wizard.uploadError).toBe('CONTACT_IMAGE_TYPE_ERROR');
    expect(wizard.logo).toBe('');
  });
});
