import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { of, throwError } from 'rxjs';

import { ClientMeasurementsComponent } from './client-measurements.component';
import { BodyMeasurementsService } from 'app/service/body-measurements.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';

/** 2026-12-25: the client's measurements page showed « Http failure response for … » when it could not load. */
describe('ClientMeasurementsComponent load error', () => {
  it('shows plain words, not Angular\'s technical text', () => {
    const failure = new HttpErrorResponse({ status: 0, url: 'https://api.test/api/body-measurements/client/c1' });
    TestBed.configureTestingModule({
      imports: [ClientMeasurementsComponent, FeatherModule.pick({})],
      providers: [
        { provide: BodyMeasurementsService, useValue: { getByClient: () => throwError(() => failure), getClientProfile: () => of(null) } },
        { provide: CoachSettingsService, useValue: { getWeightUnit: () => 'kg', getMeasurementUnit: () => 'cm', loadConfig: () => of({}) } },
        // French, whatever the language of the browser running the tests.
        { provide: TranslateService, useValue: { currentLang: 'fr' } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: ClientThemeService, useValue: { ensureLoaded: () => undefined } },
        { provide: ConfirmDialogService, useValue: { ask: () => undefined } },
      ],
    });
    // Created without ngOnInit: the load is started by hand.
    const component = TestBed.createComponent(ClientMeasurementsComponent).componentInstance;
    (component as unknown as { clientId: string }).clientId = 'c1';
    (component as unknown as { load: () => void }).load();
    expect(component.error).toBe('Une erreur est survenue');
    expect(component.error).not.toContain('Http failure');
  });
});
