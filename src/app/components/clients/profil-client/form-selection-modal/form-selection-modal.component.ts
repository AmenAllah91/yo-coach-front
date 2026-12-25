import {Component, EventEmitter, Input, OnChanges, Output, SimpleChanges} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FormsApiService, Form } from '../../../forms/services/forms-api.service';
import {FeatherModule} from "angular-feather";
import { TranslateModule } from '@ngx-translate/core';
import { CheckinWhenComponent } from '../../../forms/checkin-when/checkin-when.component';
import { CheckinWhen, CheckinWhenRequest, defaultWhen, whenError, whenFromSchedule, whenLine, whenRequest } from '../../../forms/checkin-when/checkin-when';
import { ClientScheduleItemDto } from '../../../../models/client-schedule.model';
import { TranslateService } from '@ngx-translate/core';
import { pickText } from '@shared/i18n/app-lang';

export interface CheckinFormItem {
  id: string;
  name: string;
  questionCount: number;
  raw: Form;
}

@Component({
  selector: 'app-form-selection-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule, CheckinWhenComponent],
  templateUrl: './form-selection-modal.component.html',
  styleUrls: ['./form-selection-modal.component.scss'],
})
export class FormSelectionModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() fullName = '';
  @Input() preselectFormId: string | null = null;
  @Input() clientId: string | null = null;
  /** The client's planned sends: a new rhythm says which one it replaces (2026-12-22). */
  @Input() planned: ClientScheduleItemDto[] = [];
  /** Sends on hold for the coach's account (2026-12-22): the sentence says so. */
  @Input() paused = false;
  /** The client's zone when the file knows it: « 8 h (heure de Julie) ». */
  @Input() clientTimeZone: string | null = null;
  @Output() closeModal = new EventEmitter<void>();
  @Output() backClick = new EventEmitter<void>();
  /**
   * Opened straight from the client file (2026-12-09): « + Créer un nouveau … » on top of the list (this text key),
   * and « Annuler » closes instead of going back to a choice window.
   */
  @Input() createLabel = '';
  @Output() createClick = new EventEmitter<void>();

  /** The check-in and the « Quand ? » answer (CE AssignFormRequest mode, 2026-12-22). */
  @Output() assignForm = new EventEmitter<{ form: Form; when: CheckinWhenRequest }>();

  loading = false;
  error: string | null = null;

  searchTerm = '';
  selectedFormId: string | null = null;
  selectedForm: CheckinFormItem | null = null;

  /** « Quand ? »: once, every week, every 2 weeks, every month (2026-12-22). */
  when: CheckinWhen = defaultWhen();

  pageIndex = 0;
  pageSize = 50;

  forms: CheckinFormItem[] = [];
  constructor(private formsApi: FormsApiService, private translate: TranslateService) {}

  /** Always in the coach's language (the server's message is in English). */
  private loadErrorText(): string {
    return pickText(this.translate.currentLang, 'The check-ins could not be loaded. Try again.', 'Les questionnaires n’ont pas pu être chargés. Réessayez.');
  }

  /** « Chaque lundi à 8 h » when this client already gets the chosen check-in on a rhythm. */
  get replaces(): string {
    const id = this.selectedForm?.id;
    const series = (this.planned || []).find((p) => p.formId === id && p.source !== 'ONE_TIME' && !!p.schedule?.frequency);
    return series ? whenLine(this.translate, series.schedule, series.dueAt, true, this.translate.currentLang) : '';
  }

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
    this.when = defaultWhen();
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
            name: f.title ?? f.name ?? pickText(this.translate.currentLang, '(Untitled)', '(Sans titre)'),
            questionCount: Array.isArray(f.questions) ? f.questions.length : (f.questionsCount ?? 0),
            raw: f,
          };

          this.forms = [item];
          this.selectForm(item);
          this.loading = false;
        },
        error: (err) => {
          this.loading = false;
          this.error = this.loadErrorText();
        }
      });

      return;
    }

    this.formsApi.getMyFormsPage(this.pageIndex, this.pageSize).subscribe({
      next: (res: any) => {
        const content: Form[] = (res?.content ?? []).filter(f => f.status !== 'ARCHIVED');

        this.forms = content.map((f: any) => ({
          id: String(f.id),
          name: f.title ?? f.name ?? pickText(this.translate.currentLang, '(Untitled)', '(Sans titre)'),
          questionCount: Array.isArray(f.questions) ? f.questions.length : (f.questionsCount ?? 0),
          raw: f,
        }));

        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.error = this.loadErrorText();
      },
    });
  }

  get filteredForms(): CheckinFormItem[] {
    const term = this.searchTerm.trim().toLowerCase();
    if (!term) return this.forms;
    return this.forms.filter(f => f.name.toLowerCase().includes(term));
  }

  /** « Julie » for « Julie Martin ». */
  get firstName(): string {
    return (this.fullName || '').trim().split(/\s+/)[0] || '';
  }

  selectForm(form: CheckinFormItem) {
    this.selectedFormId = form.id;
    this.selectedForm = form;
    // An old template that still has a rhythm gives the first answer; the coach can change it.
    this.when = form.raw?.schedule ? whenFromSchedule(form.raw.schedule as any) : defaultWhen();
  }

  canAssign(): boolean {
    return !!this.selectedForm && !whenError(this.when);
  }

  assign() {
    if (!this.selectedForm || !this.canAssign()) return;
    this.assignForm.emit({ form: this.selectedForm.raw, when: whenRequest(this.when) });
  }

  readonly assignButtonKey = 'CIWHEN.ASSIGN';
}
