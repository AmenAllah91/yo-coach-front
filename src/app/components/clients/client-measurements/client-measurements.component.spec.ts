import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { ClientMeasurementsComponent } from './client-measurements.component';
import { BodyMeasurement, BodyMeasurementsService } from 'app/service/body-measurements.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { ClientThemeService } from 'app/core/service/client-theme.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';

/** The client's measurements page: the years shown, the unusual weigh-in asked before saving (2026-11-26). */
describe('ClientMeasurementsComponent', () => {
  const api = {
    getByClient: () => of([]),
    getClientProfile: () => of(null),
    create: jasmine.createSpy('create').and.callFake((payload: BodyMeasurement) => of(payload)),
  };
  const confirm = { ask: jasmine.createSpy('ask') };
  const weighIn = (value: number, date: string): BodyMeasurement =>
    ({ clientId: 'c1', measurementType: 'BODYWEIGHT', value, unit: 'kg', date });

  function create(): ClientMeasurementsComponent {
    // Created without ngOnInit: the page reads nothing, the test sets what it needs.
    const component = TestBed.createComponent(ClientMeasurementsComponent).componentInstance;
    (component as unknown as { clientId: string }).clientId = 'c1';
    return component;
  }

  beforeEach(() => {
    api.create.calls.reset();
    confirm.ask.calls.reset();
    TestBed.configureTestingModule({
      imports: [ClientMeasurementsComponent],
      providers: [
        { provide: BodyMeasurementsService, useValue: api },
        { provide: CoachSettingsService, useValue: { getWeightUnit: () => 'kg', getMeasurementUnit: () => 'cm', loadConfig: () => of({}) } },
        { provide: TranslateService, useValue: { currentLang: 'fr' } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: ClientThemeService, useValue: { ensureLoaded: () => undefined } },
        { provide: ConfirmDialogService, useValue: confirm },
      ],
    });
  });

  it('« depuis le » and the chart dates show the year of a date that is not this one', () => {
    const component = create();
    const year = new Date().getFullYear();
    component.measurements = [weighIn(90, `${year - 1}-12-20`), weighIn(86, `${year}-02-10`)];
    expect(component.changeLabel).toContain(String(year - 1));
    expect(component.xLabels[0]).toContain(String(year - 1));
    expect(component.xLabels[1]).not.toContain(String(year));
  });

  it('a weigh-in more than 20 % from the closest one asks first; « Corriger » saves nothing', async () => {
    const component = create();
    component.measurements = [weighIn(84, '2026-11-10')];
    component.addType = 'BODYWEIGHT';
    component.addValue = '20';
    component.addDate = '2026-11-20';

    confirm.ask.and.resolveTo(false);
    await component.save();
    expect(confirm.ask).toHaveBeenCalledWith(jasmine.objectContaining({
      title: 'MEASUREMENT_UNUSUAL_TITLE',
      params: jasmine.objectContaining({ percent: '−76' }),
    }));
    expect(api.create).not.toHaveBeenCalled();

    confirm.ask.and.resolveTo(true);
    await component.save();
    expect(api.create).toHaveBeenCalledWith(jasmine.objectContaining({ measurementType: 'BODYWEIGHT', value: 20 }));
  });

  it('a usual weigh-in, or another measurement, saves without asking', async () => {
    const component = create();
    component.measurements = [weighIn(84, '2026-11-10')];
    component.addType = 'BODYWEIGHT';
    component.addValue = '85,5';
    component.addDate = '2026-11-20';
    await component.save();
    component.addType = 'WAIST';
    component.addValue = '30';
    await component.save();
    expect(confirm.ask).not.toHaveBeenCalled();
    expect(api.create).toHaveBeenCalledTimes(2);
  });
});
