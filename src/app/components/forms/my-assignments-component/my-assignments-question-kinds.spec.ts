import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { DocumentService } from 'app/service/document.service';
import { ProgressPicturesService } from 'app/service/progress-pictures.service';
import { UsersService } from 'app/service/users.service';
import { AssignmentsApiService } from '../services/assignments-api.service';
import { FormsApiService } from '../services/forms-api.service';
import { SubmissionsApiService } from '../services/submissions-api.service';
import { pagesOf } from '../checkin-pages';
import { MyAssignmentsComponent } from './my-assignments.component';

/** The client fills the 2026-12-03 kinds: several answers, a score from 1 to 10, progress photos. */
describe('MyAssignmentsComponent question kinds', () => {
  let component: MyAssignmentsComponent;
  let documents: jasmine.SpyObj<DocumentService>;
  let pictures: jasmine.SpyObj<ProgressPicturesService>;

  const trouble = { id: 'q-trouble', type: 'MULTIPLE_CHOICE', multiple: true, required: true,
    options: [{ id: 'o-sleep', label: 'Sommeil' }, { id: 'o-stress', label: 'Stress' }] };
  const mood = { id: 'q-mood', type: 'MULTIPLE_CHOICE', required: true,
    options: [{ id: 'o-good', label: 'Bien' }, { id: 'o-bad', label: 'Mal' }] };
  const pain = { id: 'q-pain', type: 'STAR_RATING', maxStars: 10, required: true };
  const photos = { id: 'q-photo', type: 'PHOTO', required: true };

  beforeEach(() => {
    documents = jasmine.createSpyObj<DocumentService>('DocumentService', ['uploadFileInPath', 'simpleGenerateFileUrl', 'refreshStoredFileUrl']);
    documents.uploadFileInPath.and.returnValue(of('ok'));
    documents.simpleGenerateFileUrl.and.returnValue(of('https://signed.test/p.jpg') as any);
    pictures = jasmine.createSpyObj<ProgressPicturesService>('ProgressPicturesService', ['createProgressPicture', 'deleteProgressPicture']);
    let n = 0;
    pictures.createProgressPicture.and.callFake((body: any) => of({ id: `p${++n}`, imageUrl: body.imageUrl, date: body.date, weight: 0 } as any));
    pictures.deleteProgressPicture.and.returnValue(of(undefined));
    TestBed.configureTestingModule({
      imports: [MyAssignmentsComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        // Answers are saved as the client goes (a draft): nothing to check here.
        { provide: AssignmentsApiService, useValue: { saveDraft: () => of(null) } },
        { provide: FormsApiService, useValue: {} },
        { provide: SubmissionsApiService, useValue: {} },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: ClientThemeService, useValue: { ensureLoaded: () => undefined } },
        { provide: UsersService, useValue: {} },
        { provide: DocumentService, useValue: documents },
        { provide: ProgressPicturesService, useValue: pictures },
      ],
    });
    // Logic only (no ngOnInit, nothing loaded): a check-in being filled.
    component = TestBed.createComponent(MyAssignmentsComponent).componentInstance;
    component.selected = { id: 'a1', formId: 'f1', assigneeId: 'c1', ownerId: 'coach', status: 'OPENED' } as any;
    component.form = { title: 'Bilan', questions: [trouble, mood, pain, photos] } as any;
    component.pages = pagesOf(null, 'Bilan');
    (component as any).indexById = new Map([[trouble.id, 0], [mood.id, 1], [pain.id, 2], [photos.id, 3]]);
    component.answers = [trouble, mood, pain, photos].map(q => ({
      questionId: q.id, type: q.type, text: null, selectedOptionId: null, rating: null, yes: null, date: null,
    }));
  });

  it('ticks and unticks several answers, the first one also sent alone', () => {
    component.setOption(0, 'o-stress');
    component.setOption(0, 'o-sleep');
    expect(component.answers[0].selectedOptionIds).toEqual(['o-stress', 'o-sleep']);
    expect(component.answers[0].selectedOptionId).toBe('o-stress');
    expect(component.answered(trouble, 0)).toBeTrue();
    expect(component.isOptionSelected(trouble, 0, 'o-sleep')).toBeTrue();

    component.setOption(0, 'o-stress');
    component.setOption(0, 'o-sleep');
    expect(component.answered(trouble, 0)).toBeFalse();
    expect(component.answers[0].selectedOptionId).toBeNull();
  });

  it('a one-answer choice keeps one answer', () => {
    component.setOption(1, 'o-good');
    component.setOption(1, 'o-bad');
    expect(component.answers[1].selectedOptionId).toBe('o-bad');
    expect(component.answers[1].selectedOptionIds).toBeNull();
  });

  it('a rating up to 10 is a row of numbers', () => {
    expect(component.isScale(pain)).toBeTrue();
    expect(component.isScale({ type: 'STAR_RATING' })).toBeFalse();
    component.setRating(2, 8);
    expect(component.answers[2].rating).toBe(8);
  });

  it('a photo is saved as a check-in progress picture, then kept in the answer; a retake replaces it', () => {
    const pick = (name: string) => ({ files: [new File(['x'], name, { type: 'image/jpeg' })], value: 'C:/fake' } as any);
    expect(component.answered(photos, 3)).toBeFalse();

    component.choosePhoto(photos, 3, 'FRONT', pick('me.jpg'));

    const [file, folder, skipLoader] = documents.uploadFileInPath.calls.mostRecent().args;
    expect(folder).toBe('client-progress-pictures/c1');
    expect(file.name).toMatch(/^checkin-a1-front-\d+\.jpg$/);
    expect(skipLoader).toBeTrue();
    const saved = pictures.createProgressPicture.calls.mostRecent().args[0];
    expect(saved).toEqual(jasmine.objectContaining({ clientId: 'c1', groupId: 'checkin-a1', pose: 'FRONT', weight: null }));
    expect(saved.imageUrl).toBe(`client-progress-pictures/c1/${file.name}`);
    expect(component.answers[3].photos).toEqual([{ pictureId: 'p1', imageUrl: saved.imageUrl, pose: 'FRONT' }]);
    expect(component.answered(photos, 3)).toBeTrue();

    component.choosePhoto(photos, 3, 'FRONT', pick('again.jpg'));
    expect(component.answers[3].photos!.map(p => p.pictureId)).toEqual(['p2']);
    expect(pictures.deleteProgressPicture).toHaveBeenCalledWith('p1', true);

    component.removePhoto(photos, 3, 'FRONT');
    expect(component.answers[3].photos).toEqual([]);
    expect(component.answered(photos, 3)).toBeFalse();
  });

  it('refuses a file that is not a picture', () => {
    component.choosePhoto(photos, 3, 'SIDE', { files: [new File(['x'], 'notes.pdf', { type: 'application/pdf' })], value: '' } as any);
    expect(documents.uploadFileInPath).not.toHaveBeenCalled();
    expect(component.photoSlot(photos, 'SIDE').error).toBeTrue();
  });
});
