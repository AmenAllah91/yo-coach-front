import {Component, EventEmitter, Input, OnChanges, Output, SimpleChanges} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FormsApiService, Form } from '../../../forms/services/forms-api.service';
import {FeatherModule} from "angular-feather";
import { TranslateModule } from '@ngx-translate/core';
import { CheckinUntilFieldComponent } from '../../../forms/checkin-until-field/checkin-until-field.component';
import { UntilChoice, assignButtonKey, defaultUntil, untilError, untilFields } from '../../../forms/checkin-until';
import { DEFAULT_SEND_TIME } from '../../../forms/schedule-rhythm';

export interface CheckinFormItem {
  id: string;
  name: string;
  questionCount: number;
  raw: Form;
}

/** Today in Tunis time (yyyy-mm-dd): toISOString() is UTC, the day before just after midnight. */
function tunisToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date());
}

@Component({
  selector: 'app-form-selection-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule, CheckinUntilFieldComponent],
  templateUrl: './form-selection-modal.component.html',
  styleUrls: ['./form-selection-modal.component.scss'],
})
export class FormSelectionModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() fullName = '';
  @Input() preselectFormId: string | null = null;
  @Input() clientId: string | null = null;
  @Output() closeModal = new EventEmitter<void>();
  @Output() backClick = new EventEmitter<void>();
  /**
   * Opened straight from the client file (2026-12-09): « + Créer un nouveau … » on top of the list (this text key),
   * and « Annuler » closes instead of going back to a choice window.
   */
  @Input() createLabel = '';
  @Output() createClick = new EventEmitter<void>();

  @Output() assignForm = new EventEmitter<{
    form: Form;
    assignedDate: string;
    dueDate: string;
    endDate: string | null;
    /** « Sans fin » (2026-12-09): a check-in that repeats until the coach stops it. */
    noEndDate?: boolean;
    /** Hour a check-in sent on a later date leaves (« 08:00 »); null: sent now. */
    sendTime?: string | null;
  }>();

  loading = false;
  error: string | null = null;

  searchTerm = '';
  selectedFormId: string | null = null;
  selectedForm: CheckinFormItem | null = null;

  dueDateValue = '';
  /** « Jusqu'au … » / « Sans fin » of a check-in that repeats (before: an end date was required). */
  until: UntilChoice = defaultUntil();
  readonly today = tunisToday();
  /** A check-in sent on a date leaves at this hour (2026-12-09: it left at midnight, with its notification). */
  sendTimeValue = DEFAULT_SEND_TIME;

  pageIndex = 0;
  pageSize = 50;

  forms: CheckinFormItem[] = [];
  scheduleEnabled = false;
  constructor(private formsApi: FormsApiService) {}

  ngOnChanges(changes: SimpleChanges): void {
    const openedNow = changes['isOpen']?.currentValue === true;
    const newPreselect = changes['preselectFormId']?.currentValue;

    if (this.isOpen && (openedNow || !!newPreselect)) {
      this.resetUi();
      this.loadForms();
    }
  }

  private resetUi() {
    this.searchTerm = '';
    this.selectedFormId = null;
    this.selectedForm = null;
    this.dueDateValue = '';
    this.until = defaultUntil();
    this.sendTimeValue = DEFAULT_SEND_TIME;
    this.error = null;
  }

  loadForms(): void {
    this.loading = true;
    this.error = null;

    if (this.preselectFormId) {
      this.formsApi.getFormById(this.preselectFormId).subscribe({
        next: (f: any) => {
          if (f?.status === 'ARCHIVED') {
            this.forms = [];
            this.loading = false;
            return;
          }

          const item: CheckinFormItem = {
            id: String(f.id),
            name: f.title ?? f.name ?? '(Untitled)',
            questionCount: Array.isArray(f.questions) ? f.questions.length : (f.questionsCount ?? 0),
            raw: f,
          };

          this.forms = [item];
          this.selectForm(item);
          this.loading = false;
        },
        error: (err) => {
          this.loading = false;
          this.error = err?.error?.message ?? 'Failed to load created form';
        }
      });

      return;
    }

    this.formsApi.getMyFormsPage(this.pageIndex, this.pageSize).subscribe({
      next: (res: any) => {
        const content: Form[] = (res?.content ?? []).filter(f => f.status !== 'ARCHIVED');

        this.forms = content.map((f: any) => ({
          id: String(f.id),
          name: f.title ?? f.name ?? '(Untitled)',
          questionCount: Array.isArray(f.questions) ? f.questions.length : (f.questionsCount ?? 0),
          raw: f,
        }));

        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.error = err?.error?.message ?? 'Failed to load forms';
      },
    });
  }

  get filteredForms(): CheckinFormItem[] {
    const term = this.searchTerm.trim().toLowerCase();
    if (!term) return this.forms;
    return this.forms.filter(f => f.name.toLowerCase().includes(term));
  }

  selectForm(form: CheckinFormItem) {
    this.selectedFormId = form.id;
    this.selectedForm = form;

    this.scheduleEnabled = false;
    this.until = defaultUntil();

    const today = tunisToday();
    this.dueDateValue = today;
  }

  canAssign(): boolean {
    if (!this.selectedForm) return false;

    const hasSchedule = !!this.selectedForm.raw?.schedule;

    if (hasSchedule) {
      return !untilError(this.until, tunisToday());
    }

    return this.scheduleEnabled ? !!this.dueDateValue : true;
  }

  assign() {
    if (!this.selectedForm || !this.canAssign()) return;

    const form = this.selectedForm.raw;
    const hasSchedule = !!form.schedule;

    let dueDate: string | null = null;

    if (!hasSchedule) {
      if (this.scheduleEnabled && this.dueDateValue) {
        dueDate = this.dueDateValue;
      } else {
        dueDate = tunisToday();
      }
    }

    const until = untilFields(this.until);
    this.assignForm.emit({
      form,
      assignedDate: hasSchedule ? '' : dueDate!,
      dueDate: hasSchedule ? null as any : dueDate,
      endDate: hasSchedule ? until.endDate : null,
      ...(hasSchedule && until.noEndDate ? { noEndDate: true } : {}),
      sendTime: !hasSchedule && this.scheduleEnabled && this.dueDateValue ? (this.sendTimeValue || DEFAULT_SEND_TIME) : null,
    });
  }

  /** « Programmer » for a check-in that goes out later (its rhythm, or the date chosen), « Assigner » for now. */
  get assignButtonKey(): string {
    return assignButtonKey(!!this.selectedForm?.raw?.schedule, this.scheduleEnabled && !!this.dueDateValue);
  }
}
