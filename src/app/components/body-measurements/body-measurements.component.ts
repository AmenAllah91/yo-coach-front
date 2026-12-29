import { CommonModule, Location } from '@angular/common';
import { Component, Input, OnChanges, OnInit, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  BodyMeasurement,
  BodyMeasurementsService
} from 'app/service/body-measurements.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { ClientService } from 'app/service/client.service';
import { ClientProfileCacheService } from 'app/service/client-profile-cache.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { MANUAL_MEASUREMENT_TYPES, MEASUREMENT_TYPES, MeasurementTypeItem } from 'app/models/measurement-type.model';
import { BatchProblem, batchProblems, filledTypes, latestByType } from './measurement-batch';
import { CLOSE_UNSAVED } from '@config/guard/unsaved-changes.guard';
import { from } from 'rxjs';
import { concatMap, finalize, map } from 'rxjs/operators';
import { SectionLoaderComponent } from '@shared/components/section-loader/section-loader.component';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { signedPercent, unusualWeighIn, weighInDateLabel } from '@shared/models/weigh-in-check';
import { intlLocale } from '@shared/i18n/app-lang';
import { yearIfOther } from '@shared/models/date-year';
import { inMeasurementPeriod, measurementDay, signedChange } from '@shared/models/measurement-period';
import { goBackInApp } from '../../service/back-navigation.service';

/** The colour of a change: the usual way (green), the other way (amber), unchanged (grey). */
type ChangeTone = 'good' | 'bad' | 'flat';

@Component({
  selector: 'app-body-measurements',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, SectionLoaderComponent],
  templateUrl: './body-measurements.component.html',
  styleUrls: ['./body-measurements.component.scss'],
})
export class BodyMeasurementsComponent implements OnInit, OnChanges {
  private readonly historyPageSize = 5;

  @Input() clientId = '';
  @Input() allowAdd = true;
  @Input() allowDelete = true;
  /**
   * Fiche client 2026-12-29: the coach deletes a measurement he typed himself (a typo stayed for good), never one the
   * client logged (the server refuses it too). Used with [allowDelete]=false on the coach's profile of a client.
   */
  @Input() allowCoachDelete = false;

  canDelete(item: BodyMeasurement): boolean {
    return !!item?.id && (this.allowDelete || (this.allowCoachDelete && item.addedByRole === 'COACH'));
  }
  standaloneView = false;

  /**
   * Goal body weight from the client profile.
   * Coach profile passes it from selected client.
   * Client sidebar page fetches it from /api/users/{clientId}.
   */
  @Input() targetWeight: number | null | undefined = null;

  loading = false;
  /** The measurements arrived once: the chart and history show from then on (the section loader before). */
  loaded = false;
  saving = false;
  deletingId: string | null = null;
  error: string | null = null;

  search = '';
  selectedType = 'BODYWEIGHT';
  historyLimit = this.historyPageSize;

  /**
   * « Du … au … » (2026-12-19): the curve, its change and the history only between these two days (« 2026-12-19 »,
   * empty = open). Kept when another measure is chosen, to compare them over the same days.
   */
  periodFrom = '';
  periodTo = '';

  showAddModal = false;
  valueTouched = false;
  dateTouched = false;
  noteTouched = false;

  addForm = {
    value: null as number | null,
    date: new Date().toISOString().split('T')[0],
    note: '',
  };

  measurements: BodyMeasurement[] = [];
  weightUnit: 'kg' | 'lbs' = 'kg';
  measurementUnit: 'cm' | 'in' = 'cm';

  measurementTypes: MeasurementTypeItem[] = MEASUREMENT_TYPES;

  /* « Saisir plusieurs mesures » (2026-12-09): every measure typed by hand, one date for all. */
  readonly batchTypes: MeasurementTypeItem[] = MANUAL_MEASUREMENT_TYPES;
  showBatchModal = false;
  batchValues: Record<string, number | null> = {};
  batchDate = '';
  batchSaving = false;
  batchError: string | null = null;
  private askingToCloseBatch = false;

