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
import { INLINE_AR } from '@shared/i18n/inline-ar';
import { AssignmentsApiService } from '../services/assignments-api.service';
import { FormsApiService } from '../services/forms-api.service';
import { SubmissionsApiService } from '../services/submissions-api.service';
import { pagesOf } from '../checkin-pages';
import { CHECKIN_PHOTO_MAX_BYTES, MyAssignmentsComponent } from './my-assignments.component';

/** Audit client 2026-12-25: a check-in photo had no size limit (the file server refused it with « Not sent, try again »). */
describe('MyAssignmentsComponent — size of a check-in photo', () => {
  let component: MyAssignmentsComponent;
  let documents: jasmine.SpyObj<DocumentService>;
  const photos = { id: 'q-photo', type: 'PHOTO', required: true };

  const pick = (size: number) => {
    const file = new File(['x'], 'me.jpg', { type: 'image/jpeg' });
    Object.defineProperty(file, 'size', { value: size });
    return { files: [file], value: 'C:/fake' } as any;
  };

  beforeEach(() => {
    documents = jasmine.createSpyObj<DocumentService>('DocumentService', ['uploadFileInPath', 'simpleGenerateFileUrl', 'refreshStoredFileUrl']);
    documents.uploadFileInPath.and.returnValue(of('ok'));
    const pictures = jasmine.createSpyObj<ProgressPicturesService>('ProgressPicturesService', ['createProgressPicture', 'deleteProgressPicture']);
    pictures.createProgressPicture.and.callFake((body: any) => of({ id: 'p1', imageUrl: body.imageUrl, date: body.date, weight: 0 } as any));
    TestBed.configureTestingModule({
      imports: [MyAssignmentsComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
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
    component.form = { title: 'Bilan', questions: [photos] } as any;
    component.pages = pagesOf(null, 'Bilan');
    (component as any).indexById = new Map([[photos.id, 0]]);
    component.answers = [{ questionId: photos.id, type: 'PHOTO', text: null, selectedOptionId: null, rating: null, yes: null, date: null }];
  });

  it('is 10 MB, like the other progress pictures', () => {
    expect(CHECKIN_PHOTO_MAX_BYTES).toBe(10 * 1024 * 1024);
  });

  it('refuses a photo over 10 MB before sending it, with its own message', () => {
    component.choosePhoto(photos, 0, 'FRONT', pick(CHECKIN_PHOTO_MAX_BYTES + 1));

    expect(documents.uploadFileInPath).not.toHaveBeenCalled();
    expect(component.photoSlot(photos, 'FRONT').error).toBeTrue();
    expect(component.photoSlot(photos, 'FRONT').tooBig).toBeTrue();
    expect(component.answers[0].photos ?? []).toEqual([]);
    expect(INLINE_AR['Photo too large (10 MB max)']).toBeTruthy();
  });

  it('sends a photo of 10 MB', () => {
    component.choosePhoto(photos, 0, 'FRONT', pick(CHECKIN_PHOTO_MAX_BYTES));

    expect(documents.uploadFileInPath).toHaveBeenCalledTimes(1);
    expect(component.photoSlot(photos, 'FRONT').tooBig).toBeFalsy();
  });
});
