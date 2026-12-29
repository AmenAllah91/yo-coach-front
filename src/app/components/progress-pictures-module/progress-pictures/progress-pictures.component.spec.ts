import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ProgressPicturesComponent } from './progress-pictures.component';
import { ProgressPicturesService, ProgressPicture } from 'app/service/progress-pictures.service';
import { DocumentService } from 'app/service/document.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';

/**
 * The comparison window (the old placeholder test had no providers and never ran). Fiche client D2 (2026-12-29):
 * « Image à partager » is offered to the coach on a client's pictures, once Avant and Après are chosen.
 */
describe('ProgressPicturesComponent', () => {
  const picture = (id: string, date: string, weight = 0) =>
    ({ id, date, weight, imageUrl: `https://files/${id}.jpg`, pose: 'FRONT' }) as unknown as ProgressPicture;

  function create(clientId: string) {
    TestBed.configureTestingModule({
      imports: [ProgressPicturesComponent, TranslateModule.forRoot()],
      providers: [
        { provide: ProgressPicturesService, useValue: { getProgressPicturesByClient: () => of([]) } },
        { provide: DocumentService, useValue: { getFilesInFolder: () => of([]) } },
        { provide: CoachSettingsService, useValue: { formatWeight: (kg: number) => `${kg} kg` } },
        { provide: Location, useValue: { back: () => undefined } },
      ],
    });
    const component = TestBed.createComponent(ProgressPicturesComponent).componentInstance;
    component.clientId = clientId;
    component.standaloneView = !clientId;
    return component;
  }

  it('offers the story image to the coach once both pictures are chosen', () => {
    const c = create('c1');
    expect(c.storyOffered).toBeFalse();
    c.selectedBeforePicture = picture('a', '2026-11-01T10:00:00', 82);
    c.selectedAfterPicture = picture('b', '2026-12-06T10:00:00', 78.8);
    expect(c.comparisonSummary?.days).toBe(35);
    expect(c.storyOffered).toBeTrue();
  });

  it('never on the client’s own pictures page', () => {
    const c = create('');
    c.selectedBeforePicture = picture('a', '2026-11-01T10:00:00');
    c.selectedAfterPicture = picture('b', '2026-12-06T10:00:00');
    expect(c.storyOffered).toBeFalse();
  });
});
