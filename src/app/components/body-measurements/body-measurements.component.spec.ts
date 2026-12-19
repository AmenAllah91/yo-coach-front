import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { BodyMeasurementsComponent } from './body-measurements.component';
import { BodyMeasurement, BodyMeasurementsService } from 'app/service/body-measurements.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { ClientService } from 'app/service/client.service';
import { ClientProfileCacheService } from 'app/service/client-profile-cache.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';

describe('BodyMeasurementsComponent', () => {
  let component: BodyMeasurementsComponent;
  let fixture: ComponentFixture<BodyMeasurementsComponent>;
  const api = {
    create: jasmine.createSpy('create').and.returnValue(of({})),
    getClientProfile: () => of({}),
  };
  const confirm = { ask: jasmine.createSpy('ask') };

  beforeEach(async () => {
    api.create.calls.reset();
    confirm.ask.calls.reset();
    await TestBed.configureTestingModule({
      imports: [BodyMeasurementsComponent, TranslateModule.forRoot()],
      providers: [
        { provide: BodyMeasurementsService, useValue: api },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: CoachSettingsService, useValue: { getWeightUnit: () => 'kg', getMeasurementUnit: () => 'cm', loadConfig: () => of({}) } },
        { provide: ClientService, useValue: {} },
        { provide: Location, useValue: { back: () => undefined } },
        { provide: ClientProfileCacheService, useValue: { snapshot: () => null, isFresh: () => false, load: () => of([]), forget: () => undefined } },
        { provide: ConfirmDialogService, useValue: confirm },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(BodyMeasurementsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  /** « Du … au … » above the curve (2026-12-19). */
  describe('period', () => {
    const weighIn = (value: number, date: string): BodyMeasurement =>
      ({ clientId: 'c1', measurementType: 'BODYWEIGHT', value, unit: 'kg', date });

    beforeEach(() => {
      component.selectedType = 'BODYWEIGHT';
      component.measurements = [
        weighIn(90, '2026-08-20'), weighIn(88, '2026-09-03'), weighIn(86.5, '2026-09-28'), weighIn(84, '2026-11-15'),
      ];
    });

    it('keeps the curve and the history between the two days; the latest record stays the latest of all', () => {
      component.periodFrom = '2026-09-01';
      component.periodTo = '2026-09-30';
      expect(component.selectedMeasurements.map((item) => item.value)).toEqual([88, 86.5]);
      expect(component.history.map((item) => item.value)).toEqual([86.5, 88]);
      expect(component.latestMeasurement?.value).toBe(84);
      expect(component.curveChange).toEqual({ label: 'MEASUREMENTS_CHANGE_BETWEEN', tone: 'good' });
    });

    it('an empty side stays open; « Tout afficher » shows everything again', () => {
      component.periodFrom = '2026-09-10';
      expect(component.selectedMeasurements.map((item) => item.value)).toEqual([86.5, 84]);
      component.clearPeriod();
      expect(component.hasPeriod).toBeFalse();
      expect(component.selectedMeasurements.length).toBe(4);
      expect(component.curveChange?.label).toBe('MEASUREMENTS_CHANGE_SINCE');
    });

    it('a drop is good for the weight, not for the biceps', () => {
      component.measurements = [
        ...component.measurements,
        { clientId: 'c1', measurementType: 'BICEPS_RIGHT', value: 38, unit: 'cm', date: '2026-09-01' },
        { clientId: 'c1', measurementType: 'BICEPS_RIGHT', value: 37, unit: 'cm', date: '2026-10-01' },
      ];
      expect(component.curveChange?.tone).toBe('good');
      component.selectedType = 'BICEPS_RIGHT';
      expect(component.curveChange?.tone).toBe('bad');
    });

    it('a period without a record leaves no change to show', () => {
      component.periodFrom = '2026-10-01';
      component.periodTo = '2026-10-31';
      expect(component.selectedMeasurements).toEqual([]);
      expect(component.curveChange).toBeNull();
    });
  });

  /** A weigh-in more than 20 % away from the closest one asks first (2026-11-26, as on the mobile). */
  describe('unusual weigh-in', () => {
    const weighIn = (value: number, date: string): BodyMeasurement =>
      ({ clientId: 'c1', measurementType: 'BODYWEIGHT', value, unit: 'kg', date });

    beforeEach(() => {
      component.clientId = 'c1';
      component.selectedType = 'BODYWEIGHT';
      // The closest in date to the 20th is the 10th (84 kg), not the older 100 kg.
      component.measurements = [weighIn(100, '2026-01-10'), weighIn(84, '2026-11-10')];
      component.addForm = { value: 20, date: '2026-11-20', note: '' };
    });

    it('asks before saving; « Corriger » saves nothing, « Enregistrer » saves', async () => {
      confirm.ask.and.resolveTo(false);
      await component.saveMeasurement();
      expect(confirm.ask).toHaveBeenCalledWith(jasmine.objectContaining({
        title: 'MEASUREMENT_UNUSUAL_TITLE',
        text: 'MEASUREMENT_UNUSUAL_TEXT',
        confirm: 'MEASUREMENT_UNUSUAL_SAVE',
        cancel: 'MEASUREMENT_UNUSUAL_FIX',
        params: jasmine.objectContaining({ percent: '−76' }),
      }));
      expect(api.create).not.toHaveBeenCalled();

      confirm.ask.and.resolveTo(true);
      await component.saveMeasurement();
      expect(api.create).toHaveBeenCalledWith(jasmine.objectContaining({ measurementType: 'BODYWEIGHT', value: 20 }));
    });

    it('a usual weigh-in saves without asking', async () => {
      component.addForm = { value: 86, date: '2026-11-20', note: '' };
      await component.saveMeasurement();
      expect(confirm.ask).not.toHaveBeenCalled();
      expect(api.create).toHaveBeenCalled();
    });

    it('another measurement never asks', async () => {
      component.selectedType = 'WAIST';
      component.measurements = [{ clientId: 'c1', measurementType: 'WAIST', value: 90, unit: 'cm', date: '2026-11-10' }];
      component.addForm = { value: 30, date: '2026-11-20', note: '' };
      await component.saveMeasurement();
      expect(confirm.ask).not.toHaveBeenCalled();
      expect(api.create).toHaveBeenCalled();
    });
  });
});