  constructor(
    private bodyMeasurementsService: BodyMeasurementsService,
    private route: ActivatedRoute,
    private coachSettingsService: CoachSettingsService,
    private clientService: ClientService,
    private translate: TranslateService,
    private location: Location,
    private profileCache: ClientProfileCacheService,
    private confirmDialog: ConfirmDialogService,
  ) {}

  ngOnInit(): void {
    this.standaloneView = !this.clientId;
    if (!this.clientId) {
      this.clientId =
        this.route.snapshot.queryParamMap.get('clientId') ||
        sessionStorage.getItem('userId') ||
        '';
    }

    this.syncCachedUnitPreferences();
    this.loadUnitPreferences();
    this.loadTargetWeightIfNeeded();
    this.loadMeasurements();
  }

  goBack(): void {
    goBackInApp('/');
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['clientId'] && !changes['clientId'].firstChange) {
      this.loadUnitPreferences();
      this.loadTargetWeightIfNeeded();
      this.loadMeasurements();
    }

    if (changes['targetWeight'] && !changes['targetWeight'].firstChange) {
      this.targetWeight = this.toNullableNumber(changes['targetWeight'].currentValue);
    }
  }

  loadMeasurements(): void {
    if (!this.clientId) {
      this.error = this.translate.instant('CLIENT_ID_MISSING');
      return;
    }

    const clientId = this.clientId;
    this.error = null;
    // The client profile already read them (dashboard): shown at once, refreshed when older than a minute.
    const known = this.profileCache.snapshot<BodyMeasurement[]>('measurements', clientId);
    if (known) {
      this.measurements = known;
      this.loaded = true;
      if (this.profileCache.isFresh('measurements', clientId)) return;
    }
    this.loading = !known;

    // Shown in place by the section loader, without the full-screen loader.
    this.profileCache.load<BodyMeasurement[]>('measurements', '', clientId).subscribe({
      next: (items) => {
        if (clientId !== this.clientId) return;
        this.measurements = items || [];
        this.loading = false;
        this.loaded = true;
      },
      error: (err) => {
        console.error('loadMeasurements failed:', err);
        this.error = this.translate.instant('LOAD_MEASUREMENTS_ERROR');
        this.loading = false;
        this.loaded = true;
      },
    });
  }

  loadTargetWeightIfNeeded(): void {
    this.targetWeight = this.toNullableNumber(this.targetWeight);

    if (this.targetWeight !== null && this.targetWeight !== undefined) {
      return;
    }

    if (!this.clientId) {
      return;
    }

    this.bodyMeasurementsService.getClientProfile(this.clientId, true).subscribe({
      next: (profile) => {
        this.targetWeight = this.toNullableNumber(profile?.targetWeight);
      },
      error: (err) => {
        console.warn('Could not load target weight:', err);
      },
    });
  }

  selectType(type: string): void {
    this.selectedType = type;
    this.historyLimit = this.historyPageSize;
  }

  openAddModal(): void {
    if (!this.allowAdd) return;

    this.addForm = {
      value: null,
      date: this.today,
      note: '',
    };
    this.valueTouched = false;
    this.dateTouched = false;
    this.noteTouched = false;

    this.showAddModal = true;
  }

  closeAddModal(): void {
    if (this.saving) return;
    this.showAddModal = false;
  }

  openBatchModal(): void {
    if (!this.allowAdd) return;
    this.batchValues = {};
    this.batchDate = this.today;
    this.batchError = null;
    this.showBatchModal = true;
  }

  /** A click beside the window, × or « Annuler »: asks first when measures were typed. */
  async closeBatchModal(): Promise<void> {
    if (this.batchSaving || this.askingToCloseBatch) return;
    if (this.batchFilled.length) {
      this.askingToCloseBatch = true;
      const close = await this.confirmDialog.ask(CLOSE_UNSAVED);
      this.askingToCloseBatch = false;
      if (!close) return;
    }
    this.showBatchModal = false;
  }

  /** The measures typed in the window, in its order. */
  get batchFilled(): MeasurementTypeItem[] {
    return filledTypes(this.batchValues, this.batchTypes);
  }

  get batchProblems(): Record<string, BatchProblem> {
    return batchProblems(this.batchValues, this.batchTypes, (value, type) => this.toStoredValue(value, type));
  }

  batchFieldError(type: MeasurementTypeItem): string | null {
    const problem = this.batchProblems[type.key];
    if (!problem) return null;
    if (problem === 'POSITIVE') return this.translate.instant('MEASUREMENT_VALUE_POSITIVE');
    return this.translate.instant('MEASUREMENT_VALUE_RANGE', {
      min: this.formatValue(this.toDisplayValue(type.min, type)),
      max: this.formatValue(this.toDisplayValue(type.max, type)),
      unit: this.getDisplayUnit(type),
    });
  }

  get batchDateError(): string | null {
    if (!this.batchDate) return this.translate.instant('MEASUREMENT_DATE_REQUIRED');
    return this.batchDate > this.today ? this.translate.instant('MEASUREMENT_DATE_FUTURE') : null;
  }

  /** What stops the save, said under the button (never a grey button without a reason). */
  get batchMissing(): string | null {
    if (!this.batchFilled.length) return this.translate.instant('MEASUREMENTS_BATCH_EMPTY');
    if (this.batchDateError) return this.batchDateError;
    if (Object.keys(this.batchProblems).length) return this.translate.instant('MEASUREMENTS_BATCH_FIX');
    return null;
  }

  get batchSaveLabel(): string {
    const count = this.batchFilled.length;
    if (this.batchSaving) return this.translate.instant('SAVING');
    if (!count) return this.translate.instant('SAVE_MEASUREMENT');
    return this.translate.instant(count === 1 ? 'MEASUREMENTS_BATCH_SAVE_ONE' : 'MEASUREMENTS_BATCH_SAVE_MANY', { count });
  }

  /** One record per measure typed, one after the other; the ones saved leave the window (a retry does not double them). */
  async saveBatch(): Promise<void> {
    if (!this.clientId || this.batchSaving || this.batchMissing) return;
    const date = this.batchDate;
    const payloads: BodyMeasurement[] = this.batchFilled.map((type) => ({
      clientId: this.clientId,
      measurementType: type.key,
      value: this.toStoredValue(Number(this.batchValues[type.key]), type),
      unit: type.unit,
      date,
      note: '',
    }));
    const weight = payloads.find((payload) => payload.measurementType === 'BODYWEIGHT');
    if (weight && !(await this.confirmUnusualWeighIn(weight))) return;
    if (this.batchSaving) return;

    this.batchSaving = true;
    this.batchError = null;
    let failed = false;
    from(payloads)
      .pipe(
        concatMap((payload) => this.bodyMeasurementsService.create(payload).pipe(map(() => payload.measurementType))),
        finalize(() => {
          this.batchSaving = false;
          this.profileCache.forget('measurements', this.clientId);
          this.loadMeasurements();
          if (!failed) this.showBatchModal = false;
        }),
      )
      .subscribe({
        next: (savedType) => {
          delete this.batchValues[savedType];
        },
        error: (err) => {
          console.error('saveBatch failed:', err);
          failed = true;
          this.batchError = this.translate.instant('MEASUREMENTS_BATCH_PARTIAL');
        },
      });
  }

  /** The latest value of a measure for the list (« 72,4 kg »), '' when there is none. */
  latestLabel(type: MeasurementTypeItem): string {
    const latest = this.latestByType[type.key];
    if (!latest) return '';
    const unit = this.getDisplayUnit(type);
    return `${this.formatValue(this.toDisplayValue(latest.value, type))}${unit ? ' ' + unit : ''}`;
  }

  private get latestByType(): Record<string, BodyMeasurement> {
    if (this.latestSource !== this.measurements) {
      this.latestSource = this.measurements;
      this.latestCache = latestByType(this.measurements);
    }
    return this.latestCache;
  }
  private latestSource: BodyMeasurement[] | null = null;
  private latestCache: Record<string, BodyMeasurement> = {};

  async saveMeasurement(): Promise<void> {
    this.valueTouched = true;
    this.dateTouched = true;
    this.noteTouched = true;
    if (!this.clientId || !this.isAddFormValid || this.saving) {
      return;
    }

    const type = this.currentType;

    const payload: BodyMeasurement = {
      clientId: this.clientId,
      measurementType: this.selectedType,
      value: this.toStoredValue(Number(this.addForm.value), type),
      unit: type.unit,
      date: this.addForm.date,
      note: this.addForm.note || '',
    };

    if (!(await this.confirmUnusualWeighIn(payload)) || this.saving) return;

    this.saving = true;

    this.bodyMeasurementsService.create(payload).subscribe({
      next: () => {
        this.saving = false;
        this.showAddModal = false;
        this.profileCache.forget('measurements', this.clientId);
        this.loadMeasurements();
      },
      error: (err) => {
        console.error('saveMeasurement failed:', err);
        this.error = this.translate.instant('SAVE_MEASUREMENT_ERROR');
        this.saving = false;
      },
    });
  }

  /**
   * A weigh-in more than 20 % away from the closest one asks first (2026-11-26, as on the mobile: a 20 kg typo broke a
   * client's curve). « Corriger » goes back to the form, the value kept.
   */
  private confirmUnusualWeighIn(payload: BodyMeasurement): Promise<boolean> {
    if (payload.measurementType !== 'BODYWEIGHT') return Promise.resolve(true);
    const unusual = unusualWeighIn(Number(payload.value), payload.date, this.measurements);
    if (!unusual) return Promise.resolve(true);
    const locale = this.translate.currentLang === 'fr' ? 'fr-FR' : 'en-US';
    return this.confirmDialog.ask({
      title: 'MEASUREMENT_UNUSUAL_TITLE',
      text: 'MEASUREMENT_UNUSUAL_TEXT',
      params: { percent: signedPercent(unusual.percent), date: weighInDateLabel(unusual.closest, locale) },
      confirm: 'MEASUREMENT_UNUSUAL_SAVE',
      cancel: 'MEASUREMENT_UNUSUAL_FIX',
    });
  }

  get filteredTypes(): MeasurementTypeItem[] {
    const q = this.search.trim().toLowerCase();

    if (!q) {
      return this.measurementTypes;
    }

    return this.measurementTypes.filter((type) =>
      this.translate.instant(type.label).toLowerCase().includes(q)
    );
  }

  get currentType(): MeasurementTypeItem {
    return this.measurementTypes.find((type) => type.key === this.selectedType) || this.measurementTypes[0];
  }

  get today(): string {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60_000;
    return new Date(now.getTime() - offset).toISOString().split('T')[0];
  }

  get displayRange(): { min: number; max: number } {
    return {
      min: this.toDisplayValue(this.currentType.min, this.currentType),
      max: this.toDisplayValue(this.currentType.max, this.currentType),
    };
  }

  get valueError(): string | null {
    const value = this.addForm.value;
    if (value === null || value === undefined) {
      return this.translate.instant('MEASUREMENT_VALUE_REQUIRED');
    }
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      return this.translate.instant('MEASUREMENT_VALUE_POSITIVE');
    }
    const storedValue = this.toStoredValue(numericValue, this.currentType);
    if (storedValue < this.currentType.min || storedValue > this.currentType.max) {
      return this.translate.instant('MEASUREMENT_VALUE_RANGE', {
        min: this.formatValue(this.displayRange.min),
        max: this.formatValue(this.displayRange.max),
        unit: this.getDisplayUnit(this.currentType),
      });
    }
    return null;
  }

  get dateError(): string | null {
    if (!this.addForm.date) return this.translate.instant('MEASUREMENT_DATE_REQUIRED');
    return this.addForm.date > this.today
      ? this.translate.instant('MEASUREMENT_DATE_FUTURE')
      : null;
  }

  get noteError(): string | null {
    return this.addForm.note.length > 500
      ? this.translate.instant('MEASUREMENT_NOTE_MAX')
      : null;
  }

  get isAddFormValid(): boolean {
    return !this.valueError && !this.dateError && !this.noteError;
  }

  /** Every record of the measure shown, oldest first (« Dernière mesure » is the latest of all, whatever the period). */
  get typeMeasurements(): BodyMeasurement[] {
    return this.measurements
      .filter((item) => item.measurementType === this.selectedType)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }

  /** The records of the measure shown within « Du … au … », oldest first: the curve and the history. */
  get selectedMeasurements(): BodyMeasurement[] {
    return this.typeMeasurements.filter((item) => inMeasurementPeriod(item.date, this.periodFrom, this.periodTo));
  }

  get hasPeriod(): boolean {
    return !!(this.periodFrom || this.periodTo);
  }

  onPeriodChange(): void {
    this.historyLimit = this.historyPageSize;
  }

  clearPeriod(): void {
    this.periodFrom = '';
    this.periodTo = '';
    this.historyLimit = this.historyPageSize;
  }

  /**
   * Without a period, next to « Dernière mesure »: « −7,8 kg depuis le 2 juin », the first record to the last; null below
   * two records or when a period is chosen (its change is then the top of the card, [periodSummary]).
   */
  get curveChange(): { label: string; tone: ChangeTone } | null {
    const items = this.selectedMeasurements;
    if (this.hasPeriod || items.length < 2) return null;
    const type = this.currentType;
    const value = this.toDisplayValue(items[items.length - 1].value, type) - this.toDisplayValue(items[0].value, type);
    const change = `${signedChange(value, (v) => this.formatValue(v))} ${this.getDisplayUnit(type)}`.trim();
    const label = this.translate.instant('MEASUREMENTS_CHANGE_SINCE', { change, date: this.dayLabel(items[0].date) });
    return { label, tone: this.changeTone(value, type.key) };
  }

  /**
   * A period chosen (2026-12-20), the top of the card says what the coach came for, in big: « Évolution du 3 sept. au
   * 26 nov. », « −3,2 kg », « de 88,1 à 84,9 kg · 7 mesures »; one record: « Le 1 oct. », « 86,9 kg », « Une seule
   * mesure sur cette période ». Not the latest record of all, which may be outside the period. Null without a period or
   * without a record in it.
   */
  get periodSummary(): { caption: string; value: string; unit: string; detail: string; tone: ChangeTone | 'single' } | null {
    const items = this.selectedMeasurements;
    if (!this.hasPeriod || !items.length) return null;
    const type = this.currentType;
    const unit = this.getDisplayUnit(type);
    const first = items[0];
    const last = items[items.length - 1];
    const firstValue = this.toDisplayValue(first.value, type);
    if (items.length === 1) {
      return {
        caption: this.translate.instant('MEASUREMENTS_ON_DAY', { date: this.dayLabel(first.date) }),
        value: this.formatValue(firstValue),
        unit,
        detail: this.translate.instant('MEASUREMENTS_ONLY_ONE'),
        tone: 'single',
      };
    }
    const lastValue = this.toDisplayValue(last.value, type);
    const change = lastValue - firstValue;
    const values = this.translate.instant('MEASUREMENTS_VALUES_FROM_TO', {
      start: this.formatValue(firstValue),
      end: `${this.formatValue(lastValue)} ${unit}`.trim(),
    });
    const count = this.translate.instant('MEASUREMENTS_RECORD_COUNT', { count: items.length });
    return {
      caption: this.translate.instant('MEASUREMENTS_CHANGE_TITLE', { from: this.dayLabel(first.date), to: this.dayLabel(last.date) }),
      value: signedChange(change, (v) => this.formatValue(v)),
      unit,
      detail: `${values} · ${count}`,
      tone: this.changeTone(change, type.key),
    };
  }

  /** The first and last days under the curve (« 3 sept. » … « 26 nov. »). */
  get chartDates(): { first: string; last: string } | null {
    const items = this.selectedMeasurements;
    if (!items.length) return null;
    return { first: this.dayLabel(items[0].date), last: items.length > 1 ? this.dayLabel(items[items.length - 1].date) : '' };
  }

  /** « −0,2 » in a history row: the change from the record just before it (even outside the period); null for the first. */
  historyDelta(item: BodyMeasurement): { label: string; tone: ChangeTone } | null {
    const all = this.typeMeasurements;
    const previous = all[all.indexOf(item) - 1];
    if (!previous) return null;
    const type = this.currentType;
    const change = this.toDisplayValue(item.value, type) - this.toDisplayValue(previous.value, type);
    return { label: signedChange(change, (v) => this.formatValue(v)), tone: this.changeTone(change, type.key) };
  }

  /**
   * Green when the value went the usual way (down for weight, fat and waist, up for biceps, shoulders, chest and thighs,
   * as in the coach's app), amber the other way, grey unchanged.
   */
  private changeTone(change: number, key: string): ChangeTone {
    const rounded = Math.round(change * 10);
    if (rounded === 0) return 'flat';
    return (rounded < 0) === BodyMeasurementsComponent.lowerIsBetter(key) ? 'good' : 'bad';
  }

  /** Measures where a drop is the usual goal (the coach's app `_lowerIsBetter`). */
  private static lowerIsBetter(key: string): boolean {
    return !['BICEPS_RIGHT', 'BICEPS_LEFT', 'SHOULDERS', 'CHEST', 'QUADRICEPS_RIGHT', 'QUADRICEPS_LEFT'].includes(key);
  }

  /** « 3 sept. », « 3 sept. 2025 » for another year. */
  private dayLabel(value: string): string {
    const date = measurementDay(value);
    if (!date) return '';
    return date.toLocaleDateString(intlLocale(this.translate.currentLang, 'en-US'), { day: 'numeric', month: 'short', ...yearIfOther(date) });
  }

  get history(): BodyMeasurement[] {
    return [...this.selectedMeasurements].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }

  get visibleHistory(): BodyMeasurement[] {
    return this.history.slice(0, this.historyLimit);
  }

  get hasMoreHistory(): boolean {
    return this.historyLimit < this.history.length;
  }

  loadMoreHistory(): void {
    this.historyLimit += this.historyPageSize;
  }

  get latestMeasurement(): BodyMeasurement | null {
    const items = this.typeMeasurements;
    return items.length ? items[items.length - 1] : null;
  }

  get latestValue(): string {
    if (!this.latestMeasurement) {
      return '--';
    }

    return `${this.formatValue(this.toDisplayValue(this.latestMeasurement.value, this.currentType))} ${this.getDisplayUnit(this.currentType)}`;
  }

  get normalizedTargetWeight(): number | null {
    return this.toNullableNumber(this.targetWeight);
  }

  get showGoalLine(): boolean {
    return this.selectedType === 'BODYWEIGHT' && this.normalizedTargetWeight !== null;
  }

  get goalLabel(): string {
    if (!this.showGoalLine || this.normalizedTargetWeight === null) {
      return '';
    }

    return `${this.translate.instant('GOAL')} ${this.formatValue(this.toDisplayWeight(this.normalizedTargetWeight))} ${this.weightUnit}`;
  }

  get chartMin(): number {
    const values = this.selectedMeasurements.map((item) => this.toDisplayValue(item.value, this.currentType));

    if (this.showGoalLine && this.normalizedTargetWeight !== null) {
      values.push(this.toDisplayWeight(this.normalizedTargetWeight));
    }

    if (!values.length) {
      return 0;
    }

    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = Math.max((max - min) * 0.12, 1);

    return min - padding;
  }

  get chartMax(): number {
    const values = this.selectedMeasurements.map((item) => this.toDisplayValue(item.value, this.currentType));

    if (this.showGoalLine && this.normalizedTargetWeight !== null) {
      values.push(this.toDisplayWeight(this.normalizedTargetWeight));
    }

    if (!values.length) {
      return 1;
    }

    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = Math.max((max - min) * 0.12, 1);

    return max + padding;
  }

  get chartPoints(): string {
    const items = this.selectedMeasurements;

    if (items.length === 0) {
      return '';
    }

    if (items.length === 1) {
      const y = this.valueToY(this.toDisplayValue(items[0].value, this.currentType));
      return `30,${y.toFixed(1)} 650,${y.toFixed(1)}`;
    }

    const width = 620;
    const left = 30;

    return items
      .map((item, index) => {
        const x = left + (index / (items.length - 1)) * width;
        const y = this.valueToY(this.toDisplayValue(item.value, this.currentType));
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  get chartDots(): Array<{ x: number; y: number; value: number }> {
    const points = this.chartPoints;
    if (!points) return [];

    return points.split(' ').map((pair, index) => {
      const [x, y] = pair.split(',').map(Number);
      return {
        x,
        y,
        value: this.toDisplayValue(this.selectedMeasurements[index]?.value, this.currentType),
      };
    });
  }

  get goalLineY(): number {
    if (!this.showGoalLine || this.normalizedTargetWeight === null) {
      return 0;
    }

    return this.valueToY(this.toDisplayWeight(this.normalizedTargetWeight));
  }

  get goalLabelY(): number {
    return Math.max(18, this.goalLineY - 8);
  }

  get yAxisLabels(): number[] {
    if (!this.selectedMeasurements.length && !this.showGoalLine) {
      return [0, 1, 2, 3];
    }

    const min = this.chartMin;
    const max = this.chartMax;
    const range = max - min || 1;

    return [
      max,
      max - range / 3,
      max - (range * 2) / 3,
      min,
    ];
  }

  formatValue(value: number): string {
    return Number(value).toLocaleString('fr-FR', {
      maximumFractionDigits: 1,
    });
  }

  formatDate(value: string): string {
    return new Date(value).toLocaleDateString(intlLocale(this.translate.currentLang, 'en-US'), {
      weekday: 'short',
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
  }

  trackByMeasurementId(_: number, item: BodyMeasurement): string {
    return item.id || `${item.measurementType}-${item.date}-${item.value}`;
  }

  trackByType(_: number, item: MeasurementTypeItem): string {
    return item.key;
  }

  private valueToY(value: number): number {
    const height = 230;
    const top = 25;
    const range = this.chartMax - this.chartMin || 1;

    return top + height - ((value - this.chartMin) / range) * height;
  }

  getDisplayUnit(type: MeasurementTypeItem): string {
    if (type.key === 'BODYWEIGHT') return this.weightUnit;
    if (type.unit === 'cm') return this.measurementUnit;
    return type.unit;
  }

  async deleteMeasurement(item: BodyMeasurement): Promise<void> {
    if (!this.canDelete(item) || this.deletingId) return;

    // The app's own question window (2026-12-09), instead of the browser's.
    const confirmed = await this.confirmDialog.ask({
      title: 'CONFIRM_ACTION.DELETE_MEASUREMENT_TITLE',
      text: 'CONFIRM_ACTION.DELETE_MEASUREMENT_TEXT',
      params: { measurement: this.translate.instant(this.currentType.label).toLowerCase() },
      confirm: 'DELETE',
      icon: 'trash-2',
    });
    if (!confirmed || this.deletingId || !this.measurements.some((measurement) => measurement.id === item.id)) return;

    this.deletingId = item.id;
    this.error = null;
    this.bodyMeasurementsService.delete(item.id).subscribe({
      next: () => {
        this.measurements = this.measurements.filter((measurement) => measurement.id !== item.id);
        this.profileCache.forget('measurements', this.clientId);
        this.deletingId = null;
      },
      error: (err) => {
        console.error('deleteMeasurement failed:', err);
        this.error = this.translate.instant('DELETE_MEASUREMENT_ERROR');
        this.deletingId = null;
      },
    });
  }

  toDisplayValue(value: number | null | undefined, type: MeasurementTypeItem): number {
    if (type.key === 'BODYWEIGHT') return this.toDisplayWeight(value);
    if (type.unit === 'cm') return this.convertMeasurementFromCm(value) ?? 0;
    return Number(value || 0);
  }

  private toStoredValue(value: number, type: MeasurementTypeItem): number {
    if (type.key === 'BODYWEIGHT') return this.convertWeightToKg(value) ?? value;
    if (type.unit === 'cm') return this.convertMeasurementToCm(value) ?? value;
    return value;
  }

  private toDisplayWeight(value: number | null | undefined): number {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return 0;
    return this.weightUnit === 'lbs' ? Number(value) * 2.2046226218 : Number(value);
  }

  private convertWeightToKg(value: number | null | undefined): number | null {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
    return this.weightUnit === 'lbs' ? Number(value) / 2.2046226218 : Number(value);
  }

  private convertMeasurementFromCm(value: number | null | undefined): number | null {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
    return this.measurementUnit === 'in' ? Number(value) / 2.54 : Number(value);
  }

  private convertMeasurementToCm(value: number | null | undefined): number | null {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
    return this.measurementUnit === 'in' ? Number(value) * 2.54 : Number(value);
  }

  private syncCachedUnitPreferences(): void {
    this.weightUnit = this.coachSettingsService.getWeightUnit();
    this.measurementUnit = this.coachSettingsService.getMeasurementUnit();
  }

  private loadUnitPreferences(): void {
    if (!this.clientId) return;

    if (this.clientId === sessionStorage.getItem('userId')) {
      this.coachSettingsService.loadConfig(true).subscribe({
        next: (config) => {
          this.weightUnit = config.defaults?.weightUnit === 'lbs' ? 'lbs' : 'kg';
          this.measurementUnit = config.defaults?.measurementUnit === 'in' ? 'in' : 'cm';
        },
        error: (err) => console.warn('Could not load client unit preferences:', err),
      });
      return;
    }

    // A coach looking at their own client: the units are the coach's own settings (already loaded and shared).
    const knownClient = this.profileCache.snapshot<any>('client', this.clientId);
    const knownCoachId = knownClient?.coachId || knownClient?.coach?.id;
    if (knownCoachId && knownCoachId === sessionStorage.getItem('userId')) {
      this.coachSettingsService.loadConfig(true).subscribe({
        next: (config) => {
          this.weightUnit = config.defaults?.weightUnit === 'lbs' ? 'lbs' : 'kg';
          this.measurementUnit = config.defaults?.measurementUnit === 'in' ? 'in' : 'cm';
        },
        error: (err) => console.warn('Could not load coach unit preferences:', err),
      });
      return;
    }

    // The units only refine the display (the cached ones are shown meanwhile): no full-screen loader.
    this.clientService.getClientById(this.clientId, true).subscribe({
      next: (client) => {
        const coachId = client.coachId || client.coach?.id;
        if (!coachId) return;

        this.coachSettingsService.getConfigForCoach(coachId, true).subscribe({
          next: (config) => {
            this.weightUnit = config.defaults?.weightUnit === 'lbs' ? 'lbs' : 'kg';
            this.measurementUnit = config.defaults?.measurementUnit === 'in' ? 'in' : 'cm';
          },
          error: (err) => console.warn('Could not load coach unit preferences:', err),
        });
      },
      error: (err) => console.warn('Could not resolve client coach for unit preferences:', err),
    });
  }

  private toNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const parsed = Number(value);

    return Number.isNaN(parsed) ? null : parsed;
  }
}
